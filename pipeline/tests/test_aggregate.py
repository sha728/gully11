import duckdb
import pytest

from gully_pipeline.aggregate import build
from gully_pipeline.parse import write_parquet
from test_parse import MATCH


@pytest.fixture
def db(tmp_path):
    pq_dir = tmp_path / "pq"
    write_parquet([("1", MATCH)], pq_dir)
    people = tmp_path / "people.csv"
    people.write_text(
        "identifier,name,unique_name,key_cricinfo\n"
        "id_a,A Batter,A Batter,101\n"
        "id_b,B Runner,B Runner,102\n"
        "id_c,C Bowler,C Bowler,103\n"
    )
    db_path = tmp_path / "t.duckdb"
    counts = build(pq_dir, people, db_path)
    assert counts["players"] == 3
    con = duckdb.connect(str(db_path), read_only=True)
    yield con
    con.close()


def row(con, sql):
    cur = con.execute(sql)
    cols = [c[0] for c in cur.description]
    r = cur.fetchone()
    return dict(zip(cols, r)) if r else None


def test_formats_overlap(db):
    # A club T20 in the IPL counts toward both IPL and all-T20, nothing else.
    fmts = db.execute(
        "select list(format order by format) from player_format_stats where player_id='id_a'"
    ).fetchone()[0]
    assert fmts == ["IPL", "T20"]


def test_batting_stats(db):
    a = row(db, "select * from player_format_stats where player_id='id_a' and format='IPL'")
    # four, wide (not a ball faced), bowled
    assert (a["matches"], a["bat_innings"], a["runs"], a["balls_faced"]) == (1, 1, 4, 2)
    assert a["bat_avg"] == 4.0 and a["bat_sr"] == 200.0 and a["fours"] == 1
    assert a["not_outs"] == 0
    b = row(db, "select * from player_format_stats where player_id='id_b' and format='IPL'")
    assert (b["runs"], b["balls_faced"], b["not_outs"]) == (1, 1, 0)  # run out


def test_bowling_stats(db):
    c = row(db, "select * from player_format_stats where player_id='id_c' and format='IPL'")
    # 3 legal balls; 4 + 1 wide + 1 = 6 conceded; run out not credited
    assert (c["balls_bowled"], c["runs_conceded"], c["wickets"]) == (3, 6, 1)
    assert c["bowl_econ"] == 12.0 and c["best_bowling"] == "1/6"
    assert c["bat_innings"] == 0 and c["bat_avg"] is None


def test_phase_stats(db):
    a = row(db, "select * from player_phase_stats where player_id='id_a' and format='T20' "
                "and phase='PP' and role='bat'")
    assert (a["balls"], a["fours"], a["wickets"], a["dots"]) == (2, 1, 1, 1)
    assert a["four_pct"] == 0.5 and a["dismissal_rate"] == 0.5
    c = row(db, "select * from player_phase_stats where player_id='id_c' and format='T20' "
                "and phase='PP' and role='bowl'")
    assert (c["balls"], c["runs"], c["wide_balls"], c["wickets"]) == (2, 5, 1, 1)
    death = row(db, "select * from player_phase_stats where player_id='id_b' and phase='death' "
                    "and format='T20' and role='bat'")
    assert death["wickets"] == 1 and death["ones"] == 1


def test_players(db):
    p = row(db, "select * from players where id='id_c'")
    assert p["name"] == "C Bowler" and p["cricinfo_id"] == "103"
    assert p["role"] == "BOWL" and p["capped"] is False and p["country"] is None
    assert (p["era_start"], p["era_end"], p["source"]) == (2024, 2024, "cricsheet")
    assert row(db, "select role from players where id='id_a'")["role"] == "BAT"


def test_venues_dismissals_and_venue_splits(db):
    v = row(db, "select * from venues")
    assert (v["id"], v["name"], v["city"], v["matches"]) == ("wankhede-stadium", "Wankhede Stadium", "Mumbai", 1)
    s = row(db, "select * from venue_format_stats where format = 'IPL'")
    assert (s["matches"], s["highest_total"]) == (1, 6)
    assert s["chasing_win_pct"] == 0.0  # fixture has no second innings: no chasing side to credit
    kinds = dict(db.execute("select kind, n from player_dismissals where player_id='id_a' "
                            "and format='IPL'").fetchall())
    assert kinds == {"bowled": 1}
    pv = row(db, "select * from player_venue_stats where player_id='id_c' and format='IPL'")
    assert (pv["venue_id"], pv["wickets"], pv["runs_conceded"], pv["bat_innings"]) == \
        ("wankhede-stadium", 1, 6, 0)


