#!/usr/bin/env python3
"""Regenerates the Windows and macOS app icons from the VS Claude mark (resources/linux/vs-claude-icon-1024.png).
Needs Pillow (pip install pillow). Writes resources/win32/code.ico, code_150x150.png, code_70x70.png and resources/darwin/code.icns.
Replace the 1024 px mark, run this script, commit the results."""
import io
import os
import struct
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
src = Image.open(os.path.join(ROOT, 'resources/linux/vs-claude-icon-1024.png')).convert('RGBA')

def sized(n):
    return src.resize((n, n), Image.LANCZOS)

# Windows: one .ico with PNG-compressed frames
sizes = [16, 24, 32, 48, 64, 128, 256]
sized(256).save(os.path.join(ROOT, 'resources/win32/code.ico'), format='ICO', sizes=[(s, s) for s in sizes])
for n in (150, 70):
    sized(n).save(os.path.join(ROOT, f'resources/win32/code_{n}x{n}.png'))

# macOS: .icns with PNG chunks (ic07 128, ic08 256, ic09 512, ic10 1024)
chunks = b''
for tag, n in ((b'ic07', 128), (b'ic08', 256), (b'ic09', 512), (b'ic10', 1024)):
    buf = io.BytesIO()
    sized(n).save(buf, format='PNG')
    data = buf.getvalue()
    chunks += tag + struct.pack('>I', len(data) + 8) + data
with open(os.path.join(ROOT, 'resources/darwin/code.icns'), 'wb') as f:
    f.write(b'icns' + struct.pack('>I', len(chunks) + 8) + chunks)
print('wrote resources/win32/code.ico, code_150x150.png, code_70x70.png, resources/darwin/code.icns')
