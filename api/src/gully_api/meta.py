"""About the data itself: what the records cover and when they were loaded (for the
methodology page), and readers' reports of figures that look wrong."""

from __future__ import annotations

import hashlib
import re
from datetime import date, datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from .db import get_conn
from .settings import settings

router = APIRouter(tags=["meta"])

PER_HOUR = 5        # reports one sender can file an hour
PER_DAY_ALL = 300   # a ceiling for everyone together, against floods
PAGE = re.compile(r"^/(players|venues)/[A-Za-z0-9_-]{1,120}(\?format=[A-Za-z0-9-]{1,10})?$")


class Coverage(BaseModel):
    format: str
    matches: int
    first_date: date | None
    last_date: date | None
    players: int


class About(BaseModel):
    loaded_at: datetime | None
    formats: list[Coverage]
    venues: int
    portraits: int


def _exists(conn, table: str) -> bool:
    return conn.execute("SELECT to_regclass(%s) IS NOT NULL AS ok", (table,)).fetchone()["ok"]


@router.get("/meta/coverage", response_model=About)
def coverage(conn=Depends(get_conn)) -> About:
    players = {r["format"]: r["n"] for r in conn.execute(
        "SELECT format, count(*)::int AS n FROM player_format_stats GROUP BY format").fetchall()}
    rows, loaded = [], None
    if _exists(conn, "data_coverage"):
        rows = conn.execute("SELECT format, matches, first_date, last_date, loaded_at FROM data_coverage").fetchall()
        loaded = max((r["loaded_at"] for r in rows), default=None)
    venues = conn.execute("SELECT count(*)::int AS n FROM venues").fetchone()["n"]
    portraits = conn.execute("SELECT count(*)::int AS n FROM player_portraits").fetchone()["n"] \
        if _exists(conn, "player_portraits") else 0
    return About(
        loaded_at=loaded, venues=venues, portraits=portraits,
        formats=[Coverage(format=r["format"], matches=r["matches"], first_date=r["first_date"],
                          last_date=r["last_date"], players=players.get(r["format"], 0)) for r in rows],
    )


class Report(BaseModel):
    page: str = Field(max_length=160)
    kind: Literal["wrong_figure", "missing", "name", "photo", "other"]
    message: str = Field(min_length=10, max_length=1000)
    # Left empty by people; bots fill every field. A filled one is accepted and dropped.
    website: str = ""


def sender(request: Request) -> str:
    """A salted hash of the caller's address: enough to rate-limit, not to identify."""
    fwd = request.headers.get("x-forwarded-for", "")
    ip = fwd.split(",")[0].strip() or (request.client.host if request.client else "unknown")
    return hashlib.sha256(f"{settings.xi_secret}|{ip}".encode()).hexdigest()[:32]


@router.post("/reports", status_code=201)
def report(body: Report, request: Request, conn=Depends(get_conn)) -> dict[str, str]:
    if body.website:
        return {"status": "received"}
    if not PAGE.match(body.page):
        raise HTTPException(422, "Reports are for player and ground pages.")
    who = sender(request)
    recent = conn.execute(
        "SELECT count(*) FILTER (WHERE sender = %s AND created_at > now() - interval '1 hour') AS mine, "
        "count(*) FILTER (WHERE created_at > now() - interval '1 day') AS everyone FROM data_reports",
        (who,)).fetchone()
    if recent["mine"] >= PER_HOUR or recent["everyone"] >= PER_DAY_ALL:
        raise HTTPException(429, "Thanks, that's plenty for now. Try again in an hour.")
    conn.execute("INSERT INTO data_reports (page, kind, message, sender) VALUES (%s, %s, %s, %s)",
                 (body.page, body.kind, body.message.strip(), who))
    conn.commit()
    return {"status": "received"}
