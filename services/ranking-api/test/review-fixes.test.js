// Fixes from the pre-deploy review (A1, A2, M1, M2, M3, B3, B4, B6, B7).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { dailySeedFor } from '../../../shared/daily-seed.js';
import { createHarness, freezeClock } from './harness.js';

const goldWin = (date, device, instagram, extra = {}) => ({
  game_id: 'dailygold',
  play_date: date,
  seed: dailySeedFor('dailyoro:', date),
  device_id: device,
  instagram,
  ...extra,
});

/** Old PC → new PC with a transfer code; both steps must succeed. */
async function transfer(call, from, to) {
  const [started, body] = await call('/identity/transfer/start', { device_id: from });
  assert.equal(started, 201, `start from ${from}`);
  const [claimed] = await call('/identity/transfer/claim', { device_id: to, code: body.code });
  assert.equal(claimed, 200, `claim by ${to}`);
}

test('A1: giving the @ away counts as a change, so the donor PC keeps the daily rename limit', async () => {
  const clock = freezeClock('2027-03-01T10:00:00Z');
  const { call, close } = createHarness();
  try {
    // Budget spent (two renames today), then the @ is given away: no new @ on that PC today.
    const A = 'donor-pc-00001';
    assert.equal((await call('/identity', { device_id: A, instagram: 'a.one' }))[0], 201);
    await call('/identity', { device_id: A, instagram: 'a.two' });
    assert.equal((await call('/identity', { device_id: A, instagram: 'a.three' }))[1].renames_left, 0);
    await transfer(call, A, 'taker-pc-00001');
    const [limited, limitedBody] = await call('/identity', { device_id: A, instagram: 'a.four' });
    assert.equal(limited, 429);
    assert.equal(limitedBody.error, 'rename_limit');
    assert.equal(limitedBody.renames_left, 0);
    // Old launchers register on the first win: same limit there.
    assert.equal((await call('/win', goldWin('2027-03-01', A, 'a.four')))[1].error, 'rename_limit');

    // Fresh budget: the transfer costs one change, so one rename is left after the new @.
    const B = 'donor-pc-00002';
    await call('/identity', { device_id: B, instagram: 'b.one' });
    await transfer(call, B, 'taker-pc-00002');
    const [created, createdBody] = await call('/identity', { device_id: B, instagram: 'b.two' });
    assert.equal(created, 201);
    assert.equal(createdBody.renames_today, 1);
    assert.equal(createdBody.renames_left, 1);
    assert.equal((await call('/identity', { device_id: B, instagram: 'b.three' }))[0], 200);
    assert.equal((await call('/identity', { device_id: B, instagram: 'b.four' }))[1].error, 'rename_limit');
    // Giving that one away too does not reset anything.
    await transfer(call, B, 'taker-pc-00003');
    assert.equal((await call('/identity', { device_id: B, instagram: 'b.five' }))[1].error, 'rename_limit');

    // The next UTC day the budget is back, as after a rename.
    clock.set('2027-03-02T09:00:00Z');
    const [nextDay, nextBody] = await call('/identity', { device_id: A, instagram: 'a.four' });
    assert.equal(nextDay, 201);
    assert.equal(nextBody.renames_today, 0);
    // Handles burned by the renames stay burned for everyone.
    assert.equal((await call('/identity', { device_id: 'other-pc-00001', instagram: 'a.one' }))[1].error, 'handle_released');
  } finally {
    clock.restore();
    close();
  }
});

