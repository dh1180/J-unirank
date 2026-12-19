"""Generate new Commons image candidates for human review, without updating the site.

Run python scripts/discover_photos.py from the project root for missing photos,
or add --refresh for a new comparison. Review candidate, university, attribution,
license and dates before merging approved entries into data/photos.json.
Dependencies: Python 3.10+, standard library only.
"""

import argparse
import json
import re
import time
import urllib.parse
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

AGENT = "J-unirank/1.0 (https://github.com/dh1180/J-unirank) university photo catalog"
SKIP = re.compile(
    r"logo|emblem|flag|badge|校章|学章|ロゴ|マーク|大学旗|シンボル", re.IGNORECASE
)


class TextOnly(HTMLParser):
    def __init__(self):
        super().__init__()
        self.pieces = []

    def handle_data(self, data):
        self.pieces.append(data)


def text(field):
    parser = TextOnly()
    parser.feed(field.get("value", ""))
    return " ".join(" ".join(parser.pieces).split())


def query(host, titles, **params):
    args = dict(
        action="query",
        format="json",
        formatversion="2",
        redirects=1,
        titles="|".join(titles),
        **params,
    )
    url = "https://" + host + "/w/api.php?" + urllib.parse.urlencode(args)
    request = urllib.request.Request(url, headers={"User-Agent": AGENT})
    time.sleep(0.5)
    with urllib.request.urlopen(request, timeout=30) as response:
        result = json.load(response)["query"]
    aliases = {
        r["from"]: r["to"]
        for a in ("normalized", "redirects")
        for r in result.get(a, [])
    }
    pages = {r["title"]: r for r in result.get("pages", [])}
    return {t: pages.get(aliases.get(t, t), {}) for t in titles}


def candidate(info):
    fields = {k: text(v) for k, v in info.get("extmetadata", {}).items()}
    author = fields.get("Attribution") or fields.get("Artist")
    license_name = fields.get("LicenseShortName", "")
    if author and author.lower() in {"own work", "myself", "unknown"}:
        return None
    if not author or not re.fullmatch(
        r"CC BY(?:-SA)? [234]\.\d|CC0|Public domain", license_name
    ):
        return None
    if SKIP.search(fields.get("ImageDescription", "")):
        return None
    license_url = fields.get("LicenseUrl", "").replace("http://", "https://")
    if license_name == "Public domain":
        license_url = "https://creativecommons.org/publicdomain/mark/1.0/"
    if not license_url.startswith("https://creativecommons.org/"):
        return None
    url = (
        info.get("thumburl", "")
        .split("?")[0]
        .replace("thumb.wikimedia.org", "upload.wikimedia.org")
    )
    if not url.startswith("https://upload.wikimedia.org/wikipedia/commons/"):
        return None
    source = info.get("descriptionurl", "")
    if not source.startswith("https://commons.wikimedia.org/wiki/File:"):
        return None
    return {
        "url": url,
        "author": author,
        "license": license_name,
        "licenseUrl": license_url,
        "source": source,
    }


def get_candidates(names):
    for i in range(0, len(names), 12):
        pages = query(
            "ja.wikipedia.org",
            names[i : i + 12],
            prop="pageimages",
            piprop="name",
            pilimit=12,
            pilicense="free",
        )
        files = {
            n: f"File:{row['pageimage'].replace('_', ' ')}"
            for n, row in pages.items()
            if re.search(
                r"\.(?:jpe?g|webp|png)$", row.get("pageimage", ""), re.IGNORECASE
            )
            and not SKIP.search(row["pageimage"])
        }
        if not files:
            continue
        desc = query(
            "commons.wikimedia.org",
            list(files.values()),
            prop="imageinfo",
            iiprop="extmetadata|url",
            iiurlwidth=500,
            iilimit=1,
            iiextmetadatafilter="Artist|Attribution|LicenseShortName|LicenseUrl|ImageDescription",
        )
        for name, key in files.items():
            info = desc[key].get("imageinfo", [])
            if info and (entry := candidate(info[0])):
                yield name, entry


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "--refresh",
        action="store_true",
        help="include universities with existing coverage",
    )
    p.add_argument("--limit", type=int)
    args = p.parse_args()
    schools = json.loads(Path("data/schools.json").read_text(encoding="utf8"))
    current = json.loads(Path("data/photos.json").read_text(encoding="utf8"))
    names = [s["ja"] for s in schools if args.refresh or s["ja"] not in current][
        : args.limit
    ]
    new = {
        name: item for name, item in get_candidates(names) if item != current.get(name)
    }
    Path("photo-candidates.json").write_text(
        json.dumps(new, ensure_ascii=False, indent=2), encoding="utf8"
    )
    print(
        f"{len(names)} schools checked, {len(new)} new candidates. Review photo-candidates.json manually."
    )


if __name__ == "__main__":
    main()
