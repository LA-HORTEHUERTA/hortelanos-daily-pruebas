#!/usr/bin/env python3
"""
Comprueba runner/names-es-data.js contra el texto real de las ROM de los packs.

- Red y Gold (pokefirered): localiza gSpeciesNames (u8[11] por id), gMoveNames (u8[13])
  y gItems (estructura de 44 bytes con el nombre u8[14] al principio) a partir de los
  propios nombres de la tabla, y compara TODAS las entradas con lo que hay en la ROM.
- Steven y Cintia: la tabla salió de su ROM (extract-expansion-names.py); aquí se comprueba
  que la ROM es la de ese SHA-256.

No forma parte de `npm test` (necesita las ROM). Repetir con cada pack nuevo.

Uso:
  python -I verify-names-es.py <names-es-data.js> <charmap.txt de pokefirered ES>
         gen3=<rom.gba[.gz]> [gen3=<otra rom>] [expansion=<rom.gba[.gz]> ...]
"""

import gzip
import hashlib
import json
import re
import sys
from pathlib import Path

EOS = 0xFF


def load_rom(path):
    data = Path(path).read_bytes()
    return gzip.decompress(data) if path.endswith('.gz') else data


def load_tables(js_path):
    text = Path(js_path).read_text(encoding='utf-8')
    gen3 = json.loads(re.search(r'export const GEN3_NAMES_ES = (\{.*?\});\n', text, re.S).group(1))
    exp = json.loads(re.search(r'export const EXPANSION_NAMES_ES = (\[.*?\]);\n', text, re.S).group(1))
    return gen3, exp


def load_charmap(path):
    enc = {}
    for line in Path(path).read_text(encoding='utf-8').splitlines():
        m = re.match(r"^'(\\'|.)'\s*=\s*([0-9A-Fa-f]{2})\s*$", line)
        if m:
            ch = "'" if m.group(1) == "\\'" else m.group(1)
            enc.setdefault(ch, int(m.group(2), 16))
    return enc


def encode(name, enc):
    return bytes(enc[c] for c in name)


def find_all(rom, needle):
    out, i = [], rom.find(needle)
    while i >= 0:
        out.append(i)
        i = rom.find(needle, i + 1)
    return out


def locate(rom, names, enc, stride):
    """Base de una tabla de tamaño fijo: la que hace caer todos los nombres en su id."""
    ids = sorted(int(i) for i in names)
    first, last = ids[0], ids[-1]
    for p in find_all(rom, encode(names[str(first)], enc) + bytes([EOS])):
        base = p - first * stride
        q = base + last * stride
        if rom[q:q + len(names[str(last)]) + 1] == encode(names[str(last)], enc) + bytes([EOS]):
            return base
    return None


def compare(rom, names, enc, base, stride):
    bad = []
    for i, name in names.items():
        off = base + int(i) * stride
        want = encode(name, enc) + bytes([EOS])
        if rom[off:off + len(want)] != want:
            bad.append((int(i), name, rom[off:off + len(want)].hex()))
    return bad


def main():
    js_path, charmap_path, *roms = sys.argv[1:]
    gen3, exp = load_tables(js_path)
    enc = load_charmap(charmap_path)
    failed = False
    for spec in roms:
        kind, path = spec.split('=', 1)
        rom = load_rom(path)
        sha = hashlib.sha256(rom).hexdigest()
        if kind == 'expansion':
            ok = any(b['romSha256'] == sha for b in exp)
            print(f'{Path(path).name}: {"OK" if ok else "FALTA"} tabla para esta ROM ({sha[:12]})')
            failed |= not ok
            continue
        for table, stride in (('species', 11), ('moves', 13), ('items', 44)):
            names = gen3[table]
            base = locate(rom, names, enc, stride)
            if base is None:
                print(f'{Path(path).name} {table}: NO ENCONTRADA')
                failed = True
                continue
            bad = compare(rom, names, enc, base, stride)
            status = 'OK' if not bad else f'{len(bad)} DISTINTOS {bad[:5]}'
            print(f'{Path(path).name} {table}: {len(names)} nombres, base 0x{0x08000000 + base:x}: {status}')
            failed |= bool(bad)
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
