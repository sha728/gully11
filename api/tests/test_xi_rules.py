"""XI draft rules and board logic: no database needed."""

import pytest

from gully_api.xi import service
from gully_api.xi.draft import Draft


def c(cid, role, **kw):
    d = {"id": cid, "person": cid, "name": cid, "role": role, "country": "India", **kw}
    return {**d, "slots": service.eligible_slots(d)}


def spin(n, *cands):
    return {"spin": n, "era": "2010s", "side": "India", "candidates": list(cands)}


# One clear player per role across eleven spins.
SPINS = [spin(1, c("o1", "BAT", opener=True)), spin(2, c("o2", "BAT", opener=True)),
         spin(3, c("b3", "BAT")), spin(4, c("b4", "BAT")), spin(5, c("b5", "BAT")),
         spin(6, c("wk", "WK")), spin(7, c("ar7", "AR")), spin(8, c("sp8", "BOWL", spinner=True)),
         spin(9, c("p9", "BOWL")), spin(10, c("p10", "BOWL")), spin(11, c("p11", "BOWL"))]


def test_rules_unit():
    ok = [{"person": str(i), "role": r, "country": "India"}
          for i, r in enumerate(["BAT"] * 5 + ["WK"] + ["BOWL"] * 5)]
    service.check_rules("IPL", ok)
    with pytest.raises(service.DraftError, match="wicketkeeper"):
        service.check_rules("ODI", [dict(r, role="BAT") if r["role"] == "WK" else r for r in ok])
    with pytest.raises(service.DraftError, match="five bowling"):
        service.check_rules("ODI", [dict(r, role="BAT") if i == 6 else r for i, r in enumerate(ok)])
    with pytest.raises(service.DraftError, match="twice"):
        service.check_rules("ODI", ok[:10] + [dict(ok[0])])
    os5 = [dict(r, country="Australia") if i < 5 else r for i, r in enumerate(ok)]
    with pytest.raises(service.DraftError, match="overseas"):
        service.check_rules("IPL", os5)
    service.check_rules("ODI", os5)                              # overseas cap is IPL-only


def test_eligible_slots_unit():
    slots = service.eligible_slots
    assert slots({"role": "BAT", "opener": True}) == [1, 2, 3, 4, 5, 6]
    assert slots({"role": "BAT", "opener": False}) == [3, 4, 5, 6]
    assert slots({"role": "WK", "opener": True}) == [1, 2, 3, 4, 5, 6]
    assert slots({"role": "AR"}) == [3, 4, 5, 6, 7, 8, 9, 10, 11]
    assert slots({"role": "BOWL", "spinner": True}) == [7, 8, 9, 10, 11]
    assert slots({"role": "BOWL", "spinner": False}) == [9, 10, 11]


def test_keeper_must_bat_in_top_six():
    xi = [{"person": str(i), "role": r, "country": "India", "slot": i + 1}
          for i, r in enumerate(["BAT"] * 5 + ["BAT", "AR", "AR"] + ["BOWL"] * 3)]
    with pytest.raises(service.DraftError, match="wicketkeeper"):
        service.check_rules("ODI", xi)
    service.check_rules("ODI", [dict(xi[0], role="WK")] + xi[1:])    # keeper opens, 6 is a batter
    with pytest.raises(service.DraftError, match="top six"):
        service.check_rules("ODI", xi[:8] + [dict(xi[8], role="WK")] + xi[9:])


def test_feasibility_needs_every_slot():
    full = [s["candidates"] for s in SPINS]
    assert service._feasible(full)
    assert not service._feasible([[c("x", "BAT")]] + full[1:])          # only one opener
    assert not service._feasible(full[:5] + [[c("x", "BAT")]] + full[6:])  # no keeper
    assert not service._feasible(full[:8] + [[c("x", "BAT")]] + full[9:])  # a bowler short


def play_all(d: Draft) -> Draft:
    for i in range(11):
        d = Draft("ODI", SPINS, d.picks, i + 1)
        d = Draft("ODI", SPINS, d.pick(i, SPINS[i]["candidates"][0]["id"], None), i + 1)
    return d


def test_picks_go_to_their_natural_slot():
    d = play_all(Draft("ODI", SPINS, [None] * 11, 0))
    assert [p["slot"] for p in d.picks] == list(range(1, 12))
    assert d.status()["ready"]


def test_a_pick_that_strands_later_spins_is_refused():
    # Spin 1 is an all-rounder who opens. Openers also come at spins 2 and 7, but
    # 7-8 need an all-rounder or spinner and only spins 1 and 8 offer one, so spin
    # 1's player has to bat at 7 or 8.
    spins = ([spin(1, c("ao", "AR", opener=True))] + SPINS[1:6]
             + [spin(7, c("o3", "BAT", opener=True))] + SPINS[7:])
    d = Draft("ODI", spins, [None] * 11, 1)
    options, why = d.options(0, spins[0]["candidates"][0])
    assert why is None and options == [7, 8]
    with pytest.raises(service.DraftError, match="impossible"):
        d.pick(0, "ao", 1)


def test_view_hides_unrevealed_spins():
    d = Draft("ODI", SPINS, [], 1)
    v = d.view()
    # Only spin 2 offers a second opener, so spin 1 must give the first one.
    assert len(v["spins"]) == 1 and not v["can_spin"] and "take more" in v["spin_block"]
    assert "o2" not in str(v) and "wk" not in str(v)


