"""Package the extension without third-party build dependencies."""
import hashlib
import json
from pathlib import Path
import zipfile

root = Path(__file__).resolve().parent
source = root / 'extension'
manifest = json.loads((source / 'manifest.json').read_text(encoding='utf-8'))
files = sorted(path for path in source.rglob('*') if path.is_file())
destination = root / 'dist'
destination.mkdir(exist_ok=True)
archive = destination / f'hanbridge-firefox-{manifest["version"]}.zip'
with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED) as package:
    for path in files:
        package.write(path, path.relative_to(source).as_posix())
with zipfile.ZipFile(archive) as package:
    assert package.testzip() is None
    assert 'manifest.json' in package.namelist()
    for path in files:
        assert package.read(path.relative_to(source).as_posix()) == path.read_bytes()
digest = hashlib.sha256(archive.read_bytes()).hexdigest()
(destination / f'{archive.name}.sha256').write_text(f'{digest}  {archive.name}\n', encoding='ascii')
print(f'Package: {archive}\nFiles: {len(files)}\nBytes: {archive.stat().st_size}\nSHA256: {digest}')
