"""Dibuja la sala del Hall of Fame vacía a partir de los datos de mapa de la ROM.

Lee la disposición (map.bin), los metatiles, los tiles (tiles.png indexado) y las
paletas (.pal JASC) del código fuente con el que se compiló la ROM, igual que
extract-front-sprites.py con los sprites. Sin jugador, NPC ni cuadros de texto.

Uso: python -I scripts/render-hof-room.py <repo pokefirered> <salida.png>
"""
import sys
from PIL import Image

NUM_TILES_PRIMARY = 640       # pokefirered include/fieldmap.h
NUM_METATILES_PRIMARY = 640
NUM_PALS_PRIMARY = 7

def read_pal(path):
    lines = open(path, encoding='ascii').read().split('\n')[3:19]
    # Color de 5 bits, como lo muestra la GBA.
    return [tuple((int(v) >> 3) * 255 // 31 for v in l.split()) for l in lines]

def u16s(path):
    b = open(path, 'rb').read()
    return [int.from_bytes(b[i:i + 2], 'little') for i in range(0, len(b), 2)]

def main(src, out, layout='PokemonLeague_HallOfFame', w=11, h=13,
         primary='primary/building', secondary='secondary/hall_of_fame'):
    ts = f'{src}/data/tilesets'
    tiles = []
    for name in (primary, secondary):
        im = Image.open(f'{ts}/{name}/tiles.png')
        px = im.load()
        cols = im.size[0] // 8
        n = cols * (im.size[1] // 8)
        part = [[[px[(t % cols) * 8 + x, (t // cols) * 8 + y] & 15 for x in range(8)] for y in range(8)] for t in range(n)]
        if name == primary:
            part += [None] * (NUM_TILES_PRIMARY - len(part))
        tiles += part
    pals = [read_pal(f'{ts}/{primary}/palettes/{i:02}.pal') for i in range(NUM_PALS_PRIMARY)]
    pals += [read_pal(f'{ts}/{secondary}/palettes/{i:02}.pal') for i in range(NUM_PALS_PRIMARY, 13)]
    metas = u16s(f'{ts}/{primary}/metatiles.bin')
    metas += [0] * (NUM_METATILES_PRIMARY * 8 - len(metas))
    metas += u16s(f'{ts}/{secondary}/metatiles.bin')
    blocks = u16s(f'{src}/data/layouts/{layout}/map.bin')
    img = Image.new('RGB', (w * 16, h * 16), (0, 0, 0))
    out_px = img.load()
    backdrop = pals[0][0]
    for by in range(h):
        for bx in range(w):
            mid = blocks[by * w + bx] & 0x3FF
            entry = metas[mid * 8: mid * 8 + 8]
            for k, e in enumerate(entry):
                layer, q = divmod(k, 4)
                tile = tiles[e & 0x3FF] if (e & 0x3FF) < len(tiles) else None
                pal = pals[(e >> 12) & 15] if ((e >> 12) & 15) < len(pals) else pals[0]
                ox, oy = bx * 16 + (q % 2) * 8, by * 16 + (q // 2) * 8
                for y in range(8):
                    for x in range(8):
                        if layer == 0 and tile is None:
                            out_px[ox + x, oy + y] = backdrop
                            continue
                        if tile is None:
                            continue
                        sx = 7 - x if e & 0x400 else x
                        sy = 7 - y if e & 0x800 else y
                        c = tile[sy][sx]
                        if c:
                            out_px[ox + x, oy + y] = pal[c]
                        elif layer == 0:
                            out_px[ox + x, oy + y] = backdrop
    colors = len(img.getcolors(1 << 16))
    # Paleta corta: como mucho 16 colores, sin tramado.
    if colors > 16:
        img = img.quantize(16, dither=Image.Dither.NONE)
    img.save(out, optimize=True)
    print('ok', out, img.size, f'{colors} colores ->', len(img.convert('RGB').getcolors(1 << 16)))

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
