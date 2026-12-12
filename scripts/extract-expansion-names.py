#!/usr/bin/env python3
"""
Extrae de una ROM de pokeemerald-expansion (Daily Steven, Daily Cintia) las tablas
id -> nombre de especies, movimientos y objetos, tal como las muestra el juego (en
español). Los packs no traen esas direcciones, así que se localizan en la ROM a partir
de nombres ya conocidos (los que da el bloque de archivo para un equipo real):

- Especies: gSpeciesInfo[id].speciesName es un u8[] dentro de la estructura. Se busca
  cada nombre conocido y se resuelve la base y el tamaño de la estructura con los que
  TODOS los conocidos caen en su id.
- Movimientos y objetos: gMovesInfo[id].name y gItemsInfo[id].name son punteros. Se
  buscan los punteros a cada nombre conocido y se resuelve base y tamaño igual.

Cada id se mapea a su constante (SPECIES_*, MOVE_*, ITEM_*) con las cabeceras de la
expansión del commit fijado, para poder cruzar con otras tablas por constante.

Uso:
  python -I extract-expansion-names.py <rom.gba[.gz]> <symbols.json> <known.json>
         <constants-dir> <out.json> [--max-species N]
  known.json: { "team": [{ "id", "name", "item": {id,name}|false, "moves": [{id,name}] }, ...] }
              (scripts/names-es-known/<juego>-<versión>.json)
  constants-dir: species.h, moves.h, items.h de include/constants/ en el commit del pack.
"""

import gzip
import hashlib
import json
import re
import struct
import sys
from pathlib import Path

ROM_BASE = 0x08000000
EOS = 0xFF


def load_rom(path):
    data = Path(path).read_bytes()
    return gzip.decompress(data) if path.endswith('.gz') else data


def parse_enum_or_defines(text, prefix):
    """Valores de las constantes `prefix*` (enum con valores implícitos o #define)."""
    values = {}
    for m in re.finditer(r'^#define\s+(' + prefix + r'\w+)\s+(.+?)\s*(?://.*)?$', text, re.M):
        values[m.group(1)] = m.group(2)
    body = []
    for m in re.finditer(r'enum[^{;]*\{(.*?)\};', text, re.S):
        body.append(m.group(1))
    out = {}

    def ev(expr):
        expr = re.sub(r'//.*', '', expr).strip()
        names = re.findall(r'[A-Za-z_]\w*', expr)
        for n in sorted(set(names), key=len, reverse=True):
            if n in out:
                expr = re.sub(r'\b' + n + r'\b', str(out[n]), expr)
            elif n in values:
                expr = re.sub(r'\b' + n + r'\b', '(' + values[n] + ')', expr)
        try:
            return int(eval(expr, {'__builtins__': {}}, {}))
        except Exception:
            return None

    for chunk in body:
        nxt = 0
        for raw in re.sub(r'/\*.*?\*/', '', chunk, flags=re.S).split('\n'):
            line = re.sub(r'//.*', '', raw).strip().rstrip(',')
            if not line or line.startswith('#'):
                continue
            for part in [p.strip() for p in line.split(',') if p.strip()]:
                if '=' in part:
                    name, expr = [x.strip() for x in part.split('=', 1)]
                    v = ev(expr)
                    if v is None:
                        continue
                else:
                    name, v = part, nxt
                out[name] = v
                nxt = v + 1
    # #define simples que no estaban en un enum
    for name, expr in values.items():
        if name not in out:
            v = ev(expr)
            if v is not None:
                out[name] = v
    return out


def id_to_const(consts, prefix, skip=()):
    """id -> constante; si varias comparten valor, la primera en orden de aparición."""
    out = {}
    for name, v in consts.items():
        if not name.startswith(prefix) or any(name.startswith(s) or name.endswith(s) for s in skip):
            continue
        out.setdefault(v, name)
    return out


def make_codec(charmap):
    dec = {int(k): v for k, v in charmap.items()}
    enc = {}
    for b, ch in sorted(dec.items()):
        enc.setdefault(ch, b)
    return dec, enc


def encode(text, enc):
    return bytes(enc[c] for c in text) + bytes([EOS])


def decode(rom, off, dec, limit=24):
    out = []
    for i in range(limit):
        b = rom[off + i]
        if b == EOS:
            return ''.join(out)
        if b not in dec:
            return None
        out.append(dec[b])
    return None


def find_all(rom, needle):
    res, i = [], rom.find(needle)
    while i >= 0:
        res.append(i)
        i = rom.find(needle, i + 1)
    return res


def solve_table(cands):
    """cands: {id: [offset, ...]}. Base y tamaño con los que todos los ids caen en un candidato."""
    ids = sorted(cands)
    if len(ids) < 2:
        raise SystemExit(f'hacen falta al menos dos nombres conocidos, hay {len(ids)}')
    a, b = ids[0], ids[-1]
    best = None
    for pa in cands[a]:
        for pb in cands[b]:
            if (pb - pa) % (b - a):
                continue
            stride = (pb - pa) // (b - a)
            if stride <= 0 or stride > 512:
                continue
            base = pa - a * stride
            hits = sum(1 for i in ids if base + i * stride in cands[i])
            if hits == len(ids) and (best is None or stride < best[1]):
                best = (base, stride)
    if not best:
        raise SystemExit(f'no hay base/tamaño que cuadre con todos: {cands}')
    return best


