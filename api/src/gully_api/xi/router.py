"""XI Builder endpoints.

A draft lives on the server (``/xi/drafts``): spins are revealed one at a time and
each pick or move is checked there, so the browser never sees a spin before it is
spun. Finished drafts become shareable challenges.
"""

from __future__ import annotations

import random
import re
import secrets
from datetime import date, datetime, timezone
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field

from ..db import get_conn
from ..sim import captaincy
from ..sim.awards import player_of_match, player_of_series, series_stats
from ..sim.rates import load_env
from . import service
from .draft import Draft, reel
from .service import FORMATS, DraftError

router = APIRouter(prefix="/xi", tags=["xi"])

XIFormat = Literal["Test", "ODI", "T20I", "IPL"]


def _today() -> date:
    return datetime.now(timezone.utc).date()


@router.get("/formats")
def formats() -> dict[str, Any]:
    """Formats with their eras, what a spin draws (nation or franchise), the opponent
    and the batting positions."""
    return {f: {"eras": list(s.eras), "unit": s.unit, "opponent": service.greats_name(f),
                "positions": service.SLOTS,
                "rules": {"keeper": "in the top six",
                          **({"overseas": f"at most {service.MAX_OVERSEAS_IPL}"} if f == "IPL" else {})}}
            for f, s in FORMATS.items()}


# ------------------------------------------------------------------ drafts

class NewDraft(BaseModel):
    format: XIFormat
    seed: int | None = Field(None, ge=0, lt=2**32, description="a shared draw; omit for a random one")
    daily: bool = False
    vs: str | None = Field(None, max_length=32, description="slug of a challenge to chase (same draw)")


class Pick(BaseModel):
    spin: int = Field(ge=1, le=11)
    player: str = Field(max_length=64)
    slot: int | None = Field(None, ge=1, le=11, description="omit to take the best legal slot")


class Captain(BaseModel):
    player: str | None = None        # one of your picks; None = let the engine choose


class BowlChoice(BaseModel):
    key: str = Field(pattern=r"^[12]:\d{1,2}$")     # "<innings>:<over>", the over being chosen for
    bowler: str = Field(min_length=1, max_length=40)  # a player id, "auto" (engine's pick) or "rest" (sim the rest)


class EntryName(BaseModel):
    name: str = Field(min_length=2, max_length=20, pattern=r"^[A-Za-z0-9 _.\-]+$")


class Move(BaseModel):
    src: int = Field(ge=1, le=11, alias="from")
    dst: int = Field(ge=1, le=11, alias="to")


def _load(conn, draft_id: str, lock: bool = False) -> dict:
    row = conn.execute("SELECT * FROM xi_drafts WHERE id = %s" + (" FOR UPDATE" if lock else ""),
                       (draft_id,)).fetchone()
    if row is None:
        raise HTTPException(404, "Draft not found")
    return row


def _draft(conn, row: dict) -> Draft:
    return Draft(row["format"], service.spins(conn, row["format"], row["seed"]), row["picks"], row["revealed"])


def _xi(d: Draft) -> tuple[list[str], list[int], list[int]]:
    """A finished draft as (player ids, batting slots, spin numbers 1-11)."""
    return [p["id"] for p in d.picks], [p["slot"] for p in d.picks], [p["spin"] + 1 for p in d.picks]


def _view(conn, row: dict) -> dict[str, Any]:
    picked = [p["id"] for p in row["picks"] if p]
    chosen = row.get("captain") if row.get("captain") in picked else None
    return {"id": row["id"], "format": row["format"], "seed": row["seed"],
            "daily": row["daily"].isoformat() if row["daily"] else None, "rival": row["rival"],
            "challenge": row["challenge"], "positions": service.SLOTS, "reel": reel(conn, row["format"]),
            # Captain: the one picked, else the best-rated captain so far (who leads if you don't choose).
            "captain": chosen, "captain_auto": captaincy.best(picked, row["format"]) if picked else None,
            **_draft(conn, row).view()}



