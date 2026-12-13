"""Imagen del entrenador derrotado de cada daily, sacada de las gráficas con las que se compiló
su ROM (igual que extract-front-sprites.py con los sprites frontales), y comprobada contra la ROM.

  Daily Red     TRAINER_PIC_RED              pret/pokefirered 037335f: red_front_pic.png + palettes/red.pal
  Daily Gold    TRAINER_PIC_ELITE_FOUR_LANCE  el parche de Daily Gold lo cambia por ethan_front_pic
                                             (patches/pokefirered-dailyred.patch, PNG y .pal)
  Daily Steven  TRAINER_PIC_STEVEN           pokeemerald-expansion 8fb02c6: front_pics/steven.png
  Daily Cintia  TRAINER_PIC_HOL_CYNTHIA      patches/hall-of-legends.patch de dailycintia: hol_cynthia.png
  Steven (sello) TRAINER_PIC_MAY / _WALLY    pokeemerald-expansion 8fb02c6: may.png + may.pal, wally.png + wally.pal
                 (AURA y BLASCO de Daily Steven; dailysteven-aura.png y dailysteven-blasco.png)

Salida: <out>/<juego>.png, 64×64 RGBA, color 0 transparente, colores de 5 bits.
Comprobación (--rom juego=ruta.gba[.gz]):
  pokefirered: busca la tabla gTrainerFrontPicTable de la ROM (punteros + tamaño 0x800 + etiqueta
  igual al índice), descomprime (LZ77) la imagen y la paleta del índice y las compara píxel a píxel.
  expansion: la paleta va sin comprimir; se busca byte a byte (la imagen va con otra compresión).

Uso: python -I scripts/extract-trainer-pics.py <pfr> <exp> <gold.patch> <hol.patch> <out> [--rom juego=ruta ...]
"""
import base64, gzip, io, json, sys, zlib
from PIL import Image

PICS = {
    'dailyred': {'base': 'pfr', 'index': 135, 'pic': 'TRAINER_PIC_RED'},
    'dailygold': {'base': 'pfr', 'index': 115, 'pic': 'TRAINER_PIC_ELITE_FOUR_LANCE (ethan_front_pic)'},
    'dailysteven': {'base': 'exp', 'pic': 'TRAINER_PIC_STEVEN'},
    'dailycintia': {'base': 'exp', 'pic': 'TRAINER_PIC_HOL_CYNTHIA'},
    # Compañeros de Daily Steven (sello de la tarjeta): AURA = TRAINER_HOL_MAY, BLASCO = TRAINER_HOL_WALLY.
    'dailysteven-aura': {'base': 'exp', 'pic': 'TRAINER_PIC_MAY (TRAINER_HOL_MAY, «AURA»)'},
    'dailysteven-blasco': {'base': 'exp', 'pic': 'TRAINER_PIC_WALLY (TRAINER_HOL_WALLY, «BLASCO»)'},
}

B85 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!#$%&()*+-;<=>?@^_`{|}~'

def git_literal(patch, path):
    """Archivo nuevo de un «GIT binary patch» (literal, base85 de git + zlib)."""
    lines = open(patch, encoding='utf-8', errors='replace').read().split('\n')
    i = next(k for k, l in enumerate(lines) if l.startswith('diff --git') and l.endswith('b/' + path))
    while not lines[i].startswith('literal '):
        i += 1
    i += 1
    data = bytearray()
    while lines[i].strip():
        l = lines[i].rstrip('\r')
        n = ord(l[0]) - (64 if l[0] <= 'Z' else 70)
        chunk = bytearray()
        body = l[1:]
        for k in range(0, len(body), 5):
            acc = 0
            for ch in body[k:k + 5]:
                acc = acc * 85 + B85.index(ch)
            chunk += acc.to_bytes(4, 'big')
        data += chunk[:n]
        i += 1
    return zlib.decompress(bytes(data))

def patch_text(patch, path):
    """Archivo nuevo de texto de un parche: las líneas «+» de su hunk."""
    lines = open(patch, encoding='utf-8', errors='replace').read().split('\n')
    i = next(k for k, l in enumerate(lines) if l.startswith('diff --git') and l.endswith('b/' + path))
    while not lines[i].startswith('@@'):
        i += 1
    out = []
    for l in lines[i + 1:]:
        if not l.startswith('+'):
            break
        out.append(l[1:].rstrip('\r'))
    return '\n'.join(out)

def jasc(text):
    rows = text.split('\n')[3:19]
    return [tuple(int(v) for v in r.split()) for r in rows]

