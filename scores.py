"""Join published private university results without altering the source tables."""

import json
import math
from urllib.parse import urlsplit

from ranking import DATA, encode


# Additional official hosts are scoped to the university publishing the scores.
SCORE_HOSTS = {
    "65961edf3b": "kindai.jp",
    "74157d85c1": "www.hgu.jp",
    "80377a1866": "img-kokugakuin.com",
}


def valid_points(points):
    if not isinstance(points, list) or len(points) != 4:
        return False
    low, scale, mean, high = points
    values = [v for v in (low, mean, high, scale) if v is not None]
    return (
        low is not None
        and scale is not None
        and all(type(v) in (int, float) and math.isfinite(v) and v >= 0 for v in values)
        and scale > 0
        and values == sorted(values)
    )


def join_scores(dataset, school, supplement):
    """Require the original Japanese route, all three counts and year to match."""
    path, rows = dataset["schools"][school]
    if supplement["year"] != dataset["year"] or not path.startswith("private/"):
        raise ValueError(f"Score year or school type mismatch for {school}")
    by_route = {tuple(row[:3]): row for row in rows}
    if len(by_route) != len(rows):
        raise ValueError(f"Ambiguous routes for {school}")
    for doc in supplement["documents"]:
        ref = {k: doc[k] for k in ("url", "source", "basis")}
        url = urlsplit(ref["url"])
        if (
            url.scheme != "https"
            or not url.hostname
            or not (
                url.hostname.endswith((".ac.jp", ".waseda.jp"))
                or url.hostname == SCORE_HOSTS.get(school)
            )
            or not ref["source"]
            or ref["basis"] not in ("standardized", "converted", "raw", "unspecified")
        ):
            raise ValueError(f"Check the university source for {school}")
        for record in doc["rows"]:
            route = tuple(record[:3])
            row = by_route.get(route)
            if (
                row is None
                or row[:6] != record[:-1]
                or not row[5]
                or row[7] is not None
                or not valid_points(record[-1])
            ):
                raise ValueError(
                    f"Unmatched, duplicate or invalid score: {school} {route}"
                )
            row[7] = record[-1]
            # Only general results use this slot for a source. Special results
            # use a different schema that includes capacity and stage counts.
            row.append(ref)


def admission_bytes(series):
    raw = (DATA / f"{series}.json").read_bytes()
    if series != "results":
        return raw
    dataset = json.loads(raw)
    for path in sorted((DATA / "scores").glob("*.json")):
        join_scores(dataset, path.stem, json.loads(path.read_bytes()))
    return encode(dataset)
