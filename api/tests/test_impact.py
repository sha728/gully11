"""IPL Impact Player: the sub replaces one of the XI at the start or the innings break."""

from gully_api.sim import Team, from_phase_rows, load_env, simulate_match
from gully_api.sim.engine import impact_plan

ROLES = ["BAT", "BAT", "WK", "BAT", "BAT", "AR", "AR", "BOWL", "BOWL", "BOWL", "BOWL"]
ENV = load_env("IPL_recent")


def side(name, sub_role=None, **kw):
    players = [from_phase_rows({"id": f"{name}{i}", "name": f"{name} {i}", "role": r}, [], ENV) for i, r in enumerate(ROLES)]
    impact = [from_phase_rows({"id": f"{name}S", "name": f"{name} Sub", "role": sub_role}, [], ENV)] if sub_role else []
    return Team(name, players, impact=impact, **kw)


def cards(d, team):
    """(ids who batted or could bat, ids who bowled) per innings for ``team``."""
    out = []
    for inn in d["innings"]:
        bat = {b["id"] for b in inn["batting_card"]} if inn["batting"] == team else set()
        bowl = {b["id"] for b in inn["bowling_card"]} if inn["bowling"] == team else set()
        out.append((bat, bowl))
    return out


def test_chosen_sub_replaces_the_chosen_player_at_the_break():
    a = side("A", "BAT", impact_out="A10", impact_when="break")
    b = side("B")
    for seed in range(4):
        d = simulate_match(a, b, ENV, seed, commentary=False).to_dict()
        rec = d["impact"][0]
        assert (rec["team"], rec["in"], rec["out"], rec["when"], rec["from_innings"]) == ("A", "AS", "A10", "break", 2)
        first, second = cards(d, "A")
        assert "AS" not in first[0] | first[1]                 # not on before the break
        assert "A10" not in second[0] | second[1]              # replaced: no further part
        if d["innings"][1]["batting"] == "A":                  # batting second: he bats
            assert "AS" in second[0]


def test_from_the_start_the_replaced_player_never_plays():
    a = side("A", "BOWL", impact_out="A0", impact_when="start")
    d = simulate_match(a, side("B"), ENV, 3, commentary=False).to_dict()
    for bat, bowl in cards(d, "A"):
        assert "A0" not in bat | bowl
    bat = next(inn for inn in d["innings"] if inn["batting"] == "A")["batting_card"]
    assert bat[-1]["id"] == "AS"                                # a bowling sub bats last


def test_auto_uses_the_sub_in_the_innings_that_needs_him():
    a = side("A", "BOWL")
    plan_first = impact_plan(a, bats_first=True)
    assert plan_first["record"]["in"] == "AS" and plan_first["record"]["when"] == "break"
    assert "AS" not in {p.id for p in plan_first["sides"][1].players}
    assert "AS" in {p.id for p in plan_first["sides"][2].players}
    # Bowling first: he's named in the XI and the batter he replaced comes on at the break.
    plan_second = impact_plan(a, bats_first=False)
    rec = plan_second["record"]
    assert rec["out"] == "AS" and rec["when"] == "break"
    assert "AS" in {p.id for p in plan_second["sides"][1].players}
    assert {p.id for p in plan_second["sides"][2].players} == {p.id for p in a.players}


def test_no_sub_no_change():
    d = simulate_match(side("A"), side("B"), ENV, 1, commentary=False).to_dict()
    assert d["impact"] == []


def test_engine_picks_from_five_named_subs_by_the_toss():
    subs = [from_phase_rows({"id": f"S{i}", "name": f"Sub {i}", "role": r}, [], ENV)
            for i, r in enumerate(["BAT", "BOWL", "WK", "BOWL", "BAT"])]
    a = Team("A", side("A").players, impact=subs)
    batting_first = impact_plan(a, bats_first=True)["record"]
    bowling_first = impact_plan(a, bats_first=False)["record"]
    # Batting first: a bowler comes on at the break for the second innings.
    assert batting_first["in"] in {"S1", "S3"} and batting_first["when"] == "break"
    # Bowling first: a batter comes on at the break for the chase.
    assert bowling_first["in"] in {"S0", "S2", "S4"} and bowling_first["when"] == "break"
    # A chosen sub is used whatever the toss: a batter on a side batting first bats
    # (named in the XI), and the bowler he kept out comes on at the break.
    chosen = impact_plan(Team("A", side("A").players, impact=subs, impact_pick="S4"), bats_first=True)
    assert "S4" in {p.id for p in chosen["sides"][1].players}
    assert chosen["record"]["out"] == "S4" and chosen["record"]["when"] == "break"