# Write endpoints commit before responding: the pooled connection's own commit
# runs only after the response has gone out, so a quick follow-up request (spin
# right after creating a draft, the series page right after Play) could miss it.
def _save(conn, row: dict, **changes) -> dict:
    sets = ", ".join(f"{k} = %s" for k in changes)
    vals = [Jsonb(v) if k in ("picks", "bowling") else v for k, v in changes.items()]
    conn.execute(f"UPDATE xi_drafts SET {sets}, updated_at = now() WHERE id = %s", (*vals, row["id"]))
    return {**row, **changes}


def _editable(row: dict) -> None:
    if row["challenge"]:
        raise HTTPException(409, "This draft has been played. Start a new one.")


@router.post("/drafts")
def new_draft(req: NewDraft, conn=Depends(get_conn)) -> dict[str, Any]:
    """Start a draft: today's challenge, a shared draw (seed), or a random one.
    Nothing is revealed yet."""
    day = _today() if req.daily else None
    if req.daily:
        seed = service.daily_seed(req.format, day)
    else:
        seed = req.seed if req.seed is not None else random.randrange(2**32)
    rival = None
    if req.vs:
        r = conn.execute("SELECT format, seed FROM xi_challenges WHERE slug = %s", (req.vs,)).fetchone()
        if r and r["format"] == req.format and r["seed"] == seed:
            rival = req.vs
    service.spins(conn, req.format, seed)               # draw now, so the first spin is quick
    row = {"id": secrets.token_urlsafe(12), "format": req.format, "seed": seed, "daily": day,
           "rival": rival, "revealed": 0, "picks": [], "challenge": None}
    conn.execute("INSERT INTO xi_drafts (id, format, seed, daily, rival, revealed, picks) "
                 "VALUES (%s, %s, %s, %s, %s, %s, %s)",
                 (row["id"], req.format, seed, day, rival, 0, Jsonb(row["picks"])))
    conn.commit()
    return _view(conn, row)


@router.get("/drafts/{draft_id}")
def get_draft(draft_id: str, conn=Depends(get_conn)) -> dict[str, Any]:
    return _view(conn, _load(conn, draft_id))


@router.post("/drafts/{draft_id}/spin")
def spin(draft_id: str, conn=Depends(get_conn)) -> dict[str, Any]:
    """Reveal the next spin, locking the one before it. Refused if the spins left
    couldn't fill your XI without more players from the current one."""
    row = _load(conn, draft_id, lock=True)
    _editable(row)
    block = _draft(conn, row).spin_block()
    if block:
        raise HTTPException(409, block)
    row = _save(conn, row, revealed=row["revealed"] + 1)
    conn.commit()
    return _view(conn, row)


def _act(conn, draft_id: str, fn) -> dict[str, Any]:
    row = _load(conn, draft_id, lock=True)
    _editable(row)
    try:
        picks = fn(_draft(conn, row))
    except DraftError as e:
        raise HTTPException(422, str(e)) from e
    row = _save(conn, row, picks=picks)
    conn.commit()
    return _view(conn, row)


@router.post("/drafts/{draft_id}/pick")
def pick(draft_id: str, req: Pick, conn=Depends(get_conn)) -> dict[str, Any]:
    """Take a player from your latest spin (up to four from one spin)."""
    return _act(conn, draft_id, lambda d: d.pick(req.spin - 1, req.player, req.slot))


@router.delete("/drafts/{draft_id}/pick/{player_id}")
def unpick(draft_id: str, player_id: str, conn=Depends(get_conn)) -> dict[str, Any]:
    """Put back a player taken from your latest spin (earlier spins are locked)."""
    return _act(conn, draft_id, lambda d: d.remove(player_id))


@router.post("/drafts/{draft_id}/move")
def move(draft_id: str, req: Move, conn=Depends(get_conn)) -> dict[str, Any]:
    """Move a player to another batting position, swapping with whoever is there."""
    return _act(conn, draft_id, lambda d: d.move(req.src, req.dst))


@router.post("/drafts/{draft_id}/captain")
def set_captain(draft_id: str, req: Captain, conn=Depends(get_conn)) -> dict[str, Any]:
    """Name your captain (one of the players you've picked)."""
    row = _load(conn, draft_id, lock=True)
    _editable(row)
    if req.player and req.player not in [p["id"] for p in row["picks"] if p]:
        raise HTTPException(422, "Your captain has to be in your XI.")
    row = _save(conn, row, captain=req.player)
    conn.commit()
    return _view(conn, row)


