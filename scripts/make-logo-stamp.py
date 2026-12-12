"""Reduce el logo de Javier a sello de la tarjeta: resolución y paleta de la tarjeta.

El logo original (1024×1024, fondo negro) no va en el repo; solo el resultado.
1) quita el fondo negro unido a los bordes (relleno desde las esquinas);
2) recorta y reduce a SIZE px de alto;
3) cada píxel pasa al color más cercano de la paleta de la tarjeta (PAL de share-card.js),
   sin tramado; transparencia a todo o nada.
La rotación y el desgaste se hacen en canvas al dibujar la tarjeta (share-card.js).

Uso: python -I scripts/make-logo-stamp.py <logo.png> runner/brand/logo-stamp.png
"""
import sys
from PIL import Image, ImageDraw

SIZE = 56
# Colores de PAL (share-card.js) que usa el sello.
PALETTE = {
    'ink': (0x10, 0x18, 0x20),
    'blueDark': (0x18, 0x30, 0x70),
    'paper': (0xf8, 0xf8, 0xf0),
    'yellow': (0xf8, 0xd0, 0x30),
    'yellowDark': (0xd8, 0xa0, 0x10),
    'white': (0xf8, 0xf8, 0xf8),
    'cream': (0xf0, 0xd8, 0xa0),
    'brown': (0x80, 0x48, 0x20),
}

def nearest(c):
    return min(PALETTE.values(), key=lambda p: sum((a - b) ** 2 for a, b in zip(c, p)))

def main(src, out):
    im = Image.open(src).convert('RGB')
    # Marca el fondo: relleno desde las esquinas sobre negro casi puro.
    mask = im.copy()
    for corner in [(0, 0), (im.width - 1, 0), (0, im.height - 1), (im.width - 1, im.height - 1)]:
        ImageDraw.floodfill(mask, corner, (255, 0, 255), thresh=40)
    a = Image.new('L', im.size, 255)
    mp, ap = mask.load(), a.load()
    for y in range(im.height):
        for x in range(im.width):
            if mp[x, y] == (255, 0, 255):
                ap[x, y] = 0
    box = a.getbbox()
    im, a = im.crop(box), a.crop(box)
    w = round(im.width * SIZE / im.height)
    # Reducción por mayoría: cada píxel de salida toma el color de paleta más frecuente de su
    # bloque (sin mezclar colores, que daría tonos fuera de la paleta y ruido).
    colors = list(PALETTE.values())
    ip, apx = im.load(), a.load()
    cache = {}
    small = Image.new('RGBA', (w, SIZE), (0, 0, 0, 0))
    sp = small.load()
    for oy in range(SIZE):
        y0, y1 = oy * im.height // SIZE, (oy + 1) * im.height // SIZE
        for ox in range(w):
            x0, x1 = ox * im.width // w, (ox + 1) * im.width // w
            votes = {}
            for y in range(y0, y1, 2):
                for x in range(x0, x1, 2):
                    if apx[x, y] < 128:
                        k = None
                    else:
                        c = ip[x, y]
                        k = cache.get(c)
                        if k is None:
                            k = cache[c] = nearest(c)
                    votes[k] = votes.get(k, 0) + 1
            best = max(votes, key=votes.get)
            sp[ox, oy] = (*best, 255) if best else (0, 0, 0, 0)
    small.save(out, optimize=True)
    print('ok', out, small.size, len(small.getcolors(1 << 16)), 'colores (con transparente)')

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
