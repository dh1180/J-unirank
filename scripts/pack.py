"""Pack reviewed university logo files named <Japanese university name>.webp."""

import base64
import json
import sys
from pathlib import Path

folder = Path(sys.argv[1])
root = Path(__file__).resolve().parents[1] / "data"
dest = root / "thumbs"
dest.mkdir(parents=True, exist_ok=True)
groups = {i: {} for i in "0123456789abcdef"}
logos = json.loads((root / "logos.json").read_bytes())
for row in json.loads((root / "schools.json").read_bytes()):
    image = folder / (row["ja"] + ".webp")
    if row["ja"] in logos:
        data = image.read_bytes()
        if data[:4] != b"RIFF" or data[8:12] != b"WEBP" or len(data) > 65536:
            raise ValueError(image)
        groups[row["id"][0]][row["id"]] = base64.b64encode(data).decode()
for group, items in groups.items():
    (dest / (group + ".json")).write_text(
        json.dumps(items, indent=1, sort_keys=True) + "\n"
    )
print(sum(map(len, groups.values())), "university logos")
