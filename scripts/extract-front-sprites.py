"""Extrae el sprite frontal de cada especie con su paleta normal, como lo dibuja el juego,
y sus variantes (paso 10d): shiny, hembra (expansión), letras de Unown y los datos para
dibujar las manchas de Spinda.

uso: python -I extract-front-sprites.py <pfr|exp> <árbol fuente> <carpeta salida> <informe.json>

Salida en <carpeta salida>:
  <id>.png                 paleta normal (igual que antes del paso 10d)
  shiny/<id>.png           paleta shiny
  female/<id>.png          sprite de hembra con su paleta (solo la expansión)
  female-shiny/<id>.png
  unown/<0-27>.png         letra de Unown (0 = A … 25 = Z, 26 = !, 27 = ?)
  unown-shiny/<0-27>.png
  variants.js              proporción de sexos de las especies con sprite de hembra, y
                           Spinda (índices del sprite, paletas y manchas)
"""
import json, re, sys
from pathlib import Path
from PIL import Image

kind, src, out, report_path = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3]), sys.argv[4]
out.mkdir(parents=True, exist_ok=True)


def read(p):
    return (src / p).read_text(encoding='utf-8')


def active_lines(text):
    """Solo las ramas que compila la ROM: P_GBA_STYLE_SPECIES_GFX/ICONS = FALSE (valor por defecto, sin cambiar)."""
    stack = []
    for line in text.splitlines():
        s = line.strip()
        if s.startswith('#if'):
            if re.search(r'!\s*P_GBA_STYLE_SPECIES_(GFX|ICONS)\b', s): stack.append(True)
            elif re.search(r'\bP_GBA_STYLE_SPECIES_(GFX|ICONS)\b', s): stack.append(False)
            else: stack.append(None)
            continue
        if s.startswith('#else'):
            if stack and stack[-1] is not None: stack[-1] = not stack[-1]
            continue
        if s.startswith('#endif'):
            if stack: stack.pop()
            continue
        if False not in stack:
            yield line


def species_ids():
    text = read('include/constants/species.h')
    ids = {}
    for m in re.finditer(r'^\s*#define\s+(SPECIES_\w+)\s+(\d+)\b', text, re.M):
        ids[m.group(1)] = int(m.group(2))
    for m in re.finditer(r'^\s*(SPECIES_\w+)\s*=\s*(\d+),', text, re.M):
        ids[m.group(1)] = int(m.group(2))
    for m in re.finditer(r'^\s*(SPECIES_\w+)\s*=\s*(SPECIES_\w+),', text, re.M):
        if m.group(2) in ids: ids.setdefault(m.group(1), ids[m.group(2)])
    return ids


def symbol_paths():
    paths = {}
    for line in active_lines(read('src/data/graphics/pokemon.h')):
        m = re.search(r'\b(gMon(?:FrontPic|Palette|ShinyPalette)_\w+)\[\]\s*=\s*INC\w+\("([^"]+)"', line)
        if m:
            p = m.group(2).replace('.4bpp.lz', '.png').replace('.gbapal.lz', '.pal')
            paths.setdefault(m.group(1), p)
    return paths


EXTRA_FIELDS = ('shinyPalette', 'frontPicFemale', 'paletteFemale', 'shinyPaletteFemale')
# species name -> {shinyPalette, frontPicFemale, paletteFemale, shinyPaletteFemale, genderRatio}
EXTRA = {}


