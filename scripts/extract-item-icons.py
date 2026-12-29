"""Iconos de objetos para los sellos de logros (paso 4 de la 3.1.0), sacados de las gráficas con las
que se compila Rojo Fuego (pret/pokefirered 037335f, base de Daily Red y Daily Gold) y comprobados
contra la ROM, igual que extract-trainer-pics.py con los entrenadores.

Cada objeto se dibuja como en el juego: la imagen y la paleta salen de sItemIconTable
(src/data/item_icon_table.h), no del nombre del PNG. Varios objetos comparten imagen con otra paleta
(p. ej. RESTAURAR TODO usa la imagen de HIPERPOCIÓN con su propia paleta, y PERLA GRANDE la paleta
de PERLA).

Salida: <out>/<objeto en minúsculas>.png, 24×24 RGBA, color 0 transparente, colores de 5 bits, y
<out>/SOURCE.json con el origen y la comprobación.
Comprobación (--rom juego=ruta.gba[.gz], se puede repetir): busca sItemIconTable en la ROM
(ITEMS_COUNT + 1 entradas de dos punteros) y compara, descomprimidas (LZ77), la imagen y la paleta
de cada objeto.

Uso: python -I scripts/extract-item-icons.py <pokefirered> <out> [--rom juego=ruta ...]
"""
import gzip, json, re, subprocess, sys
from pathlib import Path
from PIL import Image

# Objeto → logro (tabla aprobada en el paso 4). Solo se extraen estos.
ITEMS = {
    'ITEM_MIRACLE_SEED': 'firstWin (Primera cosecha)',
    'ITEM_BERRY_POUCH': 'wins (Cosecha)',
    'ITEM_FIRE_STONE': 'winStreak (En racha)',
    'ITEM_LEFTOVERS': 'playDays (Constancia)',
    'ITEM_FRESH_WATER': 'playStreak (Ni un día sin huerto)',
    'ITEM_SITRUS_BERRY': 'anyWinStreak (Racha de cosecha)',
    'ITEM_MASTER_BALL': 'fullHouse (Pleno al huerto)',
    'ITEM_TOWN_MAP': 'weekTour (Gira semanal)',
    'ITEM_BIG_PEARL': 'perfectWeek (Semana redonda)',
    'ITEM_POKE_BALL': 'dex (Pokédex del daily)',
    'ITEM_SOOTHE_BELL': 'loyal (Compañero fiel)',
    'ITEM_STAR_PIECE': 'allVariants (Coleccionista de sellos)',
    'ITEM_QUICK_CLAW': 'allFirstTry (A la primera, en todos)',
    'ITEM_FULL_RESTORE': 'noLoss (Sin bajas)',
    'ITEM_FOCUS_BAND': 'lastStand (Por los pelos)',
    'ITEM_POKE_FLUTE': 'early (Madrugador)',
    'ITEM_MOON_STONE': 'nightOwl (Noctámbulo)',
    'ITEM_RARE_CANDY': 'dateXmas (Turrón y Poké Balls)',
    'ITEM_CLEANSE_TAG': 'dateTuesday13 (Martes y 13)',
    'ITEM_NUGGET': 'meta (Vitrina)',
    'ITEM_ULTRA_BALL': 'fullHouseStreak (Pleno tras pleno)',
    'ITEM_MAX_REVIVE': 'untouched (Ni un rasguño)',
    'ITEM_BLUK_BERRY': 'dateNye (Las uvas, después)',
    'ITEM_PREMIER_BALL': 'dateNewYear (Año nuevo, equipo nuevo)',
    'ITEM_STARDUST': 'shinyWin (¿Has visto eso?)',
    'ITEM_SILK_SCARF': 'noLossStreak (Impecables)',
    'ITEM_SACRED_ASH': 'noLossAll (Nadie se queda atrás)',
    'ITEM_COIN_CASE': 'itemsWon (Mochila de campeón)',
    'ITEM_TM01': 'movesWon (Repertorio)',
    'ITEM_BIG_MUSHROOM': 'monthWins (Mes de cosecha)',
    'ITEM_TEA': 'variantLoyal (Viejos conocidos, respaldo del sello)',
    'ITEM_VS_SEEKER': 'everyWeekday (Siete días, siete victorias)',
    'ITEM_LAVA_COOKIE': 'anniversary (Aniversario)',
}

