"""Génère sw.js à partir de sw.template.js : liste des fichiers du site et version (empreinte du contenu).
À relancer après toute modification du site :  python tools/build_sw.py"""
import hashlib, json, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP_DIRS = {'tools', 'captures', '.git'}
SKIP_FILES = {'sw.js', 'sw.template.js', 'README.md', '.nojekyll', 'CREDITS.md'}
files = []
for d, dirs, fs in os.walk(ROOT):
    dirs[:] = sorted(x for x in dirs if x not in SKIP_DIRS)
    for f in sorted(fs):
        if f in SKIP_FILES: continue
        rel = os.path.relpath(os.path.join(d, f), ROOT).replace(os.sep, '/')
        # maillages sources JSON : le site ne charge que les .bin
        if rel.startswith('assets/mesh/') and rel.endswith('.json'): continue
        files.append(rel)
h = hashlib.sha256()
for f in files:
    h.update(f.encode()); h.update(open(os.path.join(ROOT, f), 'rb').read())
ver = h.hexdigest()[:10]
tpl = open(os.path.join(ROOT, 'sw.template.js'), encoding='utf-8').read()
out = tpl.replace('__VERSION__', ver).replace('__FILES__', json.dumps(['./'] + files, indent=1))
open(os.path.join(ROOT, 'sw.js'), 'w', encoding='utf-8', newline='\n').write(out)
print('sw.js :', len(files) + 1, 'fichiers, version', ver)