def test_lineup_names_up_to_five_subs_from_the_bench():
    import pytest

    from gully_api.season import lineup
    players = {f"P{i}": {"id": f"P{i}", "role": r, "overseas": False}
               for i, r in enumerate(ROLES + ["BAT", "BOWL", "AR", "BAT", "BOWL", "BOWL"])}
    xi = [f"P{i}" for i in range(11)]
    lineup.check(players, xi, None, subs=["P11", "P12", "P13", "P14", "P15"])
    lineup.check(players, xi, "P12", "P0", "break", subs=["P11", "P12"])
    with pytest.raises(lineup.LineupError):
        lineup.check(players, xi, None, subs=["P11", "P12", "P13", "P14", "P15", "P16"])
    with pytest.raises(lineup.LineupError):
        lineup.check(players, xi, "P16", subs=["P11"])            # the Impact Player must be a named sub
    with pytest.raises(lineup.LineupError):
        lineup.check(players, xi, None, subs=["P3"])              # subs come from the bench


def play_captained(team, other, seed, decide):
    """Play a match captaining ``team``: ``decide(exc)`` returns the choices to add."""
    from gully_api.sim import BowlerNeeded
    choices = {}
    for _ in range(200):
        try:
            return simulate_match(team, other, ENV, seed, captain=team.name, bowling=choices, commentary=False), choices
        except BowlerNeeded as e:
            choices.update(decide(e))
    raise AssertionError("never finished")


def test_you_bring_on_your_impact_player_yourself():
    subs = [from_phase_rows({"id": f"AS{i}", "name": f"A Sub {i}", "role": r}, [], ENV) for i, r in enumerate(["BAT", "BOWL"])]
    a = Team("A", side("A").players, impact=subs)
    seen = []

    def decide(e):
        seen.append(e.kind)
        if e.kind == "bat":
            assert e.impact and {s["id"] for s in e.impact["subs"]} == {"AS0", "AS1"}
            # Bring the batter on for the last man yet to bat.
            return {e.key: f"AS0|{e.impact['replace'][-1]['id']}"}
        return {e.key: "auto"}

    r, choices = play_captained(a, side("B"), 5, decide)
    d = r.to_dict()
    rec = [x for x in d["impact"] if x["team"] == "A"]
    assert len(rec) == 1 and rec[0]["in"] == "AS0" and rec[0]["when"] == "live" and rec[0]["out"] == "A10"
    assert "bat" in seen
    bat = next(i for i in d["innings"] if i["batting"] == "A")["batting_card"]
    assert "AS0" in {b["id"] for b in bat} and "A10" not in {b["id"] for b in bat}


def test_bowling_side_brings_its_impact_player_on_at_the_end_of_an_over():
    subs = [from_phase_rows({"id": "AS1", "name": "A Sub", "role": "BOWL"}, [], ENV)]
    a = Team("A", side("A").players, impact=subs)

    def decide(e):
        if e.kind == "bat":
            return {e.key: "none"}
        if e.impact and e.over >= 3:
            return {f"imp:{e.key}": f"AS1|{e.impact['replace'][0]['id']}", e.key: "AS1"}
        return {e.key: "auto"}

    r, _ = play_captained(a, side("B"), 2, decide)
    d = r.to_dict()
    rec = next(x for x in d["impact"] if x["team"] == "A")
    assert rec["in"] == "AS1" and rec["at"].startswith("after over")
    bowled = next(i for i in d["innings"] if i["bowling"] == "A")["bowling_card"]
    assert "AS1" in {b["id"] for b in bowled}


def test_a_wicket_break_comes_after_the_wicket_ball():
    """The captain is asked about the Impact Player once the wicket has fallen: the
    match shown at that pause ends with the wicket ball, and the score has it."""
    from gully_api.sim import BowlerNeeded
    subs = [from_phase_rows({"id": "AS0", "name": "A Sub", "role": "BAT"}, [], ENV)]
    a = Team("A", side("A").players, impact=subs)
    checked = 0
    for seed in range(6):
        choices = {}
        for _ in range(300):
            try:
                simulate_match(a, side("B"), ENV, seed, captain="A", bowling=choices)
                break
            except BowlerNeeded as e:
                if e.kind == "bat" and not e.key.endswith(":0"):          # a fall of wicket
                    shown = e.partial["commentary"]
                    last = shown[-1]
                    wickets = int(e.key.rsplit(":", 1)[1])
                    assert last["kind"] == "wicket", last
                    assert last["score"].endswith(f"/{wickets}")
                    checked += 1
                choices[e.key] = "none" if e.kind == "bat" else "auto"
    assert checked > 0