def species_symbols():
    """species name -> (frontPic symbol, palette symbol). Rellena EXTRA con el resto."""
    res = {}
    if kind == 'pfr':
        fronts = dict(re.findall(r'SPECIES_SPRITE\((\w+),\s*(\w+)\)', read('src/data/pokemon_graphics/front_pic_table.h')))
        pals = dict(re.findall(r'SPECIES_PAL\((\w+),\s*(\w+)\)', read('src/data/pokemon_graphics/palette_table.h')))
        shiny = dict(re.findall(r'SPECIES_SHINY_PAL\((\w+),\s*(\w+)\)', read('src/data/pokemon_graphics/shiny_palette_table.h')))
        for name, sym in fronts.items():
            res['SPECIES_' + name] = (sym, pals.get(name))
            EXTRA['SPECIES_' + name] = {'shinyPalette': shiny.get(name)}
        return res
    for f in sorted((src / 'src/data/pokemon/species_info').glob('gen_*_families.h')):
        text = '\n'.join(active_lines(f.read_text(encoding='utf-8').replace('\\\n', ' ')))
        # Macros con parámetros (p. ej. ARCEUS_SPECIES_INFO(type, typeName, iconPal)).
        macros = {}
        for m in re.finditer(r'^\s*#define\s+(\w+)(?:\(([^)]*)\))?\s+(.*)$', text, re.M):
            macros[m.group(1)] = ([a.strip() for a in m.group(2).split(',')] if m.group(2) else [], m.group(3))
        def fields(body):
            front = re.search(r'\.frontPic\s*=\s*(gMonFrontPic_\w+(?:\s*##\s*\w+)*)', body)
            pal = re.search(r'\.palette\s*=\s*(gMonPalette_\w+(?:\s*##\s*\w+)*)', body)
            return (front.group(1) if front else None, pal.group(1) if pal else None)
        def extra_fields(body):
            out = {}
            for f in EXTRA_FIELDS:
                m = re.search(rf'\.{f}\s*=\s*(gMon\w+(?:\s*##\s*\w+)*)', body)
                out[f] = m.group(1) if m else None
            g = re.search(r'\.genderRatio\s*=\s*([^,\n]+)', body)
            out['genderRatio'] = g.group(1).strip() if g else None
            return out
        for m in re.finditer(r'^\s*\[(SPECIES_\w+)\]\s*=\s*(\w+)\s*(\(([^)]*)\))?\s*,?\s*$', text, re.M):
            name, macro, args = m.group(1), m.group(2), m.group(4)
            if name in res or macro not in macros: continue
            params, body = macros[macro]
            values = [a.strip() for a in args.split(',')] if args else []
            front, pal = fields(body)
            def subst(sym):
                if not sym: return None
                for k, v in zip(params, values): sym = re.sub(rf'\b{k}\b', v, sym)
                return re.sub(r'\s*##\s*', '', sym)
            if front:
                res[name] = (subst(front), subst(pal))
                EXTRA[name] = {k: subst(v) for k, v in extra_fields(body).items()}
        parts = re.split(r'\n\s*\[(SPECIES_\w+)\]\s*=\s*\n?\s*\{', text)
        for name, body in zip(parts[1::2], parts[2::2]):
            front, pal = fields(body)
            if front and name not in res:
                res[name] = (front, pal)
                EXTRA[name] = extra_fields(body)
    return res


def jasc(path):
    lines = path.read_text(encoding='utf-8').split()
    assert lines[0] == 'JASC-PAL', path
    n = int(lines[2])
    vals = [int(v) for v in lines[3:3 + 3 * n]]
    return [tuple(vals[i:i + 3]) for i in range(0, 3 * n, 3)]


def gba(c):
    # gbagfx guarda 5 bits por canal (valor >> 3); mGBA los muestra como (c5 << 3) | (c5 >> 2).
    c5 = c >> 3
    return (c5 << 3) | (c5 >> 2)


ids = species_ids()
syms = species_symbols()
paths = symbol_paths()
first, last = (1, 411) if kind == 'pfr' else (1, 493)
report = {'kind': kind, 'sprites': {}, 'skipped': {}, 'embeddedPaletteDiffers': []}
by_id = {}
for name, sid in ids.items():
    if first <= sid <= last and name in syms:
        by_id.setdefault(sid, name)