test('M2: at most 3 transfer codes per PC per UTC day, and the cleanup goes through an index', async () => {
  const clock = freezeClock('2027-03-05T08:00:00Z');
  const { call, query, plan, sqlLog, close } = createHarness();
  try {
    const P = 'cap-pc-0000001';
    await call('/identity', { device_id: P, instagram: 'capped' });
    let last;
    for (let i = 0; i < 3; i += 1) {
      const [status, body] = await call('/identity/transfer/start', { device_id: P });
      assert.equal(status, 201, `start #${i + 1}`);
      last = body;
    }
    assert.deepEqual(await call('/identity/transfer/start', { device_id: P }), [429, { error: 'transfer_limit' }]);
    // The refused start did not cancel the live code.
    assert.deepEqual(query(`SELECT COUNT(*) AS n FROM identity_transfers WHERE status = 'pending'`), [{ n: 1 }]);
    assert.equal((await call('/identity/transfer/claim', { device_id: 'cap-taker-0001', code: last.code }))[0], 200);

    // A new UTC day, a new allowance.
    clock.set('2027-03-06T08:00:00Z');
    await call('/identity', { device_id: P, instagram: 'capped.again' });
    assert.equal((await call('/identity/transfer/start', { device_id: P }))[0], 201);

    const cleanup = sqlLog.find((sql) => /DELETE FROM identity_transfers/.test(sql));
    assert.ok(cleanup, 'start still cleans old codes');
    const detail = plan(cleanup).join(' ; ');
    assert.doesNotMatch(detail, /SCAN identity_transfers/, detail);
  } finally {
    clock.restore();
    close();
  }
});

test('A2/M1: stats and per-ROM rankings read through indexes, never a full scan of daily_wins', async () => {
  const clock = freezeClock('2027-03-10T10:00:00Z');
  const { call, plan, sqlLog, close } = createHarness();
  try {
    await call('/win', goldWin('2027-03-10', 'plan-pc-000001', 'planner', { turns: 30 }));
    sqlLog.length = 0;
    for (const path of [
      '/stats/today',
      '/stats/today?date=2027-03-09',
      '/stats/pokemon?game=dailygold',
      '/stats/pokemon?game=dailygold&date=2027-03-10',
      '/ranking/all?game=dailygold',
      '/ranking/all?game=dailygold&sort=turns',
      '/player/planner?game=dailygold',
    ]) {
      assert.equal((await call(path))[0], 200, path);
    }
    const checked = [...new Set(sqlLog)].filter((sql) => /daily_wins/.test(sql));
    assert.ok(checked.length >= 6, 'the queries were captured');
    for (const sql of checked) {
      const detail = plan(sql).join(' ; ');
      assert.doesNotMatch(detail, /SCAN daily_wins/, `${sql}\n→ ${detail}`);
    }
    // Stats of one day read that day, not every win of the ROM.
    const oneDay = checked.find((sql) => /day_teams/.test(sql) && /play_date = \?2/.test(sql) && !/IS NULL/.test(sql));
    assert.ok(oneDay, 'a query for one day of /stats/pokemon');
    assert.match(plan(oneDay).join(' ; '), /daily_wins .*play_date=\?/);
    // First winner ever: one index lookup, no sort of every win of the ROM.
    const firstEver = checked.find((sql) => /ORDER BY won_at ASC LIMIT 1/.test(sql));
    assert.doesNotMatch(plan(firstEver).join(' ; '), /TEMP B-TREE/);
  } finally {
    clock.restore();
    close();
  }
});

test('B4: sort=turns shows the earliest best mark, and equal marks rank by who got there first', async () => {
  const { call, exec, close } = createHarness();
  try {
    const row = (id, date, ig, device, wonAt, turns) =>
      `('${id}', 'dailygold', '${date}', '${dailySeedFor('dailyoro:', date)}', '${ig}', '${device}', '${wonAt}', NULL, ${turns})`;
    // Ana's later win with the same mark is stored first, which used to decide the shown row.
    exec(`INSERT INTO daily_wins (id, game_id, play_date, seed, instagram, device_id, won_at, alive_count, turns) VALUES
      ${row('w1', '2027-03-12', 'ana', 'ana-pc-0000001', '2027-03-12T08:00:00.000Z', 10)},
      ${row('w2', '2027-03-11', 'ana', 'ana-pc-0000001', '2027-03-11T12:00:00.000Z', 10)},
      ${row('w3', '2027-03-11', 'beto', 'beto-pc-000001', '2027-03-11T11:00:00.000Z', 10)},
      ${row('w4', '2027-03-11', 'carla', 'carla-pc-00001', '2027-03-11T09:00:00.000Z', 25)}`);
    const [, best] = await call('/ranking/all?game=dailygold&sort=turns');
    assert.deepEqual(
      best.entries.map((e) => [e.rank, e.instagram, e.best_turns, e.best_play_date]),
      [
        [1, 'beto', 10, '2027-03-11'],
        [2, 'ana', 10, '2027-03-11'],
        [3, 'carla', 25, '2027-03-11'],
      ],
    );
  } finally {
    close();
  }
});

