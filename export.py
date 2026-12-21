"""Build a portable bilingual demo. No backend required to view the snapshot."""

import json
import re
import sys
from base64 import b64encode
from pathlib import Path

from ranking import ROOT, encode, prepare

static = ROOT / "static"


def load(name):
    return (static / name).read_text("utf8")


def inline_images(text):
    types = {".svg": "svg+xml", ".ico": "x-icon", ".png": "png"}

    def embed(match):
        path = static / match[1]
        data = b64encode(path.read_bytes()).decode()
        return f'"data:image/{types[path.suffix]};base64,{data}"'

    return re.sub(r'"([\w-]+\.(?:svg|ico|png))(?:\?v=[\w.-]+)?"', embed, text)


def safe(value):
    return encode(value).decode().replace("<", "\\u003c")


_, rows = prepare()
marks = {}
for file in (ROOT / "data" / "thumbs").glob("*.json"):
    for key, img in json.loads(file.read_bytes()).items():
        marks[key] = "data:image/webp;base64," + img
html = load("index.html").replace(
    '<link rel="stylesheet" href="app.css">', "<style>" + load("app.css") + "</style>"
)
js = inline_images(load("app.js"))
html = inline_images(html)
for filename in ("majors.js", "planner.js"):
    html = html.replace(
        f'<script src="{filename}"></script>', "<script>" + load(filename) + "</script>"
    )
html = html.replace(
    '<script src="app.js"></script>',
    "<script>window.catalog="
    + safe(rows)
    + ";window.marks="
    + safe(marks)
    + ";</script><script>"
    + js
    + "</script>",
)
Path(sys.argv[1] if len(sys.argv) > 1 else "J-unirank.html").write_text(
    html, encoding="utf8"
)
