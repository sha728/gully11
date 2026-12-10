"""Batters play themselves in; wickets fall the way each bowler takes them."""

from collections import Counter

from gully_api.sim import from_phase_rows, load_env
from gully_api.sim.engine import _Match
from gully_api.sim.rates import RUNS

ENV = load_env("IPL_recent")
TEST = load_env("Test")


def _profile(pid, role="BAT", kind=None, out=None, took=None):
    p = from_phase_rows({"id": pid, "name": pid, "role": role}, [], ENV)
    p.kind = kind
    p.out_kinds = dict(out or {})
    p.wicket_kinds = dict(took or {})
    return p


def _runs(v):
    return sum(p * r for p, r in zip(v, RUNS))


def test_a_new_t20_batter_scores_slower_than_a_set_one():
    m = _Match(ENV, 1, commentary=False)
    v = m.combined(_profile("bat"), _profile("bowl", "BOWL"), "middle")
    new, settled = m.settled(v, 0, "middle"), m.settled(v, 25, "middle")
    assert _runs(new) < _runs(v) < _runs(settled)
    assert new[6] < settled[6]                          # fewer sixes off the first balls
    assert abs(sum(new) - 1) < 1e-9


def test_a_new_test_batter_is_likelier_to_get_out():
    m = _Match(TEST, 1, commentary=False)
    v = m.combined(_profile("bat"), _profile("bowl", "BOWL"), "middle")
    assert m.settled(v, 0, "middle")[0] > m.settled(v, 100, "middle")[0]


def _kinds(m, bat, bowl, n=4000):
    return Counter(m.credited_kind(bat, bowl) for _ in range(n))


def test_a_bowler_takes_wickets_their_own_way():
    m = _Match(ENV, 2, commentary=False)
    bat = _profile("bat")
    quick = _profile("quick", "BOWL", "pace", took={"caught": 120, "bowled": 80, "lbw": 10})
    wrist = _profile("wrist", "BOWL", "spin", took={"caught": 60, "bowled": 40, "lbw": 40, "stumped": 30})
    q, w = _kinds(m, bat, quick), _kinds(m, bat, wrist)
    assert q["stumped"] < 20 < w["stumped"]             # quicks barely get stumpings
    assert w["lbw"] > q["lbw"]
    assert q["bowled"] / 4000 > 0.3                     # their record: 38% bowled (format: 21%)


def test_an_lbw_prone_batter_is_out_lbw_more():
    m = _Match(ENV, 3, commentary=False)
    bowl = _profile("bowl", "BOWL", "pace")
    plain = _kinds(m, _profile("plain"), bowl)
    pad = _kinds(m, _profile("pad", out={"lbw": 30, "caught": 30, "bowled": 10}), bowl)
    assert pad["lbw"] > 2 * plain["lbw"]


def test_no_record_means_the_format_mix_for_that_kind_of_bowler():
    m = _Match(ENV, 4, commentary=False)
    spin = _kinds(m, _profile("bat"), _profile("spinner", "BOWL", "spin"), 8000)
    share = m.kind_mix["spin"]
    for kind in ("caught", "bowled", "lbw", "stumped"):
        assert abs(spin[kind] / 8000 - share[kind]) < 0.03