def pointer_cands(rom, name, enc):
    out = []
    for off in find_all(rom, encode(name, enc)):
        out += find_all(rom, struct.pack('<I', ROM_BASE + off))
    return out


def read_ptr_table(rom, base, stride, dec, count):
    names = {}
    for i in range(1, count):
        ptr = struct.unpack_from('<I', rom, base + i * stride)[0]
        if not ROM_BASE <= ptr < ROM_BASE + len(rom):
            names[i] = None
            continue
        names[i] = decode(rom, ptr - ROM_BASE, dec)
    return names


def main():
    args = sys.argv[1:]
    max_species = None
    if '--max-species' in args:
        k = args.index('--max-species')
        max_species = int(args[k + 1])
        del args[k:k + 2]
    rom_path, symbols_path, known_path, consts_dir, out_path = args
    rom = load_rom(rom_path)
    symbols = json.loads(Path(symbols_path).read_text(encoding='utf-8'))
    sha = hashlib.sha256(rom).hexdigest()
    if sha != symbols.get('romSha256'):
        raise SystemExit('la ROM no es la de esos símbolos')
    dec, enc = make_codec(symbols['charmap'])
    known = json.loads(Path(known_path).read_text(encoding='utf-8'))
    if isinstance(known, str):
        known = json.loads(known)
    if isinstance(known, dict):
        known = known['team']

    cdir = Path(consts_dir)
    species_c = parse_enum_or_defines((cdir / 'species.h').read_text(encoding='utf-8'), 'SPECIES_')
    moves_c = parse_enum_or_defines((cdir / 'moves.h').read_text(encoding='utf-8'), 'MOVE_')
    items_c = parse_enum_or_defines((cdir / 'items.h').read_text(encoding='utf-8'), 'ITEM_')
    species_ids = id_to_const(species_c, 'SPECIES_', skip=('SPECIES_GEN', '_START', '_END', 'SPECIES_EGG', 'NUM_'))
    move_ids = id_to_const(moves_c, 'MOVE_', skip=('MOVES_COUNT', 'MOVE_UNAVAILABLE'))
    item_ids = id_to_const(items_c, 'ITEM_', skip=('ITEMS_COUNT', 'ITEM_FIELD_ARROW'))
    moves_count = moves_c.get('MOVES_COUNT')
    items_count = items_c.get('ITEMS_COUNT')
    if not moves_count or not items_count:
        raise SystemExit(f'no encuentro MOVES_COUNT/ITEMS_COUNT en las cabeceras ({moves_count}, {items_count})')
    n_species = max_species or species_c.get('SPECIES_GEN4_END') or 493

    # Especies (nombre dentro de la estructura)
    sp_known = {m['id']: m['name'] for m in known}
    sp_base, sp_stride = solve_table({i: find_all(rom, encode(n, enc)) for i, n in sp_known.items()})
    species = {i: decode(rom, sp_base + i * sp_stride, dec) for i in range(1, n_species + 1)}

    # Movimientos y objetos (punteros)
    mv_known = {mv['id']: mv['name'] for m in known for mv in (m.get('moves') or [])}
    mv_base, mv_stride = solve_table({i: pointer_cands(rom, n, enc) for i, n in mv_known.items()})
    moves = read_ptr_table(rom, mv_base, mv_stride, dec, moves_count)
    it_known = {m['item']['id']: m['item']['name'] for m in known if m.get('item')}
    it_base, it_stride = solve_table({i: pointer_cands(rom, n, enc) for i, n in it_known.items()})
    items = read_ptr_table(rom, it_base, it_stride, dec, items_count)

    # Comprobación: todos los conocidos salen igual de la tabla.
    for table, kn, what in ((species, sp_known, 'especie'), (moves, mv_known, 'movimiento'), (items, it_known, 'objeto')):
        for i, n in kn.items():
            if table.get(i) != n:
                raise SystemExit(f'{what} {i}: tabla «{table.get(i)}», conocido «{n}»')

    def rows(table, consts):
        return {str(i): {'name': n, 'const': consts.get(i)} for i, n in sorted(table.items()) if n}

    out = {
        'romSha256': sha,
        'source': 'ROM del pack (texto del juego), localizado con extract-expansion-names.py',
        'layout': {
            'species': {'base': hex(ROM_BASE + sp_base), 'stride': sp_stride},
            'moves': {'base': hex(ROM_BASE + mv_base), 'stride': mv_stride, 'count': moves_count},
            'items': {'base': hex(ROM_BASE + it_base), 'stride': it_stride, 'count': items_count},
        },
        'known': {'species': len(sp_known), 'moves': len(mv_known), 'items': len(it_known)},
        'unreadable': {
            'species': [i for i, n in species.items() if not n],
            'moves': [i for i, n in moves.items() if not n],
            'items': [i for i, n in items.items() if not n],
        },
        'species': rows(species, species_ids),
        'moves': rows(moves, move_ids),
        'items': rows(items, item_ids),
    }
    Path(out_path).write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding='utf-8')
    print(json.dumps({k: out[k] for k in ('layout', 'known')}, indent=1))
    print('ilegibles:', {k: len(v) for k, v in out['unreadable'].items()})
    print('filas:', {k: len(out[k]) for k in ('species', 'moves', 'items')})


if __name__ == '__main__':
    main()
