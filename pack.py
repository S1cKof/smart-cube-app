"""Builds the archive to share: python pack.py. The data folder (solves, logs, cube address) is left out."""
import zipfile
from pathlib import Path
root = Path(__file__).parent; exe = next(root.glob('dist/*/*.exe')); src = exe.parent; out = root / 'dist/SmartCube.zip'
README = """Smart Cube: timer and statistics for Bluetooth smart cubes, Windows 10 and 11

How to start
1. Extract the whole archive to a normal folder, for example on the desktop.
   Not to Program Files: the app keeps solves next to itself, in the data folder.
2. Run SmartCube.exe. If Windows shows a blue "Windows protected your PC" window,
   press "More info", then "Run anyway". It appears because the app has no paid
   digital signature.
3. Turn Bluetooth on. Close the cube app on your phone: the cube keeps only one
   connection.
4. Press "Connect", turn any face and choose your cube in the list.

If the cube on the screen differs from the one in your hands: solve it and press
"Cube is solved". If it is rotated differently: hold the real one with white on
top and green in front and press "Align".

The language is in Settings, the button next to "Statistics".
The network is only used to check for updates on GitHub. Solves are not sent anywhere.
To remove the app, delete its folder.

Sounds: Kenney Interface Sounds (www.kenney.nl), CC0.
Library licenses: resources/app/vendor, LICENSE, LICENSES.chromium.html
"""
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    z.writestr('SmartCube/README.txt', README.replace('\n', '\r\n'))
    for f in sorted(src.rglob('*')):
        rel = f.relative_to(src)
        if not f.is_file() or rel.parts[0] == 'data' or rel.name == 'default_app.asar': continue
        if rel.parts[0] == 'locales' and rel.stem not in ('ru', 'en-US'): continue
        z.write(f, Path('SmartCube') / ('SmartCube.exe' if f == exe else rel))
with zipfile.ZipFile(out) as z:
    names = z.namelist(); assert z.testzip() is None and not any('/data/' in n for n in names)
print(out, round(out.stat().st_size / 1e6), 'MB, files:', len(names))
