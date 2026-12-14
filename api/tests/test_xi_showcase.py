"""The home page's match-engine showcase: a real simulated close finish."""

from gully_api.xi.router import _closeness


def test_closeness_orders_tight_finishes_first():
    assert _closeness("won by 3 runs") == 3
    assert _closeness("won by 1 wicket (2 balls left)") == 10
    assert _closeness("won by 40 runs") > _closeness("won by 2 wickets")
    assert _closeness("tied") is None


def test_renamed_franchises_merge_under_todays_name():
    from gully_api.players import merge_renamed
    rows = [
        {"format": "IPL", "team": "Royal Challengers Bangalore", "first": "2007/08", "last": "2023", "matches": 236},
        {"format": "IPL", "team": "Royal Challengers Bengaluru", "first": "2024", "last": "2026", "matches": 46},
        {"format": "ODI", "team": "India", "first": "2008", "last": "2026/27", "matches": 318},
    ]
    out = merge_renamed(rows)
    assert [(t.team, t.first, t.last, t.matches) for t in out] == [
        ("India", "2008", "2026/27", 318), ("Royal Challengers Bengaluru", "2007/08", "2026", 282)]