for sid in range(first, last + 1):
    name = by_id.get(sid)
    if kind == 'pfr' and 252 <= sid <= 276:
        continue  # huecos de Rojo Fuego (Unown antiguos): no son especies jugables
    if not name:
        report['skipped'][sid] = 'sin entrada'
        continue
    if name == 'SPECIES_UNOWN':
        report['skipped'][sid] = 'Unown: la letra depende de la personalidad, que no se guarda'
        continue
    front_sym, pal_sym = syms[name]
    fp, pp = paths.get(front_sym), paths.get(pal_sym)
    if kind == 'pfr' and name == 'SPECIES_CASTFORM':
        fp, pp = 'graphics/pokemon/castform/normal/front.png', 'graphics/pokemon/castform/normal/normal.pal'
    if not fp or not pp or not (src / fp).exists() or not (src / pp).exists():
        report['skipped'][sid] = f'sin archivo ({front_sym}, {pal_sym})'
        continue
    im = Image.open(src / fp)
    assert im.mode == 'P' and im.size[0] == 64 and im.size[1] in (64, 128), (fp, im.mode, im.size)
    # Rojo Fuego copia el segundo fotograma de Deoxys encima del primero (DuplicateDeoxysTiles).
    frame = 1 if (kind == 'pfr' and name == 'SPECIES_DEOXYS') else 0
    frame_img = im.crop((0, 64 * frame, 64, 64 * frame + 64))
    pal = [tuple(gba(c) for c in rgb) for rgb in jasc(src / pp)]
    embedded = im.getpalette()[:48]
    emb = [tuple(gba(c) for c in embedded[i:i + 3]) for i in range(0, 48, 3)]
    used = sorted(set(frame_img.getdata()) - {0})
    if any(emb[i] != pal[i] for i in used if i < len(emb)):
        report['embeddedPaletteDiffers'].append(sid)
    indexed = Image.new('P', (64, 64))
    indexed.putpalette([c for rgb in pal for c in rgb] + [0] * (768 - 3 * len(pal)))
    indexed.putdata(list(frame_img.getdata()))
    indexed.save(out / f'{sid}.png', optimize=False, transparency=0)
    report['sprites'][sid] = {'species': name, 'front': fp, 'palette': pp, 'frame': frame}

# --- Variantes (paso 10d)

