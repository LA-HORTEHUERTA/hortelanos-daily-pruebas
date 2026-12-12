"""Dibuja la sala del Hall of Fame vacía a partir de los datos de mapa del juego.

Lee la disposición del mapa, los metatiles (bloques), los tiles y las paletas del código
fuente del juego (proyectos pret), igual que extract-front-sprites.py con los sprites.
Sin jugador, NPC ni cuadros de texto, y sin emulador.

  firered  pret/pokefirered: PokemonLeague_HallOfFame (GBA, bloques de 16 px)
  emerald  pret/pokeemerald: EverGrandeCity_HallOfFame (GBA, bloques de 16 px)
  gold     pret/pokegold:    HallOfFame (GBC, bloques de 32 px, paletas «indoor» de día)

Uso: python -I scripts/render-hof-room.py <firered|emerald|gold> <repo pret> <salida.png>
"""
import sys
from PIL import Image

# include/fieldmap.h de cada proyecto: (tiles, metatiles, paletas) de la tileset primaria.
GBA_ROOMS = {
    'firered': dict(layout='PokemonLeague_HallOfFame', w=11, h=13, primary='primary/building',
                    secondary='secondary/hall_of_fame', prim=(640, 640, 7)),
    'emerald': dict(layout='EverGrandeCity_HallOfFame', w=15, h=17, primary='primary/building',
                    secondary='secondary/cable_club', prim=(512, 512, 6)),
}

def read_pal(path):
    lines = open(path, encoding='ascii').read().split('\n')[3:19]
    # Color de 5 bits, como lo muestra la GBA.
    return [tuple((int(v) >> 3) * 255 // 31 for v in l.split()) for l in lines]

def u16s(path):
    b = open(path, 'rb').read()
    return [int.from_bytes(b[i:i + 2], 'little') for i in range(0, len(b), 2)]

def render_gba(src, layout, w, h, primary, secondary, prim):
    NUM_TILES_PRIMARY, NUM_METATILES_PRIMARY, NUM_PALS_PRIMARY = prim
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
    return img


def render_gold(src):
    """GBC: bloque de 4×4 tiles (metatiles.bin, 16 bytes), tiles 2bpp en PNG gris (blanco = color 0),
    paleta de cada tile en ice_path_palette_map.asm y colores de bg_tiles.pal. El mapa HallOfFame
    usa TILESET_ICE_PATH, entorno INDOOR y PALETTE_DAY: EnvironmentColorsPointers → .IndoorColors
    (día) = paletas $20–$26 y $07 de bg_tiles.pal."""
    blk = open(f'{src}/maps/HallOfFame.blk', 'rb').read()
    w, h = 5, 7  # constants/map_constants.asm: map_const HALL_OF_FAME, 5, 7
    assert len(blk) == w * h
    meta = open(f'{src}/data/tilesets/ice_path_metatiles.bin', 'rb').read()
    im = Image.open(f'{src}/gfx/tilesets/ice_path.png').convert('L')
    cols = im.size[0] // 8
    gpx = im.load()
    tile_pal = []
    names = ['GRAY', 'RED', 'GREEN', 'WATER', 'YELLOW', 'BROWN', 'ROOF', 'TEXT']
    for line in open(f'{src}/gfx/tilesets/ice_path_palette_map.asm', encoding='ascii'):
        line = line.strip()
        if line.startswith('tilepal'):
            parts = [p.strip() for p in line[len('tilepal'):].split(',')]
            tile_pal += [names.index(p) for p in parts[1:]]
    pals = []
    for line in open(f'{src}/gfx/tilesets/bg_tiles.pal', encoding='ascii'):
        line = line.split(';')[0].strip()
        if line.startswith('RGB'):
            v = [int(x) for x in line[3:].replace(',', ' ').split()]
            pals.append([tuple(c * 255 // 31 for c in v[i:i + 3]) for i in range(0, 12, 3)])
    indoor_day = [0x20, 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x07]
    img = Image.new('RGB', (w * 32, h * 32))
    out_px = img.load()
    for by in range(h):
        for bx in range(w):
            ids = meta[blk[by * w + bx] * 16: blk[by * w + bx] * 16 + 16]
            for k, t in enumerate(ids):
                pal = pals[indoor_day[tile_pal[t]]]
                ox, oy = bx * 32 + (k % 4) * 8, by * 32 + (k // 4) * 8
                for y in range(8):
                    for x in range(8):
                        v = gpx[(t % cols) * 8 + x, (t // cols) * 8 + y]
                        out_px[ox + x, oy + y] = pal[(255 - v) * 3 // 255]
    return img


def load_capture(path, size=(256, 192)):
    """Captura de la pantalla de arriba de la DS (Platino): 256×192 a 1×, o ampliada por un
    factor entero sin suavizado, que se deshace comprobando que cada bloque es de un solo color."""
    img = Image.open(path).convert('RGB')
    w, h = img.size
    k = w // size[0]
    if (w, h) != (size[0] * k, size[1] * k) or k < 1:
        raise SystemExit(f'{path}: {w}×{h} no es {size[0]}×{size[1]} ni un múltiplo entero')
    small = img.resize(size, Image.NEAREST)
    if k > 1 and small.resize((w, h), Image.NEAREST).tobytes() != img.tobytes():
        raise SystemExit(f'{path}: ampliada ×{k} con suavizado; hace falta la captura a 1×')
    # Colores de 5 bits, como los de la DS.
    return small.point(lambda v: (v >> 3) * 255 // 31), k


def main(kind, src, out):
    if kind == 'capture':
        img, k = load_capture(src)
        print(f'captura ×{k} -> 1×')
    else:
        img = render_gold(src) if kind == 'gold' else render_gba(src, **GBA_ROOMS[kind])
    colors = len(img.getcolors(1 << 16))
    # Paleta corta: como mucho 16 colores, sin tramado.
    if colors > 16:
        img = img.quantize(16, dither=Image.Dither.NONE)
    img.save(out, optimize=True)
    print('ok', out, img.size, f'{colors} colores ->', len(img.convert('RGB').getcolors(1 << 16)))

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], sys.argv[3])