SIZE = 24


def read(src, rel):
    return (Path(src) / rel).read_text(encoding='utf-8')


def five_bit(c):
    return tuple((v >> 3) * 255 // 31 for v in c)


def jasc(text):
    rows = text.split('\n')[3:19]
    return [tuple(int(v) for v in r.split()) for r in rows]


def item_ids(src):
    """ITEM_X → número (include/constants/items.h)."""
    ids = {}
    for m in re.finditer(r'#define\s+(ITEM_\w+)\s+(\d+)\b', read(src, 'include/constants/items.h')):
        ids[m.group(1)] = int(m.group(2))
    return ids


def icon_table(src):
    """ITEM_X → (símbolo de la imagen, símbolo de la paleta), de sItemIconTable."""
    out = {}
    for m in re.finditer(r'\[(ITEM_\w+)\]\s*=\s*\{\s*(gItemIcon_\w+)\s*,\s*(gItemIconPalette_\w+)\s*\}',
                         read(src, 'src/data/item_icon_table.h')):
        out[m.group(1)] = (m.group(2), m.group(3))
    return out


def symbol_files(src):
    """Símbolo → ruta del archivo fuente (src/data/graphics/items.h, sin .lz ni extensión binaria)."""
    out = {}
    for m in re.finditer(r'const u32 (gItemIcon\w*)\[\]\s*=\s*INCBIN_U32\("([^"]+)"\)',
                         read(src, 'src/data/graphics/items.h')):
        out[m.group(1)] = m.group(2)
    return out


def source_of(src, item, table, files):
    """(imagen indexada, paleta de 16 colores RGB, rutas) de un objeto, como lo dibuja el juego."""
    pic_sym, pal_sym = table[item]
    pic_path = re.sub(r'\.4bpp\.lz$', '.png', files[pic_sym])
    pal_path = re.sub(r'\.gbapal\.lz$', '.pal', files[pal_sym])
    im = Image.open(Path(src) / pic_path)
    assert im.mode == 'P' and im.size == (SIZE, SIZE), (item, im.mode, im.size)
    pal = jasc(read(src, pal_path))
    return im, pal, {'image': pic_path, 'palette': pal_path, 'symbols': [pic_sym, pal_sym]}


def to_rgba(im, pal):
    rgba = Image.new('RGBA', im.size, (0, 0, 0, 0))
    s, d = im.load(), rgba.load()
    for y in range(im.height):
        for x in range(im.width):
            c = s[x, y] & 15
            if c:
                d[x, y] = (*five_bit(pal[c]), 255)
    return rgba


def gbapal(pal):
    return b''.join(((r >> 3) | ((g >> 3) << 5) | ((b >> 3) << 10)).to_bytes(2, 'little') for r, g, b in pal)


def tiles4bpp(im):
    px = im.load()
    out = bytearray()
    for ty in range(im.height // 8):
        for tx in range(im.width // 8):
            for y in range(8):
                for x in range(0, 8, 2):
                    a = px[tx * 8 + x, ty * 8 + y] & 15
                    b = px[tx * 8 + x + 1, ty * 8 + y] & 15
                    out.append(a | (b << 4))
    return bytes(out)


def lz77(rom, off):
    if off < 0 or off + 4 > len(rom) or rom[off] != 0x10:
        return None
    size = int.from_bytes(rom[off + 1:off + 4], 'little')
    if size > 0x10000:
        return None
    out = bytearray()
    p = off + 4
    try:
        while len(out) < size:
            flags = rom[p]; p += 1
            for bit in range(8):
                if len(out) >= size:
                    break
                if flags & (0x80 >> bit):
                    b1, b2 = rom[p], rom[p + 1]; p += 2
                    n = (b1 >> 4) + 3
                    disp = ((b1 & 15) << 8 | b2) + 1
                    if disp > len(out):
                        return None
                    for _ in range(n):
                        out.append(out[-disp])
                else:
                    out.append(rom[p]); p += 1
    except IndexError:
        return None
    return bytes(out)


def find_icon_table(rom, count, probe):
    """Inicio de sItemIconTable: `count` entradas de dos punteros a la ROM, y la del objeto de prueba
    (índice, imagen) descomprime a su imagen."""
    def ptr(o):
        v = int.from_bytes(rom[o:o + 4], 'little')
        return 0x08000000 <= v < 0x08000000 + len(rom)
    k, tiles = probe
    o = 0
    end = len(rom) - 8 * count
    while o < end:
        if ptr(o) and ptr(o + 4) and ptr(o + 8 * k) and ptr(o + 8 * k + 4):
            pic = int.from_bytes(rom[o + 8 * k:o + 8 * k + 4], 'little') - 0x08000000
            if lz77(rom, pic) == tiles and all(ptr(o + 4 * j) for j in range(2 * count)):
                return o
        o += 4
    return None


def verify(rom_path, sources, ids, count):
    rom = (gzip.open if rom_path.endswith('.gz') else open)(rom_path, 'rb').read()
    first = next(iter(sources))
    table = find_icon_table(rom, count, (ids[first], tiles4bpp(sources[first][0])))
    if table is None:
        return {'table': None, 'items': {}}
    res = {}
    for item, (im, pal, _) in sources.items():
        e = table + 8 * ids[item]
        pic = int.from_bytes(rom[e:e + 4], 'little') - 0x08000000
        col = int.from_bytes(rom[e + 4:e + 8], 'little') - 0x08000000
        res[item] = {'pixels': lz77(rom, pic) == tiles4bpp(im), 'palette': lz77(rom, col) == gbapal(pal)}
    return {'table': hex(0x08000000 + table), 'items': res}


def load_sources(src, items=ITEMS):
    ids, table, files = item_ids(src), icon_table(src), symbol_files(src)
    return {item: source_of(src, item, table, files) for item in items}, ids


def main(argv):
    src, out = argv[0], Path(argv[1])
    roms = dict(a.split('=', 1) for a in argv[3:]) if len(argv) > 2 and argv[2] == '--rom' else {}
    out.mkdir(parents=True, exist_ok=True)
    sources, ids = load_sources(src)
    count = ids['ITEMS_COUNT'] + 1 if 'ITEMS_COUNT' in ids else None
    if count is None:
        m = re.search(r'#define\s+ITEMS_COUNT\s+(\d+)', read(src, 'include/constants/items.h'))
        count = int(m.group(1)) + 1
    try:
        commit = subprocess.run(['git', '-C', src, 'rev-parse', 'HEAD'], capture_output=True, text=True).stdout.strip() or None
    except OSError:
        commit = None
    report = {
        'what': 'Iconos de objetos para los sellos de logros (paso 4 de la 3.1.0). 24×24, color 0 transparente, colores de 5 bits, imagen y paleta de sItemIconTable.',
        'script': 'python -I scripts/extract-item-icons.py <pokefirered> runner/sprites/items --rom juego=ruta.gba.gz ...',
        'source': 'https://github.com/pret/pokefirered',
        'commit': commit,
        'files': {},
        'rom': {},
    }
    for item, (im, pal, paths) in sources.items():
        name = item[len('ITEM_'):].lower()
        to_rgba(im, pal).save(out / f'{name}.png', optimize=True)
        report['files'][f'{name}.png'] = {'item': item, 'achievement': ITEMS[item], **paths}
    ok = True
    for game, path in roms.items():
        r = verify(path, sources, ids, count)
        report['rom'][game] = r
        ok = ok and r['table'] is not None and all(v['pixels'] and v['palette'] for v in r['items'].values())
    (out / 'SOURCE.json').write_text(json.dumps(report, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(json.dumps({g: {'table': r['table'], 'ok': sum(v['pixels'] and v['palette'] for v in r['items'].values()), 'of': len(r['items'])} for g, r in report['rom'].items()}, ensure_ascii=False))
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
