"""Player portraits from Wikimedia Commons, with their credits.

Wikidata's "image" (P18) on a player's item, found by ESPNcricinfo id (P2697) like
the names step, names a file on Commons. Commons hosts free media only (CC0, CC BY,
CC BY-SA, GFDL, government open licences such as GODL-India and OGL, the public
domain), but each file has its own licence and author, which must be shown with it:
the Commons API's extmetadata gives both. Anything marked NonCommercial or
NoDerivatives, or with no licence recorded, is left out. The image itself is never copied: the site loads a
thumbnail from Commons and prints the credit beside it.

Writes reference/player_portraits.csv; `load` copies it into Postgres.
"""

from __future__ import annotations

import csv
import html
import re
import time
from pathlib import Path
from urllib.parse import unquote

import httpx

from .legends import REF_DIR, wiki_user_agent
from .wikidata import _sparql

__all__ = ["PORTRAITS_CSV", "fetch_portraits", "free_licence"]

PORTRAITS_CSV = REF_DIR / "player_portraits.csv"
QUERY = """SELECT ?cricinfo ?image WHERE {
  ?p wdt:P2697 ?cricinfo ;
     wdt:P18 ?image .
}"""
COMMONS_API = "https://commons.wikimedia.org/w/api.php"


def free_licence(short_name: str) -> bool:
    """Any licence Commons records, except NonCommercial or NoDerivatives ones."""
    name = (short_name or "").strip()
    return bool(name) and not re.search(r"\b(nc|nd)\b", name, re.I)


def plain(text: str) -> str:
    """Commons' Artist field is HTML (links, spans): its text only."""
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", text or ""))).strip()


def fetch_portraits(out: Path = PORTRAITS_CSV, pause: float = 0.5) -> dict[str, int]:
    images: dict[str, str] = {}
    for b in _sparql(QUERY):
        cid = b["cricinfo"]["value"].strip()
        file = unquote(b["image"]["value"].rsplit("/", 1)[-1]).replace("_", " ")
        images.setdefault(cid, file)          # first image if an item has several
    files = sorted(set(images.values()))
    meta: dict[str, dict] = {}
    headers = {"User-Agent": wiki_user_agent()}
    with httpx.Client(timeout=60, headers=headers) as client:
        for i in range(0, len(files), 50):
            batch = files[i:i + 50]
            r = client.get(COMMONS_API, params={
                "action": "query", "format": "json", "formatversion": "2", "prop": "imageinfo",
                "iiprop": "extmetadata", "titles": "|".join(f"File:{f}" for f in batch)})
            r.raise_for_status()
            norm = {n["to"]: n["from"] for n in r.json()["query"].get("normalized", [])}
            for page in r.json()["query"].get("pages", []):
                info = (page.get("imageinfo") or [{}])[0].get("extmetadata", {})
                title = norm.get(page["title"], page["title"]).removeprefix("File:")
                meta[title] = {k: info.get(k, {}).get("value", "") for k in ("LicenseShortName", "LicenseUrl", "Artist")}
            time.sleep(pause)
    kept, skipped = 0, {}
    with out.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["cricinfo_id", "file", "author", "licence", "licence_url"])
        for cid in sorted(images, key=lambda x: (len(x), x)):
            m = meta.get(images[cid])
            if not m or not free_licence(m["LicenseShortName"]):
                name = m["LicenseShortName"] if m else "(no file)"
                skipped[name] = skipped.get(name, 0) + 1
                continue
            w.writerow([cid, images[cid], plain(m["Artist"])[:200] or "Unknown author", m["LicenseShortName"], m["LicenseUrl"]])
            kept += 1
    for name, n in sorted(skipped.items(), key=lambda x: -x[1]):
        print(f"  left out: {n:>4}  {name}")
    return {"with_image": len(images), "free": kept}
