"""Extrae el sprite frontal de cada especie con su paleta normal, como lo dibuja el juego.

uso: python -I extract-fronts.py <pfr|exp> <árbol fuente> <carpeta salida> <informe.json>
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
        m = re.search(r'\b(gMon(?:FrontPic|Palette)_\w+)\[\]\s*=\s*INC\w+\("([^"]+)"', line)
        if m:
            p = m.group(2).replace('.4bpp.lz', '.png').replace('.gbapal.lz', '.pal')
            paths.setdefault(m.group(1), p)
    return paths


def species_symbols():
    """species name -> (frontPic symbol, palette symbol)."""
    res = {}
    if kind == 'pfr':
        fronts = dict(re.findall(r'SPECIES_SPRITE\((\w+),\s*(\w+)\)', read('src/data/pokemon_graphics/front_pic_table.h')))
        pals = dict(re.findall(r'SPECIES_PAL\((\w+),\s*(\w+)\)', read('src/data/pokemon_graphics/palette_table.h')))
        for name, sym in fronts.items():
            res['SPECIES_' + name] = (sym, pals.get(name))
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
            if front: res[name] = (subst(front), subst(pal))
        parts = re.split(r'\n\s*\[(SPECIES_\w+)\]\s*=\s*\n?\s*\{', text)
        for name, body in zip(parts[1::2], parts[2::2]):
            front, pal = fields(body)
            if front and name not in res:
                res[name] = (front, pal)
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

Path(report_path).write_text(json.dumps(report, indent=1, ensure_ascii=False), encoding='utf-8')
print(kind, 'sprites', len(report['sprites']), 'skipped', report['skipped'], 'embedded palette differs', report['embeddedPaletteDiffers'])