def _live(conn, row: dict, n: int) -> dict[str, Any]:
    d = _draft(conn, row)
    if not d.status()["ready"]:
        raise HTTPException(422, "Your XI isn't complete yet.")
    picks, slots, spin_of = _xi(d)
    try:
        return service.live_match(conn, row["format"], row["seed"], picks, slots,
                                  row.get("captain") if row.get("captain") in picks else None,
                                  row.get("bowling"), n, spin_of=spin_of)
    except (service.LiveError, DraftError) as e:
        raise HTTPException(422, str(e)) from e


@router.get("/drafts/{draft_id}/live/{n}")
def live_match(draft_id: str, n: int, conn=Depends(get_conn)) -> dict[str, Any]:
    """Match ``n`` of the series you're captaining, as far as your bowling choices
    go: the match so far and who may bowl the next over, or the finished match."""
    row = _load(conn, draft_id)
    _editable(row)
    return _live(conn, row, n)


@router.post("/drafts/{draft_id}/live/{n}/bowl")
def live_bowl(draft_id: str, n: int, req: BowlChoice, conn=Depends(get_conn)) -> dict[str, Any]:
    """Choose who bowls the over the match is waiting on ("auto": let the engine
    choose this one; "rest": the engine picks for the rest of this match)."""
    row = _load(conn, draft_id, lock=True)
    _editable(row)
    state = _live(conn, row, n)
    if state["status"] != "bowl" or state["key"] != req.key:
        raise HTTPException(409, "That over has already been decided.")
    if req.bowler not in ("auto", "rest") and req.bowler not in {o["id"] for o in state["options"]}:
        raise HTTPException(422, "That player can't bowl this over.")
    bowling = dict(row.get("bowling") or {})
    match = dict(bowling.get(str(n)) or {})
    if req.bowler == "rest":
        match["rest"] = "auto"
    else:
        match[req.key] = req.bowler
    bowling[str(n)] = match
    row = _save(conn, row, bowling=bowling)
    conn.commit()
    return _live(conn, row, n)


@router.post("/drafts/{draft_id}/play")
def play(draft_id: str, conn=Depends(get_conn)) -> dict[str, Any]:
    """Play the drafted XI: five seeded matches against the Greats, saved under a
    share slug. Playing the same XI again returns the same slug."""
    row = _load(conn, draft_id, lock=True)
    if row["challenge"]:
        return {"slug": row["challenge"]}
    d = _draft(conn, row)
    if not d.status()["ready"]:
        raise HTTPException(422, "Your XI isn't complete yet.")
    picks, slots, spin_of = _xi(d)
    try:
        out = service.play_series(conn, row["format"], row["seed"], picks, slots,
                                  captain=row.get("captain") if row.get("captain") in picks else None,
                                  bowling=row.get("bowling") or None, spin_of=spin_of)
    except DraftError as e:
        raise HTTPException(422, str(e)) from e
    full = out.pop("_full")
    conn.execute(
        """INSERT INTO xi_challenges (slug, format, seed, daily, picks, xi, opponent, result, matches)
           VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s) ON CONFLICT (slug) DO NOTHING""",
        (out["slug"], row["format"], row["seed"], row["daily"],
         Jsonb({"ids": picks, "slots": slots, "spin_of": spin_of, "captain": out["captains"]["mine"]["id"]}),
         Jsonb(out["xi"]), out["opponent"], Jsonb({**out["result"], "captains": out["captains"]}),
         Jsonb(out["matches"])))
    for i, m in enumerate(full, start=1):
        conn.execute(
            "INSERT INTO sim_results (context, ref, match_no, match_json) VALUES ('xi', %s, %s, %s) "
            "ON CONFLICT (context, ref, match_no) DO NOTHING", (out["slug"], i, Jsonb(m)))
    if row["daily"]:
        t = out["result"]
        conn.execute(
            """INSERT INTO xi_daily_entries (draft_id, format, day, slug, won, lost, tied, drawn, points, run_diff)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s) ON CONFLICT (draft_id) DO NOTHING""",
            (row["id"], row["format"], row["daily"], out["slug"], t["won"], t["lost"], t["tied"], t["drawn"],
             2 * t["won"] + t["tied"] + t["drawn"], service.run_difference(out["matches"])))
    _save(conn, row, challenge=out["slug"])
    conn.commit()
    return {"slug": out["slug"], "rival": row["rival"]}


