#!/usr/bin/env python3
"""Builds product-icons/glass-icons.woff and the theme JSON from a subset of the official
lucide-static font (ISC). Usage: build-product-icons.py <lucide-static/package dir>
Needs fontTools (pip, already common). No network access."""
import json, sys, os
from fontTools.ttLib import TTFont
from fontTools import subset

pkg = sys.argv[1]
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(here)
cmap = json.load(open(os.path.join(pkg, 'font/codepoints.json')))
mapping = json.load(open(os.path.join(here, 'product-map.json')))
used = sorted(set(mapping.values()))
# Own codepoints in the Private Use Area, stable by sorted lucide name.
own = {name: 0xE001 + i for i, name in enumerate(used)}
opts = subset.Options(); opts.layout_features = []; opts.drop_tables += ['GSUB', 'GPOS', 'GDEF']; opts.name_IDs = [1, 2]; opts.notdef_outline = True
opts.glyph_names = False; opts.hinting = False; opts.flavor = None
font = TTFont(os.path.join(pkg, 'font/lucide.ttf'), lazy=True)
for t in ('GSUB', 'GPOS', 'GDEF', 'kern', 'DSIG'):
    if t in font: del font[t]  # lucide's ligature tables do not parse and icons do not need them
ss = subset.Subsetter(opts); ss.populate(unicodes=[cmap[n] for n in used]); ss.subset(font)
# remap cmap to own codepoints
src2name = {cmap[n]: n for n in used}
for t in font['cmap'].tables:
    if t.isUnicode():
        t.cmap = {own[src2name[c]]: g for c, g in t.cmap.items() if c in src2name}
font.flavor = 'woff'
out = os.path.join(root, 'product-icons')
font.save(os.path.join(out, 'glass-icons.woff'))
defs = {}
for cid, lname in mapping.items():
    defs[cid] = {'fontCharacter': '\\%X' % own[lname], 'fontId': 'glass-icons'}
theme = {'fonts': [{'id': 'glass-icons', 'src': [{'path': './glass-icons.woff', 'format': 'woff'}], 'weight': 'normal', 'style': 'normal'}], 'iconDefinitions': defs}
json.dump(theme, open(os.path.join(out, 'glass-icons-theme.json'), 'w'), indent=1)
json.dump({n: own[n] for n in used}, open(os.path.join(here, 'codepoints.generated.json'), 'w'), indent=1)
# copy only used source SVGs
import shutil
for n in used:
    shutil.copy(os.path.join(pkg, 'icons', n + '.svg'), os.path.join(root, 'icons-src/lucide', n + '.svg'))
print(len(used), 'glyphs,', len(defs), 'ids,', os.path.getsize(os.path.join(out, 'glass-icons.woff')), 'bytes')
