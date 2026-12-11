"""Game-state model for limited-overs cricket: expected runs and win probability.

Used only for two player stats, Impact and Wins added (player pages and Compare). It
plays no part in the match simulator.

Families, each fitted on its own: T20 (men's, all T20 cricket), ODI, W-T20 and W-ODI.
Matches left out: Tests, The Hundred (100 balls, filed as T20 in the data), anything
not scheduled at 20 or 50 overs, and rain-affected matches decided by DLS.

1. Par: the average first-innings total in that competition and season (internationals:
   that family and year), shrunk toward the family's average for the year when the
   competition has few matches. Scoring in IPL 2025 isn't scoring in IPL 2010.

2. Resources, R(balls left, wickets down): the share of par a team still has to come,
   from first innings only (chases stop at the target, so they'd understate it).
   Empirical cell means, pooled over nearby balls when a cell is thin, then made
   monotone: more balls never means fewer runs, more wickets never means more.
   Expected runs to come = R x par.

3. Win probability for the batting side, a logistic fit on real results:
     first innings  d = ln(projected total / par)        projected = runs + R x par
     chase          x = ln(runs needed / expected to come)
   each with u = the share of resources used, so the same gap matters more late on:
     logit p = a + b*f + c*f*u + e*u
   In a chase, reaching the target is a win, running out of balls or wickets short of
   it a loss, and finishing level a tie (half).

4. Every ball changes the batting side's projected runs (Impact: runs scored plus the
   change in runs still to come) and its win probability (Wins added). The batter on
   strike gets the change, the bowler the opposite. A wide's change goes to the bowler
   alone; a non-striker run out goes to the batter who was out.
"""

from __future__ import annotations

import math

FAMILIES = {"T20": 120, "ODI": 300, "W-T20": 120, "W-ODI": 300}   # family -> balls per innings
PAR_SHRINK = 8          # matches' worth of weight for the family-year average
POOL_MIN = 60           # balls a resource cell needs before it stands on its own
NOT_WICKETS = "('retired hurt', 'retired not out')"


STATE_SQL = f"""
-- Matches the model covers, once per family (an IPL match is also a T20 match).
CREATE OR REPLACE TEMP TABLE gs_match AS
SELECT f.match_id, f.format AS fam,
       CASE WHEN f.format IN ('T20', 'W-T20') THEN 120 ELSE 300 END AS max_balls,
       year(m.start_date) AS yr,
       CASE WHEN m.team_type = 'international' THEN f.format || ' internationals ' || year(m.start_date)
            ELSE coalesce(m.event_name, 'other') || ' ' || m.season END AS comp,
       m.winner, m.result
FROM match_formats f JOIN m USING (match_id)
WHERE f.format IN ('T20', 'ODI', 'W-T20', 'W-ODI')
  AND m.method IS NULL
  AND m.overs = CASE WHEN f.format IN ('T20', 'W-T20') THEN 20 ELSE 50 END
  AND coalesce(m.event_name, '') NOT ILIKE '%hundred%'
  AND coalesce(m.result, 'win') <> 'no result';

-- Each ball with the state before it.
CREATE OR REPLACE TEMP TABLE gs_ball AS
WITH b AS (
    SELECT g.fam, g.max_balls, d.match_id, d.innings, d.over, d.ball_in_over,
           d.batting_team, d.batter_id, d.non_striker_id, d.bowler_id, d.player_out_id,
           d.runs_total, d.wides, d.is_legal::INTEGER AS legal,
           CASE WHEN d.is_wicket AND d.wicket_kind NOT IN {NOT_WICKETS}
                THEN greatest(coalesce(d.wicket_count, 1), 1) ELSE 0 END AS wk
    FROM d JOIN gs_match g USING (match_id)
    WHERE d.innings IN (1, 2)
)
SELECT *,
       coalesce(sum(runs_total) OVER w, 0) AS runs0,
       least(coalesce(sum(wk) OVER w, 0), 10) AS wk0,
       least(coalesce(sum(legal) OVER w, 0), max_balls) AS legal0
FROM b
WINDOW w AS (PARTITION BY match_id, innings ORDER BY over, ball_in_over
             ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING);

-- First-innings totals, the chase target and who batted first.
CREATE OR REPLACE TEMP TABLE gs_inn AS
SELECT g.match_id, g.fam, g.yr, g.comp, g.winner, g.result,
       sum(b.runs_total) FILTER (WHERE b.innings = 1) AS total1,
       any_value(b.batting_team) FILTER (WHERE b.innings = 1) AS bat_first
FROM gs_match g JOIN gs_ball b USING (match_id, fam)
GROUP BY ALL;

-- Par for each match: its competition-season average, shrunk to the family-year one.
CREATE OR REPLACE TEMP TABLE gs_par AS
WITH c AS (SELECT fam, comp, avg(total1) AS mean, count(*) AS n FROM gs_inn GROUP BY ALL),
     y AS (SELECT fam, yr, avg(total1) AS mean FROM gs_inn GROUP BY ALL)
SELECT i.match_id, i.fam,
       (c.n * c.mean + {PAR_SHRINK} * y.mean) / (c.n + {PAR_SHRINK}) AS par
FROM gs_inn i JOIN c USING (fam, comp) JOIN y USING (fam, yr);
"""

