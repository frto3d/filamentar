#!/usr/bin/env python3
"""Zloží rozhranie do jedného HTML súboru so simulovanými dátami (náhľad v prehliadači).
Použitie: python3 scripts/build-preview.py [výstup.html]"""
import base64, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
R = os.path.join(ROOT, 'src', 'renderer')
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'dist', 'Filamentar-nahlad.html')

html = open(os.path.join(R, 'index.html'), encoding='utf-8').read()

fonts = open(os.path.join(R, 'fonts', 'fonts.css'), encoding='utf-8').read()
def inline_font(m):
    data = open(os.path.join(R, 'fonts', m.group(1)), 'rb').read()
    return "url(data:font/woff2;base64," + base64.b64encode(data).decode() + ")"
fonts = re.sub(r"url\(\.\./fonts/([^)]+)\)", inline_font, fonts)
css = open(os.path.join(R, 'css', 'app.css'), encoding='utf-8').read()

html = re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>\s*', '', html)
html = html.replace('<link rel="stylesheet" href="fonts/fonts.css">', '<style>' + fonts + '</style>')
html = html.replace('<link rel="stylesheet" href="css/app.css">', '<style>' + css + '</style>')
html = html.replace('<title>Filamentár</title>', '<title>Filamentár – náhľad</title>')

def inline_script(m):
    path = os.path.normpath(os.path.join(R, m.group(1)))
    code = open(path, encoding='utf-8').read().replace('</script', '<\\/script')
    return '<script>\n' + code + '\n</script>'
html = re.sub(r'<script src="([^"]+)"></script>', inline_script, html)

os.makedirs(os.path.dirname(out), exist_ok=True)
open(out, 'w', encoding='utf-8').write(html)
print(out, round(len(html) / 1024), 'kB')
