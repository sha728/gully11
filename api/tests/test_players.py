"""Integration tests: need Postgres up (docker compose) and `gully-pipeline load` run."""

import os
import time

import psycopg
import pytest
from fastapi.testclient import TestClient

from gully_api.main import app
from gully_api.settings import settings


def _db_loaded() -> bool:
    try:
        with psycopg.connect(settings.database_url, connect_timeout=2) as c:
            return c.execute("SELECT count(*) FROM players").fetchone()[0] > 0
    except Exception:
        return False


# Locally these skip without a loaded database; the integration workflow sets
# REQUIRE_DB=1 so a missing database fails loudly instead of skipping silently.
if os.environ.get("REQUIRE_DB") and not _db_loaded():
    raise RuntimeError("REQUIRE_DB is set but Postgres is not reachable or not loaded")
pytestmark = pytest.mark.skipif(not _db_loaded(), reason="Postgres not running or not loaded")


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_search_fuzzy_surname(client):
    r = client.get("/api/v1/players", params={"q": "kohli"})
    assert r.status_code == 200
    top = r.json()["items"][0]
    assert top["name"] == "V Kohli" and top["country"] == "India"


def test_search_by_full_name(client):
    """Cricsheet says "RG Sharma"; fans type "Rohit Sharma". Two lesser players are
    literally named Rohit Sharma, so ties must go to the one with more matches."""
    top = client.get("/api/v1/players", params={"q": "rohit sharma"}).json()["items"][0]
    assert top["name"] == "RG Sharma" and top["full_name"] == "Rohit Sharma"
    top = client.get("/api/v1/players", params={"q": "virat"}).json()["items"][0]
    assert top["name"] == "V Kohli"


def test_search_typo(client):
    r = client.get("/api/v1/players", params={"q": "bumrha"})
    names = [p["name"] for p in r.json()["items"][:5]]
    assert "JJ Bumrah" in names


def test_search_filters_with_format_stats(client):
    r = client.get("/api/v1/players",
                   params={"format": "Test", "role": "BOWL", "country": "England", "limit": 5})
    body = r.json()
    assert body["total"] > 5
    top = body["items"][0]
    assert top["name"] == "JM Anderson" and top["wickets"] > 600
    assert all(p["role"] == "BOWL" for p in body["items"])


def test_search_sort_by_runs_and_wickets(client):
    runs = client.get("/api/v1/players", params={"format": "IPL", "sort": "runs", "limit": 3}).json()["items"]
    assert runs[0]["name"] == "V Kohli" and runs[0]["runs"] >= runs[1]["runs"] >= runs[2]["runs"]
    wkts = client.get("/api/v1/players", params={"format": "IPL", "sort": "wickets", "limit": 2}).json()["items"]
    assert wkts[0]["name"] == "YS Chahal"
    assert client.get("/api/v1/players", params={"sort": "sixes"}).status_code == 422


def test_search_sort_by_rates_needs_a_qualification(client):
    """Average, strike rate and economy rank only qualified players; economy lowest first."""
    get = lambda sort: client.get(  # noqa: E731
        "/api/v1/players", params={"format": "IPL", "sort": sort, "limit": 25}).json()
    avg = get("bat_avg")
    vals = [p["bat_avg"] for p in avg["items"]]
    assert vals == sorted(vals, reverse=True) and None not in vals
    assert avg["total"] < get("matches")["total"]  # one-innings wonders left out
    sr = [p["bat_sr"] for p in get("bat_sr")["items"]]
    assert sr == sorted(sr, reverse=True)
    econ = [p["bowl_econ"] for p in get("bowl_econ")["items"]]
    assert econ == sorted(econ) and econ[0] > 5  # no part-timer with two overs on top


def test_search_order_reverses_the_ranking(client):
    get = lambda **kw: client.get(  # noqa: E731
        "/api/v1/players", params={"format": "IPL", "limit": 10, **kw}).json()["items"]
    fewest = [p["runs"] for p in get(sort="runs", order="asc")]
    assert fewest == sorted(fewest)
    worst_econ = [p["bowl_econ"] for p in get(sort="bowl_econ", order="desc")]
    assert worst_econ == sorted(worst_econ, reverse=True) and None not in worst_econ
    fewest_matches = [p["format_matches"] for p in get(sort="matches", order="asc")]
    assert fewest_matches == sorted(fewest_matches)
    assert client.get("/api/v1/players", params={"order": "up"}).status_code == 422


def test_countries(client):
    men = client.get("/api/v1/players/countries", params={"gender": "male"}).json()
    assert "India" in men and men == sorted(men) and None not in men
    women = client.get("/api/v1/players/countries", params={"gender": "female"}).json()
    assert "India" in women and len(women) < len(men)
    ipl = client.get("/api/v1/players/countries", params={"gender": "male", "format": "IPL"}).json()
    assert "India" in ipl and len(ipl) < len(men) and set(ipl) <= set(men)
    for c in ipl:  # every country offered finds at least one IPL player
        assert client.get("/api/v1/players", params={"format": "IPL", "country": c, "limit": 1}).json()["total"] > 0


def test_search_validation(client):
    assert client.get("/api/v1/players", params={"format": "Hundred"}).status_code == 422
    assert client.get("/api/v1/players", params={"q": "k"}).status_code == 422