# Cell means for the resource table: first innings, share of par still to come.
RESOURCE_CELLS_SQL = """
SELECT b.fam, b.max_balls - b.legal0 AS balls_left, b.wk0 AS wk,
       sum((i.total1 - b.runs0) / p.par) AS s, count(*) AS n
FROM gs_ball b JOIN gs_inn i USING (match_id, fam) JOIN gs_par p USING (match_id, fam)
WHERE b.innings = 1
GROUP BY ALL
"""


def resource_table(cells: list[tuple]) -> list[tuple[str, int, int, float]]:
    """Smoothed, monotone R for every (family, balls left, wickets down)."""
    by: dict[str, dict[tuple[int, int], tuple[float, int]]] = {}
    for fam, bl, wk, s, n in cells:
        by.setdefault(fam, {})[(int(bl), int(wk))] = (float(s), int(n))
    out = []
    for fam, max_balls in FAMILIES.items():
        got = by.get(fam, {})
        grid = [[0.0] * 11 for _ in range(max_balls + 1)]
        for w in range(10):
            for bl in range(1, max_balls + 1):
                # Widen the window of balls until it holds enough deliveries.
                s = n = 0.0
                for h in range(0, 61):
                    for b2 in {bl - h, bl + h}:
                        if 1 <= b2 <= max_balls and (b2, w) in got:
                            cs, cn = got[(b2, w)]
                            s, n = s + cs, n + cn
                    if n >= POOL_MIN:
                        break
                grid[bl][w] = s / n if n else 0.0
        # Monotone: more balls never fewer runs; more wickets never more.
        for w in range(10):
            for bl in range(1, max_balls + 1):
                grid[bl][w] = max(grid[bl][w], grid[bl - 1][w])
        for bl in range(max_balls + 1):
            for w in range(1, 11):
                grid[bl][w] = min(grid[bl][w], grid[bl][w - 1])
        for bl in range(max_balls + 1):
            for w in range(11):
                out.append((fam, bl, w, 0.0 if w == 10 or bl == 0 else round(grid[bl][w], 5)))
    return out


# Grouped rows for the two win-probability fits: (family, feature, u, wins, n).
FIT_ROWS_SQL = """
WITH s AS (
    SELECT b.fam, b.innings, b.runs0, p.par, i.total1, i.bat_first, i.winner, i.result, b.batting_team,
           r.r AS res, r0.r AS res0
    FROM gs_ball b
    JOIN gs_inn i USING (match_id, fam) JOIN gs_par p USING (match_id, fam)
    JOIN gs_res r ON r.fam = b.fam AND r.balls_left = b.max_balls - b.legal0 AND r.wk = b.wk0
    JOIN gs_res r0 ON r0.fam = b.fam AND r0.balls_left = b.max_balls AND r0.wk = 0
    WHERE r.r > 0
),
f AS (
    SELECT fam, innings,
           CASE WHEN innings = 1 THEN ln((runs0 + res * par) / par)
                ELSE ln((total1 + 1 - runs0) / greatest(res * par, 1)) END AS f,
           1 - res / res0 AS u,
           CASE WHEN result = 'tie' THEN 0.5 WHEN winner = batting_team THEN 1.0 ELSE 0.0 END AS won
    FROM s
    WHERE innings = 1 OR total1 + 1 - runs0 > 0
)
SELECT fam, innings, round(f / 0.05) * 0.05 AS f, round(u / 0.05) * 0.05 AS u, sum(won) AS wins, count(*) AS n
FROM f GROUP BY ALL
"""