def test_venue_aliases_merge_renamed_grounds():
    from gully_pipeline.aggregate import VENUE_ALIASES, venues_sql
    sql = venues_sql()
    assert all(f"WHEN '{a}' THEN '{b}'" in sql for a, b in VENUE_ALIASES.items())


def test_form_weights_by_recency(tmp_path):
    """Same match played in 2024 and 2022: as of 2025 the 2022 copy weighs
    0.5 ** (2 / half_life); as of 2024 only the 2022 copy exists (no look-ahead)."""
    old = {**MATCH, "info": {**MATCH["info"], "dates": ["2022-04-01"], "season": 2022}}
    write_parquet([("1", MATCH), ("2", old)], tmp_path / "pq")
    people = tmp_path / "people.csv"
    people.write_text("identifier,name,unique_name,key_cricinfo\n"
                      "id_a,A Batter,A Batter,1\nid_b,B Runner,B Runner,2\nid_c,C Bowler,C Bowler,3\n")
    build(tmp_path / "pq", people, tmp_path / "t.duckdb")
    with duckdb.connect(str(tmp_path / "t.duckdb"), read_only=True) as con:
        def balls(as_of, h):
            return con.execute(
                "SELECT balls, exp_fours FROM player_phase_form WHERE pid='id_a' AND format='IPL' "
                "AND phase='PP' AND role='bat' AND as_of=? AND half_life=?", [as_of, h]).fetchone()
        assert balls(2025, 0)[0] == pytest.approx(4)          # career: 2 + 2 balls
        assert balls(2025, 2)[0] == pytest.approx(2 + 0.5 * 2)
        assert balls(2025, 1)[0] == pytest.approx(2 + 0.25 * 2)
        assert balls(2024, 2)[0] == pytest.approx(2 ** 0.5)   # only 2022, one year back
        # expected counts are weighted the same way as observed ones
        b0, e0 = balls(2025, 0)
        b2, e2 = balls(2025, 2)
        assert e2 / b2 == pytest.approx(e0 / b0)


def test_league_strength_links_leagues_through_shared_players():
    """A star who is average in the IPL but doubles the six rate in a weaker league
    is the only link: that league's six-hitting must come out ~2x easier, and
    the league-only batter there must rate below IPL average."""
    from gully_pipeline.aggregate import league_strength

    con = duckdb.connect()
    cols = "pid VARCHAR, format VARCHAR, ctx VARCHAR, yr INT, phase VARCHAR, balls DOUBLE, " \
           "wickets DOUBLE, dots DOUBLE, ones DOUBLE, twos DOUBLE, threes DOUBLE, fours DOUBLE, " \
           "sixes DOUBLE"
    con.execute(f"CREATE TEMP TABLE pc_bat ({cols})")
    con.execute(f"CREATE TEMP TABLE pc_bowl ({cols}, wide_balls DOUBLE, noball_balls DOUBLE)")
    ctx_cols = cols.replace("pid VARCHAR, ", "")
    con.execute(f"CREATE TEMP TABLE ctx_bat ({ctx_cols})")
    con.execute(f"CREATE TEMP TABLE ctx_bowl ({ctx_cols}, wide_balls DOUBLE, noball_balls DOUBLE)")

    def bat(pid, ctx, balls, sixes):
        w, ones, fours = 0.05 * balls, 0.3 * balls, 0.1 * balls
        dots = balls - ones - fours - sixes          # dots include wicket balls
        con.execute("INSERT INTO pc_bat VALUES (?, 'T20', ?, 2024, 'PP', ?, ?, ?, ?, 0, 0, ?, ?)",
                    [pid, ctx, balls, w, dots, ones, fours, sixes])

    bat("star", "Indian Premier League", 10000, 1000)   # 10%: exactly IPL average
    bat("ipl_only", "Indian Premier League", 90000, 9000)
    bat("star", "Weak League", 10000, 2000)             # 20% in the weak league
    bat("weak_only", "Weak League", 90000, 8000)        # league average stays 10%
    con.execute("""INSERT INTO ctx_bat SELECT format, ctx, yr, phase, sum(balls), sum(wickets),
                   sum(dots), sum(ones), sum(twos), sum(threes), sum(fours), sum(sixes)
                   FROM pc_bat GROUP BY ALL""")
    league_strength(con)
    s = dict(con.execute("SELECT ctx, strength FROM league_strength "
                         "WHERE role = 'bat' AND cat = 'sixes'").fetchall())
    assert s["Indian Premier League"] == pytest.approx(1.0)
    assert 1.5 < s["Weak League"] < 2.1
    r = dict(con.execute("SELECT pid, r FROM ls_r WHERE role = 'bat' AND cat = 'sixes'").fetchall())
    assert r["weak_only"] < 0.75 < r["ipl_only"]


