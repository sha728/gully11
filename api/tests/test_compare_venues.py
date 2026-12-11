"""Integration tests for /compare, /venues and the richer profile.
Need Postgres up and `gully-pipeline load` run; skipped otherwise."""

import pytest
from fastapi.testclient import TestClient

from gully_api.main import app
from test_players import _db_loaded

pytestmark = pytest.mark.skipif(not _db_loaded(), reason="Postgres not running or not loaded")


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def pid(client, q, fmt=None):
    params = {"q": q, **({"format": fmt} if fmt else {})}
    return client.get("/api/v1/players", params=params).json()["items"][0]["id"]


def test_compare_career_and_year_range(client):
    kohli, smith = pid(client, "kohli"), pid(client, "steve smith", "Test")
    r = client.get("/api/v1/compare", params={"a": kohli, "b": smith, "format": "Test"})
    assert r.status_code == 200
    k, s = r.json()["players"]
    assert k["name"] == "V Kohli" and k["totals"]["runs"] == 9230
    metrics = {m["key"]: m for m in k["metrics"]}
    assert metrics["bat_avg"]["value"] == pytest.approx(46.85, abs=0.01)
    assert 80 < metrics["bat_avg"]["percentile"] <= 100      # elite among 500+ ball batters
    assert metrics["bowl_econ"]["higher_is_better"] is False
    ranged = client.get("/api/v1/compare", params={"a": kohli, "b": smith, "format": "Test",
                                                   "from_year": 2016, "to_year": 2019}).json()
    assert 0 < ranged["players"][0]["totals"]["runs"] < 9230


def test_compare_bowler_percentiles_and_errors(client):
    bumrah, kohli = pid(client, "bumrah"), pid(client, "kohli")
    r = client.get("/api/v1/compare", params={"a": bumrah, "b": kohli, "format": "IPL"}).json()
    b = {m["key"]: m for m in r["players"][0]["metrics"]}
    assert b["bowl_econ"]["percentile"] > 80   # among the most economical (early-era bowlers rank higher)
    assert client.get("/api/v1/compare", params={"a": "nope", "b": kohli, "format": "IPL"}).status_code == 404
    assert client.get("/api/v1/compare", params={"a": bumrah, "b": kohli, "format": "IPL",
                                                 "from_year": 2020, "to_year": 2010}).status_code == 422


def test_venues(client):
    hits = client.get("/api/v1/venues", params={"q": "chinnaswamy"}).json()
    assert hits[0]["id"] == "m-chinnaswamy-stadium"
    page = client.get("/api/v1/venues/m-chinnaswamy-stadium").json()
    fmts = {f["format"]: f for f in page["formats"]}
    assert fmts["IPL"]["matches"] > 90 and 150 < fmts["IPL"]["avg_first_innings"] < 220
    assert page["top_batters"][0]["name"] == "V Kohli"       # leaders default to most-played format
    delhi = client.get("/api/v1/venues/arun-jaitley-stadium").json()
    assert {f["format"]: f for f in delhi["formats"]}["IPL"]["matches"] > 100   # Kotla merged in
    assert client.get("/api/v1/venues/nowhere").status_code == 404


def test_profile_has_dismissals_and_venues(client):
    kohli = pid(client, "kohli")
    p = client.get(f"/api/v1/players/{kohli}", params={"format": "IPL"}).json()
    assert p["dismissals"][0]["kind"] == "caught"
    assert p["venues"][0]["venue_name"] == "M Chinnaswamy Stadium"
    assert all(v["format"] == "IPL" for v in p["venues"])
    assert "exp_sixes" not in p["phases"][0]      # simulator-only columns stay out of the API


def test_small_samples_are_not_ranked(client):
    """Kohli's 29 Test overs must not rank against specialist bowlers."""
    kohli, smith = pid(client, "kohli"), pid(client, "steve smith", "Test")
    k = client.get("/api/v1/compare", params={"a": kohli, "b": smith, "format": "Test"}).json()["players"][0]
    m = {x["key"]: x for x in k["metrics"]}
    assert m["bowl_econ"]["qualified"] is False and m["bowl_econ"]["percentile"] is None
    assert m["bowl_econ"]["value"] is not None            # still shown, just not ranked
    assert m["bat_avg"]["qualified"] is True and m["bat_avg"]["percentile"] is not None


def test_venue_search_is_strict(client):
    names = [v["name"] for v in client.get("/api/v1/venues", params={"q": "rashid"}).json()]
    assert not any("Shahid" in n for n in names)          # no loose fuzzy noise
    assert client.get("/api/v1/venues", params={"q": "wankhede"}).json()[0]["id"] == "wankhede-stadium"
    assert client.get("/api/v1/venues", params={"q": "chinaswamy"}).json()[0]["id"] == "m-chinnaswamy-stadium"


def test_batter_v_bowler_both_ways(client):
    kohli, starc = pid(client, "kohli"), pid(client, "mitchell starc", "Test")
    r = client.get("/api/v1/h2h", params={"a": kohli, "b": starc, "format": "ODI"})
    assert r.status_code == 200
    h = r.json()
    m = h["a_bats"]                                   # Kohli batting against Starc
    assert m and m["batter_id"] == kohli and m["bowler_id"] == starc
    assert m["balls"] >= 6 and m["runs"] >= 0 and m["matches"] >= 1
    assert m["strike_rate"] == round(100 * m["runs"] / m["balls"], 1)
    assert h["b_bats"] is None or h["b_bats"]["batter_id"] == starc
    # Every T20I or IPL meeting is also in all T20 cricket.
    t20i = client.get("/api/v1/h2h", params={"a": kohli, "b": starc, "format": "T20I"}).json()["a_bats"]
    t20 = client.get("/api/v1/h2h", params={"a": kohli, "b": starc, "format": "T20"}).json()["a_bats"]
    if t20i:
        assert t20 and t20["balls"] >= t20i["balls"]
    assert client.get("/api/v1/h2h", params={"a": "nobody", "b": starc, "format": "ODI"}).status_code == 404


def test_rivals_lists(client):
    kohli = pid(client, "kohli")
    r = client.get(f"/api/v1/players/{kohli}/rivals", params={"format": "IPL"}).json()
    assert r["nemeses"] and all(m["batter_id"] == kohli and m["outs"] > 0 and m["balls"] >= 24 for m in r["nemeses"])
    outs = [m["outs"] for m in r["nemeses"]]
    assert outs == sorted(outs, reverse=True)
    runs = [m["runs"] for m in r["feasted_on"]]
    assert runs == sorted(runs, reverse=True)
    bumrah = pid(client, "bumrah")
    b = client.get(f"/api/v1/players/{bumrah}/rivals", params={"format": "IPL"}).json()
    assert b["bunnies"] and all(m["bowler_id"] == bumrah for m in b["bunnies"])