def fit_logistic(rows: list[tuple[float, float, float, float]], iters: int = 50) -> list[float]:
    """Grouped-binomial logistic fit of logit p = a + b f + c f u + e u by Newton's method.
    rows: (f, u, wins, n)."""
    beta = [0.0, -1.0, 0.0, 0.0]
    for _ in range(iters):
        g = [0.0] * 4
        h = [[0.0] * 4 for _ in range(4)]
        for f, u, wins, n in rows:
            x = (1.0, f, f * u, u)
            z = sum(bi * xi for bi, xi in zip(beta, x))
            p = 1.0 / (1.0 + math.exp(-max(min(z, 30), -30)))
            for i in range(4):
                g[i] += (wins - n * p) * x[i]
                for j in range(4):
                    h[i][j] += n * p * (1 - p) * x[i] * x[j]
        step = _solve(h, g)
        beta = [b + s for b, s in zip(beta, step)]
        if max(abs(s) for s in step) < 1e-7:
            break
    return beta


def _solve(a: list[list[float]], b: list[float]) -> list[float]:
    """Gaussian elimination with partial pivoting (4x4, ridge-stabilised)."""
    n = len(b)
    m = [row[:] + [b[i]] for i, row in enumerate(a)]
    for i in range(n):
        m[i][i] += 1e-9
    for c in range(n):
        p = max(range(c, n), key=lambda r: abs(m[r][c]))
        m[c], m[p] = m[p], m[c]
        for r in range(n):
            if r != c and m[c][c]:
                k = m[r][c] / m[c][c]
                m[r] = [x - k * y for x, y in zip(m[r], m[c])]
    return [m[i][n] / m[i][i] if m[i][i] else 0.0 for i in range(n)]


def _wp_sql(beta: dict[tuple[str, int], list[float]], inn: int, f: str, u: str) -> str:
    cases = " ".join(
        f"WHEN fam = '{fam}' THEN {bb[0]!r} + {bb[1]!r} * ({f}) + {bb[2]!r} * ({f}) * ({u}) + {bb[3]!r} * ({u})"
        for (fam, i), bb in beta.items() if i == inn)
    return f"1 / (1 + exp(-(CASE {cases} END)))"


