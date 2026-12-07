"""Player of the match and of the series (sim/awards.py)."""

from gully_api.sim import Team, from_phase_rows, load_env, simulate_match
from gully_api.sim.awards import impact, player_of_match, player_of_series, series_stats

ROLES = ["BAT", "BAT", "WK", "BAT", "BAT", "AR", "AR", "BOWL", "BOWL", "BOWL", "BOWL"]


def bat(pid, name, runs, balls, how="caught"):
    return {"id": pid, "name": name, "runs": runs, "balls": balls, "fours": 0, "sixes": 0, "how_out": how}


def bowl(pid, name, overs, runs, wickets):
    return {"id": pid, "name": name, "overs": overs, "runs": runs, "wickets": wickets}


def match(winner, a_bat, a_bowl, b_bat, b_bowl, a_total=(160, "20", 6), b_total=(150, "20", 8)):
    return {
        "winner": winner,
        "innings": [
            {"batting": "A", "bowling": "B", "runs": a_total[0], "overs": a_total[1], "wickets": a_total[2],
             "batting_card": a_bat, "bowling_card": b_bowl},
            {"batting": "B", "bowling": "A", "runs": b_total[0], "overs": b_total[1], "wickets": b_total[2],
             "batting_card": b_bat, "bowling_card": a_bowl},
        ],
    }


def test_big_innings_on_the_winning_side_takes_the_award():
    m = match("A", [bat("a1", "Opener", 90, 50), bat("a2", "Two", 20, 25)], [bowl("a9", "Bowler", "4", 30, 2)],
              [bat("b1", "Rival", 60, 45)], [bowl("b9", "Quick", "4", 25, 2)])
    pom = player_of_match(m, is_test=False)
    assert pom["id"] == "a1" and pom["team"] == "A" and pom["figures"] == "90 (50)"


def test_outstanding_effort_in_defeat_can_still_win_it():
    m = match("A", [bat("a1", "Steady", 35, 30)], [bowl("a9", "Bowler", "4", 35, 1)],
              [bat("b1", "Lone hand", 110, 55, "not out")], [bowl("b9", "Quick", "4", 30, 1)])
    pom = player_of_match(m, is_test=False)
    assert pom["id"] == "b1" and pom["figures"] == "110* (55)"


def test_losing_side_is_discounted():
    m = match("A", [bat("a1", "X", 50, 40)], [], [bat("b1", "Y", 50, 40)], [])
    s = impact(m, is_test=False)
    assert s[("B", "b1")]["score"] < s[("A", "a1")]["score"]


def test_all_round_figures_and_wickets_count():
    m = match("A", [bat("a1", "All-rounder", 40, 30)], [bowl("a1", "All-rounder", "4", 20, 3)],
              [bat("b1", "Bat", 45, 40)], [bowl("b9", "Quick", "4", 30, 1)])
    pom = player_of_match(m, is_test=False)
    assert pom["id"] == "a1" and pom["figures"] == "40 (30) and 3/20"


def test_every_simulated_match_names_one_from_either_side():
    env = load_env("IPL_recent")
    a = Team("A", [from_phase_rows({"id": f"A{i}", "name": f"A {i}", "role": r}, [], env) for i, r in enumerate(ROLES)])
    b = Team("B", [from_phase_rows({"id": f"B{i}", "name": f"B {i}", "role": r}, [], env) for i, r in enumerate(ROLES)])
    results = [simulate_match(a, b, env, seed, commentary=False).to_dict() for seed in range(5)]
    ids = {p.id for p in a.players + b.players}
    for d in results:
        assert d["player_of_match"]["id"] in ids
    series = player_of_series(results, is_test=False)
    assert series["id"] in ids and series["matches"] == 5


