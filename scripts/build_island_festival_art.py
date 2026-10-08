"""Compile approved mock tableau drawings into allowlisted React SVG primitives.
Usage: python3 scripts/build_island_festival_art.py /path/to/approved/mockup
No HTML, script, complete authoring entries or reference programs enter the client.
"""
import json, subprocess, sys
from pathlib import Path
import xml.etree.ElementTree as ET
root = Path(__file__).resolve().parents[1]
mock = Path(sys.argv[1])
app = (mock/'app.js').read_text()
fn = app[app.index('function tableau(f){'):app.index('// Read-only test hook:')]
js = (mock/'data.js').read_text() + '\n' + "const esc=s=>String(s??'').replace(/[&<>\"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',\"'\":'&#39;'}[c])); let current,frameIndex;\n" + fn + "\nconsole.log(JSON.stringify(Object.fromEntries(window.MOCK.entries.map(q=>{current=q;return [q.id,q.scenes.map((f,i)=>{frameIndex=i;return tableau(f)})]}))))"
raw = json.loads(subprocess.run(['node'], input='global.window={};\n'+js, text=True, capture_output=True, check=True).stdout)
tags={'g','rect','path','circle','polyline','text'}
attrs={'class','transform','x','y','width','height','fill','stroke','stroke-width','rx','cx','cy','r','d','points','font-family','font-size','text-anchor','style'}
def project(el):
    assert el.tag in tags, el.tag
    assert not set(el.attrib)-attrs, el.attrib
    return {'tag':el.tag,'attrs':el.attrib,'text':el.text or '', 'children':[project(child) for child in el]}
out={id:[[project(child) for child in ET.fromstring(svg)] if svg else [] for svg in scenes] for id,scenes in raw.items()}
assert len(out)==28
path=root/'content/teaching/island-festival-art.json'
path.write_text(json.dumps(out,ensure_ascii=False,separators=(',',':'))+'\n')
print(f'Compiled {len(out)} scene sets into typed public SVG primitives')