def credit_sql(beta: dict[tuple[str, int], list[float]]) -> str:
    """Per-ball Impact and Wins added, then per player per match."""
    # Win probability of the batting side from a state, both innings.
    def wp(runs: str, res: str) -> str:
        u = f"1 - {res} / r0"
        first = _wp_sql(beta, 1, f"ln(({runs} + {res} * par) / par)", u)
        chase = _wp_sql(beta, 2, f"ln((total1 + 1 - {runs}) / greatest({res} * par, 1))", u)
        return f"CASE WHEN innings = 1 THEN {first} ELSE {chase} END"

    return f"""
CREATE OR REPLACE TEMP TABLE gs_delta AS
WITH s AS (
    SELECT b.*, p.par, i.total1, i.result,
           ra.r AS res0, rb.r AS res1, r0.r AS r0,
           b.runs0 + b.runs_total AS runs1,
           least(b.wk0 + b.wk, 10) AS wk1,
           least(b.legal0 + b.legal, b.max_balls) AS legal1
    FROM gs_ball b
    JOIN gs_inn i USING (match_id, fam) JOIN gs_par p USING (match_id, fam)
    JOIN gs_res ra ON ra.fam = b.fam AND ra.balls_left = b.max_balls - b.legal0 AND ra.wk = b.wk0
    JOIN gs_res rb ON rb.fam = b.fam AND rb.balls_left = b.max_balls - least(b.legal0 + b.legal, b.max_balls)
                  AND rb.wk = least(b.wk0 + b.wk, 10)
    JOIN gs_res r0 ON r0.fam = b.fam AND r0.balls_left = b.max_balls AND r0.wk = 0
),
w AS (
    SELECT *,
           -- before the ball
           CASE WHEN innings = 2 AND total1 + 1 - runs0 <= 0 THEN 1.0
                ELSE {{wp_before}} END AS wp0,
           -- after it: a chase can be won, lost or tied outright
           CASE WHEN innings = 2 AND total1 + 1 - runs1 <= 0 THEN 1.0
                WHEN innings = 2 AND (legal1 >= max_balls OR wk1 >= 10) AND total1 - runs1 = 0 THEN 0.5
                WHEN innings = 2 AND (legal1 >= max_balls OR wk1 >= 10) THEN 0.0
                ELSE {{wp_after}} END AS wp1
    FROM s
)
SELECT fam, match_id, innings, over, ball_in_over, batter_id, non_striker_id, bowler_id, player_out_id, wides, legal,
       runs_total + (res1 - res0) * par AS d_runs,
       wp1 - wp0 AS d_wp, wp0, wp1, batting_team,
       CASE WHEN wides > 0 THEN NULL
            WHEN player_out_id IS NOT NULL AND player_out_id = non_striker_id THEN non_striker_id
            ELSE batter_id END AS credited
FROM w;

-- Per player per match (all formats of a match share it; joined on later).
CREATE OR REPLACE TEMP TABLE imp_match AS
WITH bat AS (
    SELECT match_id, credited AS pid, sum(d_wp) AS bat_wpa, sum(d_runs) AS bat_impact,
           count(*) FILTER (WHERE wides = 0 AND credited = batter_id) AS bat_balls
    FROM gs_delta WHERE credited IS NOT NULL GROUP BY ALL
),
inns AS (   -- innings batted in covered matches, facing or not
    SELECT DISTINCT match_id, innings, pid FROM (
        SELECT match_id, innings, batter_id AS pid FROM gs_delta
        UNION ALL SELECT match_id, innings, non_striker_id FROM gs_delta)
    WHERE pid IS NOT NULL
),
inn AS (SELECT match_id, pid, count(*) AS bat_inns FROM inns GROUP BY ALL),
bowl AS (
    SELECT match_id, bowler_id AS pid, -sum(d_wp) AS bowl_wpa, sum(d_runs) AS bowl_impact,
           sum(legal) AS bowl_balls
    FROM gs_delta WHERE bowler_id IS NOT NULL GROUP BY ALL
)
SELECT match_id, pid,
       coalesce(bat.bat_wpa, 0) AS bat_wpa, coalesce(bat.bat_impact, 0) AS bat_impact,
       coalesce(bat.bat_balls, 0) AS bat_balls, coalesce(inn.bat_inns, 0) AS bat_inns,
       coalesce(bowl.bowl_wpa, 0) AS bowl_wpa, coalesce(bowl.bowl_impact, 0) AS bowl_impact,
       coalesce(bowl.bowl_balls, 0) AS bowl_balls
FROM bat FULL JOIN inn USING (match_id, pid) FULL JOIN bowl USING (match_id, pid);

-- Every format a match counts in (an IPL match is 'IPL' and 'T20').
CREATE OR REPLACE TEMP TABLE imp_inn AS
SELECT f.format, f.season, i.*
FROM imp_match i JOIN match_formats f USING (match_id);
""".replace("{wp_before}", wp("runs0", "res0")).replace("{wp_after}", wp("runs1", "res1"))


EMPTY_SQL = """
CREATE OR REPLACE TEMP TABLE imp_inn (format VARCHAR, season VARCHAR, match_id VARCHAR, pid VARCHAR,
    bat_wpa DOUBLE, bat_impact DOUBLE, bat_balls BIGINT, bat_inns BIGINT,
    bowl_wpa DOUBLE, bowl_impact DOUBLE, bowl_balls BIGINT);
"""


def build_impact(con) -> dict:
    """Fit the model and leave per-player, per-match credits in temp table imp_inn."""
    con.execute(STATE_SQL)
    if not con.execute("SELECT count(*) FROM gs_inn").fetchone()[0]:
        con.execute(EMPTY_SQL)
        return {}
    res = resource_table(con.execute(RESOURCE_CELLS_SQL).fetchall())
    con.execute("CREATE OR REPLACE TEMP TABLE gs_res (fam VARCHAR, balls_left INTEGER, wk INTEGER, r DOUBLE)")
    con.executemany("INSERT INTO gs_res VALUES (?, ?, ?, ?)", res)
    rows = con.execute(FIT_ROWS_SQL).fetchall()
    beta: dict[tuple[str, int], list[float]] = {}
    for fam in FAMILIES:
        for inn in (1, 2):
            sub = [(float(f), float(u), float(w), float(n)) for fm, i, f, u, w, n in rows
                   if fm == fam and i == inn and f is not None]
            if sub:
                beta[(fam, inn)] = fit_logistic(sub)
    # A family with no data at all still needs an entry for the SQL CASE.
    for fam in FAMILIES:
        for inn in (1, 2):
            beta.setdefault((fam, inn), [0.0, 0.0, 0.0, 0.0])
    con.execute(credit_sql(beta))
    return {f"{fam} inn{inn}": [round(x, 3) for x in b] for (fam, inn), b in beta.items()}
