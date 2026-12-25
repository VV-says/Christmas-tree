"""Export the built music edition as one portable offline HTML document."""
import base64
import json
import re
import sys
from pathlib import Path

dist, output = map(Path, sys.argv[1:3])
html = (dist / "index.html").read_text(encoding="utf-8")
script = re.compile(r'<script type="module" crossorigin src="\./([^"]+)"></script>')
style = re.compile(r'<link rel="stylesheet" crossorigin href="\./([^"]+)">')

def data_url(path, mime):
    return json.dumps("data:" + mime + ";base64," + base64.b64encode((dist / path).read_bytes()).decode("ascii"))

js = (dist / script.search(html)[1]).read_text(encoding="utf-8")
for path, mime in (("audio/slow-speed.mp3", "audio/mpeg"), ("audio/slow-speed.lrc", "text/plain;charset=utf-8")):
    pattern = r'[\w$]+\("' + re.escape(path) + r'"\)'
    js, count = re.subn(pattern, lambda _: data_url(path, mime), js)
    assert count == 1, path

# The single-file edition neither preloads camera models nor exposes cloud sharing.
js, count = re.subn(r'\b[\w$]+\.schedulePreload\(\)', 'void 0', js)
assert count == 1
js = re.sub(r'</script', r'<\\/script', js, flags=re.I)
css = (dist / style.search(html)[1]).read_text(encoding="utf-8")
css += "\n#btn-cam,#btn-tree-share,#btn-tree-share-manage{display:none!important}\n"
html = re.sub(r'(?m)^\s*<link [^>]*https://cdn\.jsdelivr\.net[^>]*>\n', '\n', html)
html = html.replace('<link rel="stylesheet" href="./fonts/tree.css" />', '')
html = script.sub(lambda _: '<script type="module">\n' + js + '\n</script>', html)
html = style.sub(lambda _: '<style>\n' + css + '\n</style>', html)
output.write_text(html, encoding="utf-8")
print(f"{output.stat().st_size:,} bytes")