# Spin 1 is deep: two openers and three batters. The rest are the single-player spins.
DEEP = [spin(1, c("xo1", "BAT", opener=True), c("xo2", "BAT", opener=True),
                c("xb3", "BAT"), c("xb4", "BAT"), c("xb5", "BAT"))] + SPINS[1:]


def take(d: Draft, i: int, *ids: str) -> Draft:
    for pid in ids:
        d = Draft(d.fmt, d.spins, d.pick(i, pid, None), d.revealed)
    return d


def test_up_to_four_from_one_spin():
    d = take(Draft("ODI", DEEP, [], 1), 0, "xo1", "xo2", "xb3", "xb4")
    assert [p["slot"] for p in d.picks] == [1, 2, 3, 4]
    assert d.options(0, DEEP[0]["candidates"][4]) == ([], "4 from this spin already")
    with pytest.raises(service.DraftError, match="4 from this spin"):
        d.pick(0, "xb5", None)
    assert d.view()["spins"][0]["picks"] == [{"id": i, "slot": n} for i, n in
                                             (("xo1", 1), ("xo2", 2), ("xb3", 3), ("xb4", 4))]


def test_spinning_on_locks_the_last_spin():
    d = take(Draft("ODI", DEEP, [], 1), 0, "xo1", "xo2")
    assert d.spin_block() is None
    d = Draft("ODI", DEEP, d.picks, 2)
    with pytest.raises(service.DraftError, match="locked"):
        d.pick(0, "xb3", None)
    with pytest.raises(service.DraftError, match="locked"):
        d.remove("xo1")
    v = d.view()
    assert not v["spins"][0]["open"] and v["spins"][1]["open"]
    assert all(x["why"] == "Spin locked" for x in v["spins"][0]["candidates"])
    assert [s["locked"] for s in v["lineup"][:2]] == [True, True]


def test_a_spin_can_be_passed_when_the_rest_can_fill_the_xi():
    d = take(Draft("ODI", DEEP, [], 1), 0, "xo1", "xo2", "xb3", "xb4")
    d = Draft("ODI", DEEP, d.picks, 2)          # spin 2: another opener, not needed
    assert d.spin_block() is None
    d = Draft("ODI", DEEP, d.picks, 3)
    assert d.taken_from(1) == 0 and d.current == 2


def test_the_latest_spin_can_give_players_back():
    d = take(Draft("ODI", DEEP, [], 1), 0, "xo1", "xb3")
    d = Draft("ODI", DEEP, d.remove("xb3"), 1)
    assert [p["id"] for p in d.picks] == ["xo1"]


def test_full_xi_stops_the_spins():
    d = take(Draft("ODI", DEEP, [], 1), 0, "xo1", "xo2", "xb3", "xb4")
    for i in range(4, 11):                       # spins 5-11: b5, wk, ar7, sp8, p9, p10, p11
        d = Draft("ODI", DEEP, d.picks, i + 1)
        d = take(d, i, DEEP[i]["candidates"][0]["id"])
    assert d.status()["ready"] and d.spin_block() == "Your XI is full."


def test_old_one_per_spin_drafts_still_load():
    d = Draft("ODI", SPINS, [{"id": "o1", "slot": 1}] + [None] * 10, 2)
    assert d.picks == [{"spin": 0, "id": "o1", "slot": 1}]


def test_validate_counts_picks_per_spin(monkeypatch):
    monkeypatch.setattr(service, "spins", lambda conn, fmt, seed: DEEP)
    ids = ["xo1", "xo2", "xb3", "xb4", "b5", "wk", "ar7", "sp8", "p9", "p10", "p11"]
    slots = list(range(1, 12))
    rows = service.validate(None, "ODI", 1, ids, slots, [1, 1, 1, 1, 5, 6, 7, 8, 9, 10, 11])
    assert [r["id"] for r in rows] == ids
    with pytest.raises(service.DraftError, match="At most 4"):
        service.validate(None, "ODI", 1, ids[:4] + ["xb5"] + ids[5:], slots, [1, 1, 1, 1, 1, 6, 7, 8, 9, 10, 11])
    with pytest.raises(service.DraftError, match="isn't on"):     # one per spin by default
        service.validate(None, "ODI", 1, ids, slots)


def test_moves_respect_positions():
    d = play_all(Draft("ODI", SPINS, [None] * 11, 0))
    assert d.moved(3, 4) is not None                 # batters swap freely
    assert d.moved(11, 1) is None                    # a pace bowler can't open
    assert d.moved(8, 9) is None                     # ...or bat at 8 (spinner to 9 alone is fine)
    assert d.moved(6, 1) is None                     # this keeper isn't an opener
    keeper_up = d.moved(6, 3)                        # keeper to 3, batter to 6: keeper still top six
    assert keeper_up is not None
    with pytest.raises(service.DraftError):
        d.move(11, 1)


def test_a_great_is_shown_but_not_pickable():
    spins = [spin(1, c("o1", "BAT", opener=True), dict(c("gx", "BAT", opener=True), greats=True))] + SPINS[1:]
    d = Draft("ODI", spins, [], 1)
    assert d.options(0, spins[0]["candidates"][1]) == ([], "In the Greats XI")
    with pytest.raises(service.DraftError, match="Greats"):
        d.pick(0, "gx", None)