# ------------------------------------------------------------------ challenges

@router.get("/challenge/{slug}")
def challenge(slug: str, conn=Depends(get_conn)) -> dict[str, Any]:
    """A saved series. Its spins are not included: a friend replays the draw by
    starting a draft with the same seed."""
    row = conn.execute("SELECT * FROM xi_challenges WHERE slug = %s", (slug,)).fetchone()
    if row is None:
        raise HTTPException(404, "Challenge not found")
    row["daily"] = row["daily"].isoformat() if row["daily"] else None
    if isinstance(row["picks"], dict):   # {"ids", "slots", "captain"}; early challenges stored ids only
        row["captain"] = row["picks"].get("captain")
        row["spin_of"] = row["picks"].get("spin_of") or service.default_spins(len(row["picks"]["ids"]))
        row["picks"], row["slots"] = row["picks"]["ids"], row["picks"]["slots"]
    row["captains"] = (row["result"] or {}).get("captains")
    result = row["result"]
    if result is not None and "stats" not in result:
        # Saved before series stats existed: work them out from the saved matches
        # once and keep them. The awards are worked out again too, since older ones
        # merged a player who turned out for both sides.
        full = [r["match_json"] for r in conn.execute(
            "SELECT match_json FROM sim_results WHERE context = 'xi' AND ref = %s ORDER BY match_no", (slug,))]
        if full:
            is_test = load_env(full[0]["env"]).is_test
            for m, f in zip(row["matches"] or [], full):
                m["player_of_match"] = player_of_match(f, is_test)
            result["player_of_series"] = player_of_series(full, is_test)
            result["stats"] = series_stats(full)
            conn.execute("UPDATE xi_challenges SET result = %s, matches = %s WHERE slug = %s",
                         (Jsonb(result), Jsonb(row["matches"]), slug))
            conn.commit()
    return row


@router.get("/challenge/{slug}/match/{n}")
def challenge_match(slug: str, n: int, conn=Depends(get_conn)) -> dict[str, Any]:
    """One match in full: scorecards and ball-by-ball commentary."""
    row = conn.execute("SELECT match_json FROM sim_results WHERE context = 'xi' AND ref = %s AND match_no = %s",
                       (slug, n)).fetchone()
    if row is None:
        raise HTTPException(404, "Match not found")
    # Worked out on every read (it's quick) so older matches, whose saved award could
    # merge a player picked by both sides, agree with the series page.
    m = row["match_json"]
    m["player_of_match"] = player_of_match(m, load_env(m["env"]).is_test)
    return m


# ------------------------------------------------------------------ showcase

SHOWCASE_ENVS = ("IPL", "T20I")
SHOWCASE_SCAN = 300


def _closeness(margin: str) -> float | None:
    """How tight a finish was, smaller is closer: runs, or wickets weighed as ten runs
    each. None for ties, super overs and anything else."""
    m = re.match(r"won by (\d+) (run|wicket)", margin or "")
    if not m:
        return None
    n = int(m.group(1))
    return float(n) if m.group(2) == "run" else n * 10.0


