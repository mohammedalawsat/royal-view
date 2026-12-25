"""يحول web-src/i18n.tsv إلى public/i18n-dict.js"""
import os, json
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..') + '/'
d = {}
for line in open(R + 'web-src/i18n.tsv', encoding='utf-8'):
    line = line.rstrip('\n')
    if not line or line.startswith('#'): continue
    p = line.split('\t')
    assert len(p) == 3, line
    d[' '.join(p[0].split())] = [p[1], p[2]]
js = '// يتولد من web-src/i18n.tsv عبر build_i18n.py\nwindow.RV_I18N = ' + json.dumps(d, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c') + ';\n'
open(R + 'public/i18n-dict.js', 'w', encoding='utf-8').write(js)
print(len(d), 'entries')
