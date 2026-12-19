"""Optionally mirror Wikimedia campus thumbnails for a local or offline run.

Run from the repo root: python scripts/cache_photos.py
Defaults: data/photos.json -> static/photos/ + local-photos.json.
Use the output catalog instead of the original only after reviewing errors.
No external package needed. No credentials or scraping of login pages.
"""

import argparse
import hashlib
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

AGENT = "J-unirank/1.0 (https://github.com/dh1180/J-unirank) educational photo cache"
MAX_BYTES = 4000000


def mirror(url, directory):
    parsed = urllib.parse.urlsplit(url)
    if (
        parsed.scheme != "https"
        or parsed.netloc != "upload.wikimedia.org"
        or not parsed.path.startswith("/wikipedia/commons/")
    ):
        raise ValueError("Expected a Wikimedia Commons thumbnail")
    suffix = Path(parsed.path).suffix.lower()
    if suffix not in (".jpg", ".jpeg", ".png", ".webp"):
        raise ValueError("Unsupported image")
    path = directory / (hashlib.sha256(url.encode()).hexdigest()[:24] + suffix)
    if path.is_file() and path.stat().st_size:
        return path
    for attempt in range(3):
        time.sleep(0.5)
        try:
            request = urllib.request.Request(url, headers={"User-Agent": AGENT})
            with urllib.request.urlopen(request, timeout=20) as response:
                if response.headers.get_content_type() not in (
                    "image/jpeg",
                    "image/png",
                    "image/webp",
                ):
                    raise ValueError("Unexpected file type")
                data = response.read(MAX_BYTES + 1)
                if not 0 < len(data) <= MAX_BYTES:
                    raise ValueError("Unexpected image size")
            path.write_bytes(data)
            return path
        except urllib.error.HTTPError as error:
            if error.code not in (429, 502, 503, 504) or attempt == 2:
                raise
            delay = error.headers.get("Retry-After", "")
            time.sleep(int(delay) if delay.isdigit() else 15 * (attempt + 1))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "catalog", type=Path, nargs="?", default=Path("data/photos.json")
    )
    parser.add_argument(
        "directory", type=Path, nargs="?", default=Path("static/photos")
    )
    parser.add_argument(
        "output", type=Path, nargs="?", default=Path("local-photos.json")
    )
    parser.add_argument("--url-prefix", default="/photos/")
    parser.add_argument("--limit", type=int, help="check a small subset")
    args = parser.parse_args()
    if args.catalog.resolve() == args.output.resolve():
        parser.error("Select a separate output to retain original source URLs")
    args.directory.mkdir(exist_ok=True, parents=True)
    catalog = json.loads(args.catalog.read_text(encoding="utf-8"))
    ok = errors = 0
    for name, photo in list(catalog.items())[: args.limit]:
        try:
            path = mirror(photo["url"], args.directory)
            photo["remoteUrl"] = photo["url"]
            photo["url"] = args.url_prefix.rstrip("/") + "/" + path.name
            ok += 1
        except (OSError, ValueError) as err:
            print(name, err, file=sys.stderr)
            errors += 1
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(catalog, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"Cached {ok} images; {errors} failures retained their original URLs.")
    return int(errors > 0)


if __name__ == "__main__":
    sys.exit(main())
