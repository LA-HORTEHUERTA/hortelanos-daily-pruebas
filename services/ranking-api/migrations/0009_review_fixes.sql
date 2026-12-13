-- Fixes from the pre-deploy review. Only adds indexes and nullable columns: old launchers and
-- every query written before this migration keep working unchanged.
--
-- Each new index on daily_wins costs one extra row written per win (D1 counts index writes),
-- so 4 indexes ≈ +4 rows written per win: far below the Free 100k rows written/day.

-- A2: /stats/today (wins per ROM and distinct players of one day). No index started with
-- play_date, so both queries read the whole table.
CREATE INDEX IF NOT EXISTS idx_wins_date_game_ig ON daily_wins (play_date, game_id, instagram);

-- M1: first winner ever of a ROM is one index lookup instead of a sort of all its wins.
CREATE INDEX IF NOT EXISTS idx_wins_game_won ON daily_wins (game_id, won_at);

-- M1: all-time ranking of one ROM (wins, current streak) grouped by @ straight from the index.
CREATE INDEX IF NOT EXISTS idx_wins_game_ig ON daily_wins (game_id, instagram, play_date, won_at);

-- M1/B4: best mark per @ (sort=turns); only wins that sent turns are in it.
CREATE INDEX IF NOT EXISTS idx_wins_game_ig_turns
  ON daily_wins (game_id, instagram, turns, won_at) WHERE turns IS NOT NULL;

-- M2: the cleanup on every /identity/transfer/start reads only live (not used) codes.
CREATE INDEX IF NOT EXISTS idx_transfers_live_expiry
  ON identity_transfers (expires_at) WHERE status != 'used';

-- M2: codes created by one PC today (daily cap on /identity/transfer/start).
CREATE INDEX IF NOT EXISTS idx_transfers_device_created ON identity_transfers (from_device, created_at);

-- A1: the donor's rename budget at the moment of the transfer. The donor loses its
-- device_identities row, so without this its next @ would be a free "first @".
ALTER TABLE identity_transfers ADD COLUMN from_change_date TEXT;
ALTER TABLE identity_transfers ADD COLUMN from_renames_today INTEGER;

-- M3: votes do not move with a transfer; instead each vote also records the @ it was cast
-- with, and an @ votes once per poll (as well as a device once per poll).
ALTER TABLE votes ADD COLUMN instagram TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_votes_poll_instagram ON votes (poll_id, instagram)
  WHERE instagram IS NOT NULL;