test('M3/B6: a claim whose answer was lost can be retried; the code is checked before the device', async () => {
  const clock = freezeClock('2027-03-15T10:00:00Z');
  const { call, close } = createHarness();
  const bodies = [];
  const post = async (path, body) => {
    const result = await call(path, body);
    bodies.push(result[1]);
    return result;
  };
  try {
    const OLD = 'm3-old-pc-0001';
    const NEW = 'm3-new-pc-0001';
    const BUSY = 'm3-busy-pc-001';
    await post('/identity', { device_id: OLD, instagram: 'retry' });
    await post('/win', goldWin('2027-03-15', BUSY, 'busy.one'));

    // B6: an unknown code says nothing about the device, even when that device is in use.
    assert.deepEqual(await post('/identity/transfer/claim', { device_id: BUSY, code: 'ZZZZZZZZZZ' }), [400, { error: 'invalid_code' }]);

    const [, started] = await post('/identity/transfer/start', { device_id: OLD });
    const [first, firstBody] = await post('/identity/transfer/claim', { device_id: NEW, code: started.code });
    assert.equal(first, 200);
    // The answer got lost: the same PC with the same code gets the same identity again.
    const [retry, retryBody] = await post('/identity/transfer/claim', { device_id: NEW, code: started.code });
    assert.equal(retry, 200);
    assert.deepEqual(retryBody, { ...firstBody, already: true });
    // Any other PC, busy or not, still gets the generic answer.
    assert.deepEqual(await post('/identity/transfer/claim', { device_id: BUSY, code: started.code }), [400, { error: 'invalid_code' }]);
    assert.deepEqual(await post('/identity/transfer/claim', { device_id: 'm3-other-pc-01', code: started.code }), [400, { error: 'invalid_code' }]);
    // A retry after the 10 minutes still answers (the move already happened).
    clock.set('2027-03-16T10:00:00Z');
    assert.equal((await post('/identity/transfer/claim', { device_id: NEW, code: started.code }))[0], 200);

    for (const id of [OLD, NEW, BUSY]) assert.ok(!JSON.stringify(bodies).includes(id), id);
  } finally {
    clock.restore();
    close();
  }
});

test('M3: a vote stays with the @; the PC that receives it cannot vote again', async () => {
  const clock = freezeClock('2027-03-20T10:00:00Z');
  const { call, exec, close } = createHarness();
  try {
    exec(`INSERT INTO polls (id, question, options, opens_at, closes_at) VALUES
      ('m3-poll', '¿Sí o no?', '["Sí","No"]', '2027-03-19T00:00:00.000Z', '2027-03-25T00:00:00.000Z')`);
    const vote = (device, option_index) => call('/vote', { poll_id: 'm3-poll', option_index, device_id: device });
    const OLD = 'vote-old-pc-01';
    const NEW = 'vote-new-pc-01';
    await call('/identity', { device_id: OLD, instagram: 'voter.one' });
    assert.equal((await vote(OLD, 0))[0], 201);
    await transfer(call, OLD, NEW);

    const [again, againBody] = await vote(NEW, 1);
    assert.equal(again, 409);
    assert.equal(againBody.error, 'already_voted');
    assert.equal(againBody.my_vote, 0, 'the vote of that @');
    assert.equal(againBody.poll.total, 1);
    // The old PC with a new @ is still the PC that voted.
    await call('/identity', { device_id: OLD, instagram: 'voter.two' });
    assert.equal((await vote(OLD, 1))[1].error, 'already_voted');

    // A rename keeps the vote with the person: vote as @a, rename to @b, give @b away.
    const A = 'vote-ren-pc-01';
    const B = 'vote-ren-pc-02';
    await call('/identity', { device_id: A, instagram: 'renamer.a' });
    assert.equal((await vote(A, 1))[0], 201);
    assert.equal((await call('/identity', { device_id: A, instagram: 'renamer.b' }))[0], 200);
    await transfer(call, A, B);
    const [status, body] = await vote(B, 0);
    assert.equal(status, 409);
    assert.equal(body.error, 'already_voted');
    assert.equal(body.my_vote, 1);
  } finally {
    clock.restore();
    close();
  }
});