def test_season_stats(db):
    s = row(db, "select * from player_season_stats where player_id='id_a' and format='IPL'")
    assert s["season"] == "2024" and s["runs"] == 4


def test_batter_v_bowler(tmp_path, monkeypatch):
    from gully_pipeline import aggregate
    monkeypatch.setattr(aggregate, "H2H_MIN_BALLS", 1)   # the fixture match is a few balls long
    pq_dir = tmp_path / "pq"
    write_parquet([("1", MATCH)], pq_dir)
    people = tmp_path / "people.csv"
    people.write_text("identifier,name,unique_name,key_cricinfo\n"
                      "id_a,A Batter,A Batter,101\nid_b,B Runner,B Runner,102\nid_c,C Bowler,C Bowler,103\n")
    db_path = tmp_path / "t.duckdb"
    aggregate.build(pq_dir, people, db_path)
    with duckdb.connect(str(db_path), read_only=True) as con:
        a = row(con, "select * from player_h2h where batter_id='id_a' and bowler_id='id_c' and format='IPL'")
        # four, wide (not a ball faced), bowled: 2 balls, 4 runs, out once, one dot
        assert (a["balls"], a["runs"], a["outs"], a["dots"], a["fours"], a["matches"]) == (2, 4, 1, 1, 1, 1)
        b = row(con, "select * from player_h2h where batter_id='id_b' and bowler_id='id_c' and format='IPL'")
        assert (b["balls"], b["runs"], b["outs"]) == (1, 1, 0)                # run out: not the bowler's
        # The same pairs appear under all T20 cricket too, never twice in one format.
        assert con.execute("select count(*) from player_h2h where format='T20'").fetchone()[0] == 2
        assert con.execute("select count(*), count(distinct (batter_id, bowler_id, format)) from player_h2h"
                           ).fetchone() == (4, 4)


def test_batter_v_bowler_drops_tiny_samples(db):
    # Below an over's worth of balls between them, a pair isn't kept.
    assert db.execute("select count(*) from player_h2h").fetchone()[0] == 0


def test_womens_matches_get_womens_formats(tmp_path):
    women = {**MATCH, "info": {**MATCH["info"], "gender": "female",
                               "event": {"name": "Women's Premier League"}}}
    intl = {**MATCH, "info": {**MATCH["info"], "gender": "female", "team_type": "international",
                              "event": {"name": "ICC Women's T20 World Cup"}}}
    pq_dir = tmp_path / "pq"
    write_parquet([("1", MATCH), ("2", women), ("3", intl)], pq_dir, gender=None)
    people = tmp_path / "people.csv"
    people.write_text("identifier,name,unique_name,key_cricinfo\n"
                      "id_a,A Batter,A Batter,101\nid_b,B Runner,B Runner,102\nid_c,C Bowler,C Bowler,103\n")
    db_path = tmp_path / "t.duckdb"
    build(pq_dir, people, db_path)
    with duckdb.connect(str(db_path), read_only=True) as con:
        fmts = dict(con.execute("select match_id, list(format order by format) from match_formats group by 1").fetchall())
        assert fmts["1"] == ["IPL", "T20"]                 # men's, as before
        assert fmts["2"] == ["W-T20", "WPL"]               # a WPL match: never IPL or T20
        assert fmts["3"] == ["W-T20", "W-T20I"]
        # Men's numbers are unchanged by women's matches in the data.
        a = row(con, "select * from player_format_stats where player_id='id_a' and format='IPL'")
        assert (a["matches"], a["runs"], a["balls_faced"]) == (1, 4, 2)
        w = row(con, "select * from player_format_stats where player_id='id_a' and format='WPL'")
        assert (w["matches"], w["runs"]) == (1, 4)