def five_bit(c):
    return tuple((v >> 3) * 255 // 31 for v in c)

def sources(pfr, exp, gold_patch, hol_patch):
    """juego → (imagen indexada, paleta de 16 colores RGB de 8 bits tal cual en la fuente)."""
    red = Image.open(f'{pfr}/graphics/trainers/front_pics/red_front_pic.png')
    red_pal = jasc(open(f'{pfr}/graphics/trainers/palettes/red.pal', encoding='ascii').read())
    eth = Image.open(io.BytesIO(git_literal(gold_patch, 'graphics/trainers/front_pics/ethan_front_pic.png')))
    eth_pal = jasc(patch_text(gold_patch, 'graphics/trainers/palettes/ethan_front_pic.pal'))
    stv = Image.open(f'{exp}/graphics/trainers/front_pics/steven.png')
    cyn = Image.open(io.BytesIO(git_literal(hol_patch, 'graphics/trainers/front_pics/hol_cynthia.png')))
    may = Image.open(f'{exp}/graphics/trainers/front_pics/may.png')
    wally = Image.open(f'{exp}/graphics/trainers/front_pics/wally.png')
    # En estos dos la paleta va aparte (palettes/*.pal, JASC).
    may_pal = jasc(open(f'{exp}/graphics/trainers/palettes/may.pal', encoding='ascii').read())
    wally_pal = jasc(open(f'{exp}/graphics/trainers/palettes/wally.pal', encoding='ascii').read())
    def png_pal(im):
        p = im.getpalette()[:48]
        return [tuple(p[k:k + 3]) for k in range(0, 48, 3)]
    return {
        'dailyred': (red, red_pal),
        'dailygold': (eth, eth_pal),
        'dailysteven': (stv, png_pal(stv)),
        'dailycintia': (cyn, png_pal(cyn)),
        'dailysteven-aura': (may, may_pal),
        'dailysteven-blasco': (wally, wally_pal),
    }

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
    if rom[off] != 0x10:
        return None
    size = int.from_bytes(rom[off + 1:off + 4], 'little')
    out = bytearray()
    p = off + 4
    while len(out) < size:
        flags = rom[p]; p += 1
        for bit in range(8):
            if len(out) >= size:
                break
            if flags & (0x80 >> bit):
                b1, b2 = rom[p], rom[p + 1]; p += 2
                n = (b1 >> 4) + 3
                disp = ((b1 & 15) << 8 | b2) + 1
                for _ in range(n):
                    out.append(out[-disp])
            else:
                out.append(rom[p]); p += 1
    return bytes(out)

def find_pfr_tables(rom, count=140):
    """Tablas candidatas (imágenes, paletas): entradas de 8 bytes con puntero a la ROM y etiqueta
    igual al índice (en las de imágenes, tras el tamaño). También salen las de los
    Pokémon (mismo formato): verify() prueba todas y se queda con la que coincide."""
    def ptr(o):
        v = int.from_bytes(rom[o:o + 4], 'little')
        return 0x08000000 <= v < 0x08000000 + len(rom)
    pics, pals = [], []
    o = 0
    while o < len(rom) - 8 * count:
        if all(ptr(o + 8 * k) and rom[o + 8 * k + 6:o + 8 * k + 8] == k.to_bytes(2, 'little')
               for k in range(count)):
            pics.append(o); o += 8 * count; continue
        if all(ptr(o + 8 * k) and rom[o + 8 * k + 4:o + 8 * k + 6] == k.to_bytes(2, 'little') for k in range(count)):
            pals.append(o); o += 8 * count; continue
        o += 4
    return pics, pals

def verify(game, im, pal, rom_path):
    rom = (gzip.open if rom_path.endswith('.gz') else open)(rom_path, 'rb').read()
    info = PICS[game]
    if info['base'] == 'exp':
        ok = gbapal(pal) in rom
        return {'palette': ok, 'pixels': 'no comprobado (compresión smol de la expansión)'}
    pics, pals = find_pfr_tables(rom)
    k = info['index']
    entry = lambda t: int.from_bytes(rom[t + 8 * k:t + 8 * k + 4], 'little') - 0x08000000
    pix = next((t for t in pics if lz77(rom, entry(t)) == tiles4bpp(im)), None)
    col = next((t for t in pals if lz77(rom, entry(t)) == gbapal(pal)), None)
    return {'pixels': pix is not None, 'palette': col is not None,
            'table': hex(0x08000000 + pix) if pix is not None else None}

def main(argv):
    pfr, exp, gold_patch, hol_patch, out = argv[:5]
    roms = dict(a.split('=', 1) for a in argv[6:]) if len(argv) > 5 and argv[5] == '--rom' else {}
    report = {}
    for game, (im, pal) in sources(pfr, exp, gold_patch, hol_patch).items():
        assert im.mode == 'P' and im.size == (64, 64), (game, im.mode, im.size)
        rgba = Image.new('RGBA', im.size, (0, 0, 0, 0))
        src, dst = im.load(), rgba.load()
        for y in range(64):
            for x in range(64):
                c = src[x, y] & 15
                if c:
                    dst[x, y] = (*five_bit(pal[c]), 255)
        rgba.save(f'{out}/{game}.png', optimize=True)
        report[game] = {'pic': PICS[game]['pic']}
        if game in roms:
            report[game]['rom'] = verify(game, im, pal, roms[game])
    print(json.dumps(report, ensure_ascii=False, indent=1))

if __name__ == '__main__':
    main(sys.argv[1:])
