"""Read-only checks for both the Docker network and the public HTTPS edge."""

import argparse
import json
from http.client import HTTPConnection, HTTPSConnection
from ssl import create_default_context

HOST = "j-unirank.com"
ORIGIN = "https://" + HOST


def check(internal=False):
    def get(host, path):
        if internal:
            conn = HTTPConnection("j-unirank-web", 8000, timeout=15)
        else:
            conn = HTTPSConnection(host, timeout=15, context=create_default_context())
        try:
            conn.request("GET", path, headers={"Host": host})
            response = conn.getresponse()
            body = response.read()
            print(host, path, response.status, flush=True)
            return response.status, response.getheader("Location"), body
        finally:
            conn.close()

    def page(path):
        code, _, body = get(HOST, path)
        if code != 200:
            raise RuntimeError(f"{path} expected 200, got {code}")
        return body.decode("utf-8")

    home = page("/")
    if "J-unirank" not in home or f'rel="canonical" href="{ORIGIN}/"' not in home:
        raise RuntimeError("Unexpected site or canonical origin")
    data = json.loads(page("/api/health"))
    if not (data.get("community") and data.get("universities") and data.get("ranked")):
        raise RuntimeError("Account storage or catalog is not ready")
    print("Universities", data["universities"], "ranked", data["ranked"])
    if ORIGIN + "/sitemap.xml" not in page("/robots.txt"):
        raise RuntimeError("Incorrect sitemap origin")
    path = "/ja/universities/?q=%E6%9D%B1%E4%BA%AC&view=all"
    code, location, _ = get("www." + HOST, path)
    if code != 308 or location != ORIGIN + path:
        raise RuntimeError(f"Unexpected www redirect: {code} {location!r}")
    if "J-unirank" not in page(path):
        raise RuntimeError("Unexpected redirect destination")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--internal", action="store_true", help="probe over Docker DNS")
    check(**vars(parser.parse_args()))
