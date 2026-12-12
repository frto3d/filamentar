#!/usr/bin/env python3
"""
Zostaví knižnicu filamentov src/shared/library-data.js.

Zdroje (stiahnuť pred spustením):
  1. Oficiálne farby Bambu Lab z Bambu Studia:
     https://raw.githubusercontent.com/bambulab/BambuStudio/master/resources/profiles/BBL/filament/filaments_color_codes.json
  2. SpoolmanDB (licencia MIT, (c) 2024 Donkie): git clone https://github.com/Donkie/SpoolmanDB

Použitie:
  python3 scripts/build-library.py <filaments_color_codes.json> <priečinok SpoolmanDB>
"""
import json
import os
import re
import sys

BASES = ['PLA', 'PLA-CF', 'PETG', 'PETG-CF', 'ABS', 'ASA', 'TPU', 'PC', 'PA', 'PA-CF', 'PET-CF', 'PVA', 'Support', 'Iný']

# Výrobcovia zo SpoolmanDB, ktorí sa dajú bežne kúpiť v Európe, a ich zobrazované mená.
CURATED = {
    'Prusament': 'Prusament', 'Polymaker': 'Polymaker', 'eSun': 'eSun', 'Sunlu': 'Sunlu', 'ELEGOO': 'Elegoo',
    'JAYO': 'Jayo', 'Devil Design': 'Devil Design', 'Fiberlogy': 'Fiberlogy', 'Spectrum': 'Spectrum',
    'Fillamentum': 'Fillamentum', 'Rosa3D': 'Rosa3D', 'Extrudr': 'Extrudr', 'add:north': 'add:north',
    'Overture': 'Overture', 'Creality': 'Creality', 'ANYCUBIC': 'Anycubic', 'Kingroon': 'Kingroon',
    'Das Filament': 'Das Filament', '3DJAKE': '3DJAKE', 'Formfutura': 'Formfutura', 'GEEETECH': 'Geeetech',
    'QIDI Tech': 'QIDI Tech', 'Snapmaker': 'Snapmaker', 'AzureFilm': 'AzureFilm', 'Protopasta': 'Protopasta',
    'Eryone': 'Eryone', 'FlashForge': 'Flashforge', 'Verbatim': 'Verbatim', 'gembird': 'Gembird',
    'Filament Unger': 'Filament Unger', 'Professional LAB': 'Professional LAB', 'Ambrosia': 'Ambrosia',
}
# Výrobcovia bez verejných údajov o farbách – v zozname sú, farbu si zadáš sám.
EXTRA_BRANDS = ['Filament PM']

PLA_ORDER = ['Basic', 'Matte', 'Lite', 'Silk+', 'Silk', 'Tough+', 'Tough', 'Translucent', 'Metal', 'Marble',
             'Sparkle', 'Galaxy', 'Glow', 'Wood', 'Aero', 'Dynamic', 'Pure', 'Palette']


def material_base(material):
    """Rovnaké pravidlá ako materialBase() v src/shared/models.js."""
    m = str(material or '').upper().replace(' ', '')
    if not m:
        return 'PLA'
    for k in BASES:
        if k.upper() == m:
            return k
    if 'PLA' in m and 'CF' in m: return 'PLA-CF'
    if 'PETG' in m and 'CF' in m: return 'PETG-CF'
    if (m.startswith('PA') or 'NYLON' in m) and ('CF' in m or 'GF' in m): return 'PA-CF'
    if 'PET' in m and 'CF' in m: return 'PET-CF'
    if 'PETG' in m or 'PCTG' in m: return 'PETG'
    if 'PLA' in m: return 'PLA'
    if 'ASA' in m: return 'ASA'
    if 'ABS' in m: return 'ABS'
    if 'TPU' in m or 'TPE' in m: return 'TPU'
    if 'PVA' in m or 'BVOH' in m: return 'PVA'
    if 'SUP' in m: return 'Support'
    if m.startswith('PC'): return 'PC'
    if m.startswith('PA') or 'NYLON' in m: return 'PA'
    return 'Iný'


def variant_of(full, base):
    full = full.strip()
    if full.upper() == base.upper():
        return ''
    if full.upper().startswith(base.upper() + ' '):
        return full[len(base) + 1:].strip()
    return full


def hex6(h):
    h = h.strip().lstrip('#').upper()
    return h[:6]


def line_rank(line):
    base_i = BASES.index(line['m']) if line['m'] in BASES else 99
    v = line['v']
    if line['m'] == 'PLA' and v in PLA_ORDER:
        return (base_i, 0, PLA_ORDER.index(v), v)
    return (base_i, 1, 0, v.lower())


# ---------- Bambu Lab ----------
BBL_MATERIAL = {'PPA-CF': 'PA-CF', 'PPS-CF': 'Iný', 'PAHT-CF': 'PA-CF', 'PA6-CF': 'PA-CF', 'PA6-GF': 'PA-CF',
                'ABS-GF': 'ABS', 'ASA-CF': 'ASA', 'PC FR': 'PC'}