@router.get("/showcase")
def showcase(conn=Depends(get_conn)) -> dict[str, Any]:
    """The last over of a recent close T20 finish played by the engine, ball by ball,
    with the chasing side's chance of winning after each ball: what the home page
    shows of the match engine. Real simulated matches only, nothing made up."""
    rows = conn.execute(
        "SELECT ref, match_no, match_json FROM sim_results WHERE context = 'xi' AND match_json->>'env' = ANY(%s) "
        "ORDER BY created_at DESC LIMIT %s", (list(SHOWCASE_ENVS), SHOWCASE_SCAN)).fetchall()
    best, best_score = None, None
    for r in rows:
        m = r["match_json"]
        score = _closeness(m.get("margin", ""))
        if score is None or len(m.get("win_prob") or []) != len(m.get("commentary") or []):
            continue
        if best_score is None or score < best_score:
            best, best_score = r, score
        if score <= 4:          # close enough: keep the most recent of these
            break
    if best is None:
        raise HTTPException(404, "No finished T20 match to show yet")
    m = best["match_json"]
    second = [(c, wp) for c, wp in zip(m["commentary"], m["win_prob"]) if c.get("inns") == 2]
    if not second:
        raise HTTPException(404, "No chase to show")
    last_over = second[-1][0]["ball"].split(".")[0]
    over = [(c, wp) for c, wp in second if c["ball"].split(".")[0] == last_over]
    before = second[len(second) - len(over) - 1][1][1] if len(second) > len(over) else 0.5
    inns = m["innings"]
    chasing = inns[1]["batting"]
    return {
        "slug": best["ref"], "match_no": best["match_no"], "env": m["env"],
        "batting_first": inns[0]["batting"], "chasing": chasing,
        "first_innings": f"{inns[0]['runs']}/{inns[0]['wickets']}", "target": inns[1].get("target"),
        "winner": m["winner"], "margin": m["margin"],
        # P(chasing side wins) before the over and after each ball of it
        "chase_before": round(1 - before, 4),
        "balls": [{"ball": c["ball"], "text": c["text"], "kind": c["kind"], "runs": c.get("runs", 0),
                   "score": c.get("score"), "chase_wins": round(1 - wp[1], 4)} for c, wp in over],
    }


# ------------------------------------------------------------------ daily leaderboard

BOARD_SIZE = 50


@router.get("/leaderboard/{fmt}")
def daily_board(fmt: XIFormat, day: date | None = None, draft: str | None = None,
                conn=Depends(get_conn)) -> dict[str, Any]:
    """The daily challenge leaderboard for one format and day (default today):
    the top 50 by points, then run difference, then who played first. ``draft``:
    your daily draft's id, to find your own entry wherever it ranks."""
    day = day or _today()
    ranked = """SELECT draft_id, slug, name, won, lost, tied, drawn, points, run_diff, created_at,
                       RANK() OVER (ORDER BY points DESC, run_diff DESC) AS rank
                FROM xi_daily_entries WHERE format = %s AND day = %s"""
    rows = conn.execute(f"{ranked} ORDER BY rank, created_at LIMIT %s", (fmt, day, BOARD_SIZE)).fetchall()
    total = conn.execute("SELECT count(*) AS n FROM xi_daily_entries WHERE format = %s AND day = %s",
                         (fmt, day)).fetchone()["n"]
    you = None
    if draft:
        you = conn.execute(f"SELECT * FROM ({ranked}) r WHERE draft_id = %s", (fmt, day, draft)).fetchone()

    def public(r: dict) -> dict:
        return {"rank": r["rank"], "name": r["name"], "slug": r["slug"], "won": r["won"], "lost": r["lost"],
                "tied": r["tied"], "drawn": r["drawn"], "points": r["points"], "run_diff": r["run_diff"],
                "you": bool(draft) and r["draft_id"] == draft}

    return {"format": fmt, "day": day.isoformat(), "today": _today().isoformat(), "total": total,
            "rows": [public(r) for r in rows], "you": public(you) if you else None}


@router.put("/leaderboard/entries/{draft_id}/name")
def name_entry(draft_id: str, req: EntryName, conn=Depends(get_conn)) -> dict[str, Any]:
    """Put a nickname on your daily entry (whoever holds the draft id can)."""
    name = " ".join(req.name.split())
    if len(name) < 2:
        raise HTTPException(422, "Pick a name of at least 2 characters.")
    row = conn.execute("UPDATE xi_daily_entries SET name = %s WHERE draft_id = %s RETURNING draft_id",
                       (name, draft_id)).fetchone()
    if row is None:
        raise HTTPException(404, "No daily entry for that draft.")
    conn.commit()
    return {"ok": True, "name": name}
