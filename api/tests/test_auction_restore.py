"""Auction rooms survive an API restart: snapshots in auction_live, restored on
the next request (a deploy, or a free host putting the server to sleep)."""

import pickle
import time

import pytest
from fastapi.testclient import TestClient
from test_players import _db_loaded

from gully_api.auction.live import ROOMS, _resume
from gully_api.auction.room import Lot, Room
from gully_api.main import app

A = "/api/v1"


def test_resume_moves_the_clocks_on_by_the_time_away():
    r = Room.__new__(Room)
    r.lot = Lot("p1", "BAT1", False, ends_at=1000.0)
    r._bot_due = {"CSK": 995.0}
    r.online = {"MI"}
    r.version = 7
    _resume(r, saved_at=990.0, now=1590.0)           # down for ten minutes
    assert r.lot.ends_at == 1600.0 and r._bot_due == {"CSK": 1595.0}
    assert r.online is None and r.version == 8          # nobody counted as away; clients get a new state


def _restart():
    """What a restart does to rooms held in memory."""
    for live in ROOMS.rooms.values():
        if live.task:
            live.task.cancel()
    ROOMS.rooms.clear()


@pytest.mark.skipif(not _db_loaded(), reason="Postgres not running or not loaded")
def test_a_running_auction_comes_back_after_a_restart():
    with TestClient(app) as client:
        host = client.post(f"{A}/rooms", json={"nickname": "Host", "teams": 2, "humans": 2, "speed": "fast"}).json()
        code = host["code"]
        guest = client.post(f"{A}/rooms/{code}/join", json={"nickname": "Guest"}).json()
        with client.websocket_connect(f"{A}/ws/rooms/{code}?token={host['token']}") as ws:
            ws.receive_json()
            ws.send_json({"type": "start"})
            for _ in range(50):
                m = ws.receive_json()
                if m.get("type") == "state" and m["phase"] == "live" and m.get("lot"):
                    break
        time.sleep(3.5)                                   # let a snapshot land
        _restart()
        assert ROOMS.get(code) is None

        back = client.get(f"{A}/rooms/{code}").json()
        assert back["live"] and back["phase"] == "live"
        live = ROOMS.get(code)
        assert live is not None and live.task is not None
        assert live.room.presented >= 1 and not live.task.done()   # picked up where it was, clock running
        # Both seats still work after the restart.
        with client.websocket_connect(f"{A}/ws/rooms/{code}?token={guest['token']}") as ws:
            first = ws.receive_json()
            assert first["you"] == guest["franchise"] and first["phase"] == "live"
        _restart()
        from gully_api import db
        with db._pool.connection() as conn:
            conn.execute("DELETE FROM auction_live WHERE code = %s", (code,))
            conn.commit()


@pytest.mark.skipif(not _db_loaded(), reason="Postgres not running or not loaded")
def test_an_auction_that_ended_just_before_a_restart_is_saved_for_the_season():
    from gully_api import db
    from gully_api.auction.pool import RULES, build_pool

    with TestClient(app) as client:
        with db._pool.connection() as conn:
            pool = build_pool(conn, "mega", 2)
            conn.execute("DELETE FROM seasons WHERE code = 'RESTRT'")
            conn.execute("DELETE FROM auction_rooms WHERE code = 'RESTRT'")
            conn.commit()
        r = Room("RESTRT", "mega", RULES["mega"], pool, teams=2, humans=1, seed=3)
        me = r.by_token(r.host_token)
        r.start(0, r.host_token)
        t = 0.0
        while r.phase == "live":
            if r.lot and me.id not in r.lot.passed:
                r.pass_(me.id)
            t += 0.5
            r.tick(t)
        # The server went down after the last lot but before the result was saved.
        ROOMS.store.write("RESTRT", pickle.dumps(r))
        _restart()

        s = client.get(f"{A}/rooms/RESTRT/season", params={"token": r.host_token})
        assert s.status_code == 200, s.text
        assert len(s.json()["teams"]) == 2
        with db._pool.connection() as conn:
            assert conn.execute("SELECT 1 FROM auction_live WHERE code = 'RESTRT'").fetchone() is None
        _restart()