def test_test_match_award():
    from gully_api.sim import simulate_test
    env = load_env("Test")
    a = Team("A", [from_phase_rows({"id": f"A{i}", "name": f"A {i}", "role": r}, [], env) for i, r in enumerate(ROLES)])
    b = Team("B", [from_phase_rows({"id": f"B{i}", "name": f"B {i}", "role": r}, [], env) for i, r in enumerate(ROLES)])
    d = simulate_test(a, b, env, 3, commentary=False).to_dict()
    assert d["player_of_match"]["id"].startswith(("A", "B"))


def test_series_stats_add_up_across_matches():
    m1 = match("A", [bat("a1", "Opener", 90, 50), bat("a2", "Two", 20, 25, "not out")],
               [bowl("a9", "Bowler", "4", 30, 2)],
               [bat("b1", "Rival", 40, 30)], [bowl("b9", "Quick", "4", 20, 3)])
    m2 = match("B", [bat("a1", "Opener", 10, 12), bat("a2", "Two", 55, 30, "not out")],
               [bowl("a9", "Bowler", "3.2", 25, 1)],
               [bat("b1", "Rival", 101, 60)], [bowl("b9", "Quick", "4", 41, 3)])
    s = series_stats([m1, m2])
    top = s["batting"][0]
    assert (top["name"], top["runs"], top["innings"], top["high"], top["hundreds"]) == ("Rival", 141, 2, "101", 1)
    two = next(p for p in s["batting"] if p["id"] == "a2")
    assert two["average"] is None and two["high"] == "55*" and two["fifties"] == 1   # never out
    assert s["batting"][1]["id"] == "a1" and s["batting"][1]["average"] == 50.0
    quick, bowler = s["bowling"]
    assert (quick["wickets"], quick["best"], quick["overs"], quick["economy"]) == (6, "3/20", "8", 7.62)
    assert (bowler["overs"], bowler["best"], bowler["matches"]) == ("7.2", "2/30", 2)


def test_series_stats_from_simulated_matches():
    env = load_env("IPL_recent")
    a = Team("A", [from_phase_rows({"id": f"A{i}", "name": f"A {i}", "role": r}, [], env) for i, r in enumerate(ROLES)])
    b = Team("B", [from_phase_rows({"id": f"B{i}", "name": f"B {i}", "role": r}, [], env) for i, r in enumerate(ROLES)])
    results = [simulate_match(a, b, env, seed, commentary=False).to_dict() for seed in range(5)]
    s = series_stats(results)
    assert len(s["batting"]) == 5 and len(s["bowling"]) == 5
    runs = [p["runs"] for p in s["batting"]]
    assert runs == sorted(runs, reverse=True)
    total = sum(b["runs"] for d in results for i in d["innings"] for b in i["batting_card"] if b["id"] == s["batting"][0]["id"])
    assert total == s["batting"][0]["runs"]


def test_series_stats_keep_a_player_on_both_sides_apart():
    m = match("A", [bat("x", "Same Man", 30, 20)], [bowl("x", "Same Man", "4", 20, 1)],
              [bat("x", "Same Man", 50, 40)], [bowl("x", "Same Man", "4", 35, 2)])
    s = series_stats([m])
    assert sorted((p["team"], p["runs"], p["innings"]) for p in s["batting"]) == [("A", 30, 1), ("B", 50, 1)]
    assert sorted((p["team"], p["wickets"]) for p in s["bowling"]) == [("A", 1), ("B", 2)]


def test_player_of_series_keeps_a_player_on_both_sides_apart():
    # Both XIs field "x": each side's figures stay with that side.
    m = match("A", [bat("x", "Same Man", 10, 12)], [bowl("x", "Same Man", "4", 40, 0)],
              [bat("x", "Same Man", 95, 50)], [bowl("x", "Same Man", "4", 18, 4)])
    s = impact(m, is_test=False)
    assert s[("A", "x")]["runs"] == 10 and s[("B", "x")]["runs"] == 95
    best = player_of_series([m, m], is_test=False)
    assert best["team"] == "B" and best["runs"] == 190 and best["wickets"] == 8