def save_indexed(frame_img, pal, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    indexed = Image.new('P', (64, 64))
    indexed.putpalette([c for rgb in pal for c in rgb] + [0] * (768 - 3 * len(pal)))
    indexed.putdata(list(frame_img.getdata()))
    indexed.save(path, optimize=False, transparency=0)


def load_frame(fp, frame=0):
    im = Image.open(src / fp)
    assert im.mode == 'P' and im.size[0] == 64 and im.size[1] in (64, 128), (fp, im.mode, im.size)
    return im.crop((0, 64 * frame, 64, 64 * frame + 64))


def pal_of(sym):
    p = paths.get(sym) if sym else None
    if not p or not (src / p).exists():
        return None
    return [tuple(gba(c) for c in rgb) for rgb in jasc(src / p)]


def gender_ratio(expr):
    """Valor de genderRatio como lo compila C (PERCENT_FEMALE trunca)."""
    if expr is None: return None
    fixed = {'MON_MALE': 0, 'MON_FEMALE': 254, 'MON_GENDERLESS': 255}
    if expr in fixed: return fixed[expr]
    m = re.fullmatch(r'PERCENT_FEMALE\(([\d.]+)\)', expr)
    assert m, expr
    return min(254, int(float(m.group(1)) * 255 / 100))


variants = {'shiny': [], 'female': {}, 'unown': [], 'spinda': None, 'skipped': {}}
for sid, info in report['sprites'].items():
    name = info['species']
    frame = info['frame']
    fp = info['front']
    shiny_sym = EXTRA.get(name, {}).get('shinyPalette')
    if kind == 'pfr' and name == 'SPECIES_CASTFORM':
        shiny_pal = [tuple(gba(c) for c in rgb) for rgb in jasc(src / 'graphics/pokemon/castform/normal/shiny.pal')]
    else:
        shiny_pal = pal_of(shiny_sym)
    if not shiny_pal:
        variants['skipped'][f'shiny/{sid}'] = f'sin paleta shiny ({shiny_sym})'
    else:
        save_indexed(load_frame(fp, frame), shiny_pal, out / 'shiny' / f'{sid}.png')
        variants['shiny'].append(sid)
    ex = EXTRA.get(name, {})
    if ex.get('frontPicFemale'):
        ffp = paths.get(ex['frontPicFemale'])
        fpal = pal_of(ex.get('paletteFemale')) or pal_of(syms[name][1])
        fshiny = pal_of(ex.get('shinyPaletteFemale')) or shiny_pal
        ratio = gender_ratio(ex.get('genderRatio'))
        if not ffp or not (src / ffp).exists() or not fpal or not fshiny or ratio is None:
            variants['skipped'][f'female/{sid}'] = f'incompleto ({ex})'
        else:
            img = load_frame(ffp, 0)
            save_indexed(img, fpal, out / 'female' / f'{sid}.png')
            save_indexed(img, fshiny, out / 'female-shiny' / f'{sid}.png')
            variants['female'][sid] = {'genderRatio': ratio, 'front': ffp}

# Unown: la letra sale de la personalidad (GetUnownLetterByPersonality); paleta de UNOWN.
unown_names = ['SPECIES_UNOWN'] + [f'SPECIES_UNOWN_{c}' for c in 'BCDEFGHIJKLMNOPQRSTUVWXYZ'] + (
    ['SPECIES_UNOWN_EMARK', 'SPECIES_UNOWN_QMARK'] if kind == 'pfr' else ['SPECIES_UNOWN_EXCLAMATION', 'SPECIES_UNOWN_QUESTION'])
unown_pal = pal_of(syms['SPECIES_UNOWN'][1])
unown_shiny = pal_of(EXTRA['SPECIES_UNOWN']['shinyPalette'])
for letter, uname in enumerate(unown_names):
    ufp = paths.get(syms[uname][0]) if uname in syms else None
    if not ufp or not (src / ufp).exists():
        variants['skipped'][f'unown/{letter}'] = f'sin sprite ({uname})'
        continue
    img = load_frame(ufp, 0)
    save_indexed(img, unown_pal, out / 'unown' / f'{letter}.png')
    save_indexed(img, unown_shiny, out / 'unown-shiny' / f'{letter}.png')
    variants['unown'].append(letter)

# Spinda: índices del primer fotograma, paletas y manchas. Las manchas se dibujan al mostrar,
# como DrawSpindaSpots (Rojo Fuego) / DrawPokemonSpots (expansión): cada byte de la personalidad
# (del bajo al alto) mueve una mancha; donde la mancha cae sobre los índices 1–3 se suma 4.
spinda_id = next(int(k) for k, v in report['sprites'].items() if v['species'] == 'SPECIES_SPINDA')
sp = report['sprites'][str(spinda_id)] if str(spinda_id) in report['sprites'] else report['sprites'][spinda_id]
img = load_frame(sp['front'], 0)
if kind == 'pfr':
    import struct
    bases = [(16, 7), (40, 8), (22, 25), (34, 26)]   # sSpindaSpotGraphics, byte 0 → mancha 0
    spot_rows = [list(struct.unpack('<16H', (src / f'graphics/spinda_spots/spot_{i}.bin').read_bytes())) for i in range(4)]
else:
    # sSpindaSpots está al revés (byte 3 → primera entrada): byte k → spot_k en estas bases.
    bases = [(16, 7), (40, 8), (22, 27), (34, 26)]
    spot_rows = []
    for i in range(4):
        sim = Image.open(src / f'graphics/pokemon/spinda/spots/spot_{i}.png')
        assert sim.size == (16, 16), sim.size
        px = sim.load()
        # gbagfx invierte los bits de cada byte en 1bpp: bit j = columna j del PNG.
        spot_rows.append([sum((1 << c) for c in range(16) if px[c, r]) for r in range(16)])
variants['spinda'] = {
    'id': spinda_id,
    'pixels': ''.join('%x' % v for v in img.getdata()),
    'normal': [list(c) for c in pal_of(syms['SPECIES_SPINDA'][1])],
    'shiny': [list(c) for c in pal_of(EXTRA['SPECIES_SPINDA']['shinyPalette'])],
    'spots': [{'x': x, 'y': y, 'rows': rows} for (x, y), rows in zip(bases, spot_rows)],
    'firstColor': 1, 'lastColor': 3, 'colorAdjust': 4,
}
assert all(v < 16 for v in img.getdata())

(out / 'variants.js').write_text(
    '// Generado por scripts/extract-front-sprites.py: no editar a mano.\n'
    'export default ' + json.dumps({
        'genderRatio': {sid: v['genderRatio'] for sid, v in variants['female'].items()},
        'unownLetters': len(variants['unown']),
        'spinda': variants['spinda'],
    }, separators=(',', ':')) + ';\n', encoding='utf-8')
report['variants'] = {k: (v if k != 'spinda' else {'id': spinda_id}) for k, v in variants.items()}
print('shiny', len(variants['shiny']), 'female', len(variants['female']), 'unown', len(variants['unown']), 'skipped', variants['skipped'])

Path(report_path).write_text(json.dumps(report, indent=1, ensure_ascii=False), encoding='utf-8')
print(kind, 'sprites', len(report['sprites']), 'skipped', report['skipped'], 'embedded palette differs', report['embeddedPaletteDiffers'])
