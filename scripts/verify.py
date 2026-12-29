"""Run the release checks with isolated databases, an ephemeral port and no API keys."""

import argparse
import os
import socket
import subprocess
import sys
import time
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.parse import urlsplit
from xml.etree import ElementTree

import httpx
import uvicorn

ROOT = Path(__file__).resolve().parents[1]


def run(*args):
    print("+", sys.executable, *args, flush=True)
    subprocess.run([sys.executable, *args], cwd=ROOT, check=True)


@contextmanager
def local_app():
    with socket.socket() as sock:
        sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        sock.bind(("127.0.0.1", 0))
        server = uvicorn.Server(uvicorn.Config("app:app", log_level="warning"))
        thread = Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        try:
            deadline = time.monotonic() + 30
            while (
                not server.started and thread.is_alive() and time.monotonic() < deadline
            ):
                time.sleep(0.05)
            if not server.started:
                raise RuntimeError("Temporary server did not start")
            yield f"http://127.0.0.1:{sock.getsockname()[1]}/"
        finally:
            server.should_exit = True
            thread.join(timeout=10)


def check_sitemap(base):
    # Never follow a sitemap URL to the public service.
    with httpx.Client(
        base_url=base, trust_env=False, headers={"Accept-Encoding": "identity"}
    ) as client:
        xml = client.get("sitemap.xml").raise_for_status()
        locs = ElementTree.fromstring(xml.content).findall(".//{*}loc")
        visited = set()
        for node in locs:
            path = urlsplit(node.text).path
            if not path.startswith("/") or path.startswith("//") or path in visited:
                raise ValueError(path)
            visited.add(path)
            if len(visited) % 2000 == 0:
                print("Checking sitemap page", len(visited), flush=True)
            response = client.get(path).raise_for_status()
            assert (
                response.status_code == 200 and f'data-path="{path}"' in response.text
            ), path
            assert f'<link rel="canonical" href="{node.text}">' in response.text, path
        assert len(visited) >= 4 * len(client.get("api/catalog").json())
        print(f"PASS: {len(visited):,} local sitemap pages", flush=True)


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument(
        "--full", action="store_true", help="check sitemap and responsive layouts"
    )
    options = args.parse_args()
    if not __debug__:
        raise RuntimeError("Run the checks without Python optimization")
    sys.path.insert(0, str(ROOT))
    with TemporaryDirectory() as folder:
        for key in list(os.environ):
            if key.startswith(("RAILWAY_", "JU_")):
                os.environ.pop(key)
        os.environ.update(DB_PATH=folder, RANK_FILE=str(Path(folder) / "ranks.json"))
        run("-m", "unittest", "discover", "-s", "tests", "-v")
        with local_app() as base:
            for name in (
                "browser",
                "browser_pages",
                "browser_brand",
                "browser_comparison",
                "browser_planner",
                "browser_university",
                "browser_admission_match",
            ):
                run(f"tests/{name}.py", base)
            if options.full:
                run("tests/browser_catalog.py", base)
                run("tests/browser_layouts.py", base)
                check_sitemap(base)
        run("tests/browser_account.py")
        run("tests/browser_votes.py")
        html = Path(folder) / "J-unirank.html"
        run("export.py", str(html))
        run("tests/browser.py", html.as_uri())
        run("tests/browser_brand.py", html.as_uri())
    print("All checks passed")


if __name__ == "__main__":
    main()