def test_profile(client):
    pid = client.get("/api/v1/players", params={"q": "kohli"}).json()["items"][0]["id"]
    r = client.get(f"/api/v1/players/{pid}")
    assert r.status_code == 200
    body = r.json()
    test = next(f for f in body["formats"] if f["format"] == "Test")
    assert (test["matches"], test["runs"]) == (123, 9230)
    assert {s["format"] for s in body["seasons"]} >= {"Test", "ODI", "IPL"}
    assert {p["phase"] for p in body["phases"]} == {"PP", "middle", "death"}

    ipl = client.get(f"/api/v1/players/{pid}", params={"format": "IPL"}).json()
    assert {s["format"] for s in ipl["seasons"]} == {"IPL"}
    assert len(ipl["formats"]) == len(body["formats"])


def test_profile_404(client):
    assert client.get("/api/v1/players/nope").status_code == 404


def test_fast_enough(client):
    # Plan goal: lookups feel instant. Generous bound for a cold local DB.
    t0 = time.perf_counter()
    for q in ("smith", "sharma", "khan", "de villiers"):
        assert client.get("/api/v1/players", params={"q": q}).status_code == 200
    assert (time.perf_counter() - t0) / 4 < 0.5


def test_matchups_against_pace_spin_and_each_hand(client):
    pid = client.get("/api/v1/players", params={"q": "kohli"}).json()["items"][0]["id"]
    prof = client.get(f"/api/v1/players/{pid}").json()
    mus = prof["matchups"]
    bat = {(m["fam"], m["split"]): m for m in mus if m["role"] == "bat"}
    assert {"pace", "spin"} <= {s for _, s in bat}
    for m in mus:
        assert m["fam"] in ("Test", "ODI", "T20") and m["balls"] > 0
        assert m["runs_vs_par"] is None or 0.2 < m["runs_vs_par"] < 5
        if m["role"] == "bat":
            assert m["economy"] is None and m["split"] in ("pace", "spin")
            assert m["strike_rate"] == round(100 * m["runs"] / m["balls"], 1)
        else:
            assert m["split"] in ("L", "R") and m["economy"] is not None

    # Each ball counts once: what a player faced against pace and spin can't add up
    # to more than they faced in that format family ('T20' is every T20 match).
    faced = {f["format"]: f["balls_faced"] for f in prof["formats"]}
    for fam in ("Test", "ODI", "T20"):
        total = sum(m["balls"] for (f, _), m in bat.items() if f == fam)
        assert total <= faced.get(fam, 0) + 1, (fam, total, faced.get(fam))


def test_compare_includes_matchups_for_the_format_family(client):
    a = client.get("/api/v1/players", params={"q": "kohli"}).json()["items"][0]["id"]
    b = client.get("/api/v1/players", params={"q": "bumrah"}).json()["items"][0]["id"]
    r = client.get("/api/v1/compare", params={"a": a, "b": b, "format": "IPL"}).json()
    kohli, bumrah = r["players"]
    assert kohli["matchups"] and {m["fam"] for m in kohli["matchups"]} == {"T20"}
    assert any(m["role"] == "bowl" and m["split"] in ("L", "R") for m in bumrah["matchups"])


# ------------------------------------------------------------- women's cricket
WOMENS = {"W-ODI", "W-T20I", "WPL", "W-T20"}


def _find(client, q, gender):
    items = client.get("/api/v1/players", params={"q": q, "gender": gender}).json()["items"]
    return items[0] if items else None


def test_gender_filter_splits_search(client):
    w = _find(client, "smriti mandhana", "female")
    assert w and "Mandhana" in (w["full_name"] or w["name"]) and w["gender"] == "female"
    assert all(p["gender"] == "female" for p in
               client.get("/api/v1/players", params={"gender": "female", "limit": 50}).json()["items"])
    # Men's search never turns up women, and the other way round.
    assert _find(client, "smriti mandhana", "male") is None or \
        "Mandhana" not in (_find(client, "smriti mandhana", "male")["full_name"] or "")
    men = client.get("/api/v1/players", params={"gender": "male", "limit": 50}).json()["items"]
    assert men and all(p["gender"] == "male" for p in men)


def test_womens_player_has_only_womens_formats(client):
    w = _find(client, "smriti mandhana", "female")
    prof = client.get(f"/api/v1/players/{w['id']}").json()
    fmts = {f["format"] for f in prof["formats"]}
    assert {"W-ODI", "W-T20I", "WPL"} <= fmts and fmts <= WOMENS
    t20 = {f["format"]: f for f in prof["formats"]}
    assert t20["W-T20"]["runs"] >= t20["W-T20I"]["runs"] + t20["WPL"]["runs"]
    assert prof["player"]["gender"] == "female" and prof["player"]["country"] == "India"
    # And a men's player has none of them.
    kohli = client.get("/api/v1/players/ba607b88").json()
    assert not {f["format"] for f in kohli["formats"]} & WOMENS


def test_womens_format_lists_and_head_to_head(client):
    top = client.get("/api/v1/players", params={"format": "WPL", "sort": "runs", "limit": 5}).json()["items"]
    assert len(top) == 5 and all(p["gender"] == "female" for p in top)
    assert top == sorted(top, key=lambda p: -p["runs"])
    w = _find(client, "smriti mandhana", "female")
    r = client.get(f"/api/v1/players/{w['id']}/rivals", params={"format": "W-T20"}).json()
    assert r["nemeses"] and all(m["batter_id"] == w["id"] and m["balls"] >= 24 for m in r["nemeses"])
