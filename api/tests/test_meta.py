import os

import psycopg
import pytest
from fastapi.testclient import TestClient

from gully_api.main import app
from gully_api.meta import PAGE
from gully_api.settings import settings


def _db_loaded() -> bool:
    try:
        with psycopg.connect(settings.database_url, connect_timeout=2) as c:
            return c.execute("SELECT count(*) FROM players").fetchone()[0] > 0
    except Exception:
        return False


# The endpoints need the database: skipped without one (as the other API tests are),
# required where the integration workflow sets REQUIRE_DB=1.
if os.environ.get("REQUIRE_DB") and not _db_loaded():
    raise RuntimeError("REQUIRE_DB is set but Postgres is not reachable or not loaded")
needs_db = pytest.mark.skipif(not _db_loaded(), reason="Postgres not running or not loaded")


def test_report_pages_are_player_and_ground_pages_only():
    assert PAGE.match("/players/ba607b88")
    assert PAGE.match("/players/ba607b88?format=IPL")
    assert PAGE.match("/venues/123")
    assert not PAGE.match("/xi/c/abc")
    assert not PAGE.match("https://example.com/players/x")
    assert not PAGE.match("/players/../../etc")


@needs_db
def test_coverage_lists_formats():
    with TestClient(app) as c:
        r = c.get("/api/v1/meta/coverage")
        assert r.status_code == 200
        body = r.json()
        assert {"loaded_at", "formats", "venues", "portraits"} <= body.keys()


@needs_db
def test_report_validation_and_honeypot():
    with TestClient(app) as c:
        bad = c.post("/api/v1/reports", json={"page": "/xi/c/x", "kind": "other", "message": "this looks wrong to me"})
        assert bad.status_code == 422
        short = c.post("/api/v1/reports", json={"page": "/players/x", "kind": "other", "message": "no"})
        assert short.status_code == 422
        bot = c.post("/api/v1/reports", json={"page": "/players/x", "kind": "other",
                                               "message": "buy things at my site", "website": "spam"})
        assert bot.status_code == 201
