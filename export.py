"""Build a portable multilingual demo. No backend required to view the snapshot."""

import json
import re
import sys
from base64 import b64encode
from pathlib import Path

from ranking import ROOT, encode, prepare
from scores import admission_bytes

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


def stylesheet(match):
    css = load(match[1])
    # Keep the large variable font optional in the standalone snapshot.
    return "<style>" + re.sub(r"@font-face\s*\{[^}]*\}", "", css) + "</style>"


html = re.sub(
    r'<link rel="stylesheet" href="([\w.-]+\.css)">', stylesheet, load("index.html")
)
html = html.replace(
    "</head>",
    "<script>window.catalog="
    + safe(rows)
    + ";window.admissionData="
    + safe(
        {
            key: json.loads(admission_bytes(key))
            for key in ("methods", "results", "special")
        }
    )
    + ";window.marks="
    + safe(marks)
    + ";</script></head>",
)
html = re.sub(
    r'<script src="([\w.-]+\.js)"></script>',
    lambda m: "<script>" + load(m[1]) + "</script>",
    html,
)
html = inline_images(html)
Path(sys.argv[1] if len(sys.argv) > 1 else "J-unirank.html").write_text(
    html, encoding="utf8"
)