def bambu(path):
    data = json.load(open(path, encoding='utf-8'))['data']
    lines = {}
    for x in data:
        ftype = x['fila_type'].strip()
        dia = 1.75
        m = re.search(r'\((\d\.\d+)\s*mm\)', ftype)
        if m:
            dia = float(m.group(1))
            ftype = ftype[:m.start()].strip()
        base = BBL_MATERIAL.get(ftype) or material_base(ftype)
        line = lines.setdefault(x['fila_id'], {'m': base, 'v': variant_of(ftype, base), 'id': x['fila_id'], 'name': x['fila_type'].strip(), 'dia': dia, 'w': 1000, 't': 250, 'c': []})
        name = (x['fila_color_name'].get('en') or '').strip()
        hexes = [hex6(h) for h in x['fila_color']]
        if not name or not hexes:
            continue
        alpha = [h.strip().lstrip('#')[6:8].upper() for h in x['fila_color']]
        col = [name, hexes[0] if len(hexes) == 1 else hexes, x['fila_color_code']]
        if any(a and a != 'FF' for a in alpha):
            col.append('t')  # priesvitná
        line['c'].append(col)
    out = []
    for line in lines.values():
        line['c'].sort(key=lambda c: c[2])
        out.append(line)
    out.sort(key=line_rank)
    return {'n': 'Bambu Lab', 'o': 1, 'lines': out}


# ---------- SpoolmanDB ----------
def clean_variant(template):
    v = template.replace('{color_name}', ' ')
    v = re.sub(r'\(NFC\)', ' ', v)
    v = v.replace('™', '').replace('®', '')
    v = re.sub(r'(\s*-\s*){2,}', ' - ', v)
    v = re.sub(r'^[\s-]+|[\s-]+$', '', v)
    return re.sub(r'\s+', ' ', v).strip()


def spoolman(folder):
    brands = []
    for fn in sorted(os.listdir(os.path.join(folder, 'filaments'))):
        d = json.load(open(os.path.join(folder, 'filaments', fn), encoding='utf-8'))
        if d['manufacturer'] not in CURATED:
            continue
        lines = {}
        for fl in d['filaments']:
            sm = fl['material'].strip()
            base = material_base(sm)
            name = clean_variant(fl['name'])
            if sm.upper() == base.upper():
                v = name
            else:
                rest = sm[len(base):].lstrip('- ') if sm.upper().startswith(base.upper()) else ''
                v = ((rest + ' ' + name) if re.fullmatch(r'\d+[AD]', rest) else (sm + ' ' + name)).strip()
            dia = 1.75 if 1.75 in fl.get('diameters', [1.75]) else fl['diameters'][0]
            w = fl['weights'][0] if fl.get('weights') else {}
            key = (base, v.lower(), dia)
            line = lines.setdefault(key, {'m': base, 'v': v, 'dia': dia, 'd': fl.get('density'), 'w': w.get('weight') or 1000, 't': w.get('spool_weight'), 'c': []})
            seen = {c[0].lower() for c in line['c']}
            for c in fl['colors']:
                cname = c['name'].strip()
                if not cname or cname.lower() in seen:
                    continue
                hx = c.get('hex') or (c.get('hexes') or [None])
                if isinstance(hx, list):
                    hx = [hex6(h) for h in hx if h]
                    if not hx:
                        continue
                    hx = hx[0] if len(hx) == 1 else hx
                else:
                    hx = hex6(hx)
                col = [cname, hx, '']
                if c.get('translucent') or fl.get('translucent'):
                    col.append('t')
                line['c'].append(col)
                seen.add(cname.lower())
        out = [l for l in lines.values() if l['c']]
        for l in out:
            if l['t'] is None:
                del l['t']
            if l['dia'] == 1.75:
                del l['dia']
        out.sort(key=line_rank)
        brands.append({'n': CURATED[d['manufacturer']], 'lines': out})
    return brands


def main():
    if len(sys.argv) != 3:
        print(__doc__)
        sys.exit(1)
    brands = [bambu(sys.argv[1])] + sorted(spoolman(sys.argv[2]), key=lambda b: b['n'].lower())
    brands += [{'n': b, 'lines': []} for b in EXTRA_BRANDS]
    brands[1:] = sorted(brands[1:], key=lambda b: b['n'].lower())
    data = {'v': 1, 'brands': brands}
    js = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    header = """/*
 * Knižnica filamentov – vygenerované skriptom scripts/build-library.py, needitovať ručne.
 *
 * Bambu Lab: oficiálne názvy farieb, hex a kódy farieb z údajov Bambu Studia
 *   (resources/profiles/BBL/filament/filaments_color_codes.json).
 * Ostatní výrobcovia: SpoolmanDB, https://github.com/Donkie/SpoolmanDB
 *   MIT License, Copyright (c) 2024 Donkie. Permission is hereby granted, free of charge, to any person
 *   obtaining a copy of this software and associated documentation files (the "Software"), to deal in the
 *   Software without restriction, including without limitation the rights to use, copy, modify, merge,
 *   publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
 *   Software is furnished to do so, subject to the following conditions: The above copyright notice and this
 *   permission notice shall be included in all copies or substantial portions of the Software.
 *   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED.
 *
 * Formát: brands[] = { n: meno, o: 1 = oficiálne údaje výrobcu, lines[] }
 *   line = { m: materiál (kľúč z MATERIALS), v: variant, id?: kód radu Bambu (tray_info_idx), name?: oficiálny názov radu,
 *            dia?: priemer (inak 1.75), d?: hustota, w?: filament na cievke g, t?: prázdna cievka g,
 *            c: [[názov, hex | [hex, hex…], kód farby, 't' = priesvitná]] }
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.FM = root.FM || {}; root.FM.libraryData = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  return """
    out = os.path.join(os.path.dirname(__file__), '..', 'src', 'shared', 'library-data.js')
    with open(out, 'w', encoding='utf-8') as f:
        f.write(header + js + ';\n});\n')
    n_lines = sum(len(b['lines']) for b in brands)
    n_cols = sum(len(l['c']) for b in brands for l in b['lines'])
    print(f'{len(brands)} výrobcov, {n_lines} radov, {n_cols} farieb, {os.path.getsize(out) // 1024} kB')


if __name__ == '__main__':
    main()