test('B3: identity_transferred only while another PC holds that @', async () => {
  const clock = freezeClock('2027-03-22T10:00:00Z');
  const { call, exec, close } = createHarness();
  try {
    const OLD = 'b3-old-pc-0001';
    await call('/identity', { device_id: OLD, instagram: 'moved' });
    await transfer(call, OLD, 'b3-new-pc-0001');
    assert.equal((await call('/identity', { device_id: OLD, instagram: 'moved' }))[1].error, 'identity_transferred');

    // The new owner renames: the @ is burned, like any abandoned handle.
    assert.equal((await call('/identity', { device_id: 'b3-new-pc-0001', instagram: 'moved.on' }))[0], 200);
    assert.equal((await call('/identity', { device_id: OLD, instagram: 'moved' }))[1].error, 'handle_released');
    // An admin frees it (admin:release-handle): the old PC may take it back like anyone else.
    exec(`DELETE FROM released_handles WHERE instagram = 'moved'`);
    assert.equal((await call('/identity', { device_id: OLD, instagram: 'moved' }))[0], 201);
  } finally {
    clock.restore();
    close();
  }
});

/* B7 — scripts/admin-polls.mjs. Run with no PATH, a throwaway HOME and no Cloudflare token, so
 * even a broken dry run can reach neither npx nor an account; the dry run prints the command. */
const script = fileURLToPath(new URL('../scripts/admin-polls.mjs', import.meta.url));
function admin(args) {
  const home = mkdtempSync(join(tmpdir(), 'admin-polls-test-'));
  try {
    const result = spawnSync(process.execPath, [script, ...args], {
      env: { HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: home, PATH: '', HORTELANOS_ADMIN_DRY_RUN: '1' },
      encoding: 'utf8',
      input: '',
      timeout: 20_000,
    });
    const line = (result.stdout || '').split('\n').find((l) => l.startsWith('DRY_RUN '));
    return { status: result.status, stderr: result.stderr || '', command: line ? JSON.parse(line.slice(8)) : null };
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

test('B7: admin-polls runs locally by default, asks before production, and checks --days', () => {
  const local = admin(['create', 'b7-poll', '¿Pregunta?', 'A', 'B', '--days', '3']);
  assert.equal(local.status, 0, local.stderr);
  // No npx (it fails on Windows without a shell): node runs wrangler's own entry point.
  assert.equal(local.command[0], process.execPath);
  assert.match(local.command[1], /wrangler[\\/]bin[\\/]wrangler\.js$/);
  assert.ok(local.command.includes('--local'));
  assert.ok(!local.command.includes('--remote'));

  for (const days of ['abc', '0', '-2', '400']) {
    const bad = admin(['create', 'b7-poll', '¿Pregunta?', 'A', 'B', '--days', days]);
    assert.equal(bad.status, 1, days);
    assert.match(bad.stderr, /--days/, days);
    assert.equal(bad.command, null, days);
  }

  // Production needs an explicit confirmation; without one nothing runs.
  for (const args of [
    ['create', 'b7-poll', '¿Pregunta?', 'A', 'B', '--remote'],
    ['close', 'b7-poll', '--remote'],
    ['close', 'b7-poll', '--remote', '--confirm', 'otra-encuesta'],
  ]) {
    const refused = admin(args);
    assert.equal(refused.status, 1, args.join(' '));
    assert.match(refused.stderr, /producción/i, args.join(' '));
    assert.equal(refused.command, null, args.join(' '));
  }
  const confirmed = admin(['close', 'b7-poll', '--remote', '--confirm', 'b7-poll']);
  assert.equal(confirmed.status, 0, confirmed.stderr);
  assert.ok(confirmed.command.includes('--remote'));
});
