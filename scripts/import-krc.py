"""Convert a local Kugou KRC file into the site's editable LRC asset."""
import re
import sys
import zlib
from pathlib import Path

key = bytes.fromhex("40 47 61 77 5e 32 74 47 51 36 31 2d ce d2 6e 69")
source = Path(sys.argv[1]).read_bytes()
if source[:4] != b"krc1":
    raise SystemExit("Not a supported KRC file")
plain = zlib.decompress(bytes(b ^ key[i % len(key)] for i, b in enumerate(source[4:]))).decode("utf-8-sig")
lines = []
for line in plain.splitlines():
    match = re.match(r"^\[(\d+),(\d+)\](.*)$", line)
    if not match:
        continue
    ms = int(match[1])
    lyric = re.sub(r"<\d+,\d+,\d+>", "", match[3]).strip()
    if lyric:
        lines.append(f"[{ms//60000:02d}:{ms//1000%60:02d}.{ms%1000:03d}]{lyric}")
if not lines:
    raise SystemExit("No timed lyrics found")
Path(sys.argv[2]).write_text("\n".join(lines) + "\n", encoding="utf-8")
print(f"Converted {len(lines)} timed lines.")
