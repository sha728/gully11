"""A draft in progress, held on the server so future spins stay hidden.

Eleven spins, and you may take up to four players from each, eleven in all: grab
several from a strong spin and you can let a weaker one pass. Only the latest
spin is open. Spinning again locks it, so you can't wait to see the rest and come
back. Batting positions can still be swapped at any time.

The browser only ever sees spins it has revealed. Every pick and move is checked
here against all eleven spins (can the rest of the XI still be filled from the
spins to come?), and the answer is all that goes back: which slots a candidate
may take, where a player may move, whether you may spin on. No candidate, era or
side from an unrevealed spin leaves the server.
"""

from __future__ import annotations

from collections import Counter, defaultdict

from .service import (FORMATS, FULL_MEMBERS, KEEPER_SLOT, MAX_OVERSEAS_IPL, MAX_PER_SPIN, SLOTS,
                      DraftError, _units)

Board = list  # 11 entries, candidate dict or None, index = slot - 1
OVERSEAS = lambda c: bool(c.get("country")) and c["country"] != "India"  # noqa: E731


def preference(c: dict) -> list[int]:
    """Where a fresh pick goes by default: openers open, keepers keep, bowlers bowl."""
    by_role = {"WK": [6, 3, 4, 5], "BAT": [3, 4, 5, 6], "AR": [7, 8, 3, 4, 5, 6, 9, 10, 11],
               "BOWL": [9, 10, 11, 7, 8] if c.get("spinner") else [9, 10, 11]}
    order = ([1, 2] if c.get("opener") else []) + by_role[c["role"]]
    return [s for s in dict.fromkeys(order) if s in c["slots"]]


def fits(c: dict, slot: int, board: Board) -> bool:
    """Can ``c`` bat at ``slot``? Slot 6 is the keeper's unless a keeper bats higher."""
    if slot not in c["slots"]:
        return False
    if slot != KEEPER_SLOT or c["role"] == "WK":
        return True
    return any(p and p["role"] == "WK" and i + 1 < KEEPER_SLOT and p["id"] != c["id"]
               for i, p in enumerate(board))


def completable(board: Board, pending: list[tuple[dict, int]], used: set[str]) -> bool:
    """Can the spins still to give players (each with how many it may still give)
    cover every empty slot? A small max-flow: spin -> players -> slot. Players of a
    spin who could take exactly the same slots are pooled, which keeps it quick."""
    empty = [i + 1 for i, p in enumerate(board) if p is None]
    if not empty:
        return True
    if sum(cap for _, cap in pending) < len(empty):
        return False
    keeper_above = any(p and p["role"] == "WK" and i + 1 < KEEPER_SLOT for i, p in enumerate(board))
    g: dict = defaultdict(dict)

    def edge(u, v, cap: int) -> None:
        g[u][v] = g[u].get(v, 0) + cap
        g[v].setdefault(u, 0)

    for k, (spin, cap) in enumerate(pending):
        if cap <= 0:
            continue
        pools = Counter(
            tuple(s for s in empty if s in c["slots"] and (s != KEEPER_SLOT or c["role"] == "WK" or keeper_above))
            for c in spin["candidates"] if c["person"] not in used and not c.get("greats"))
        pools.pop((), None)
        if not pools:
            continue
        edge("src", ("spin", k), cap)
        for j, (slots, n) in enumerate(pools.items()):
            edge(("spin", k), ("pool", k, j), n)
            for s in slots:
                edge(("pool", k, j), ("slot", s), 1)
    for s in empty:
        edge(("slot", s), "sink", 1)

    def augment(u, seen: set) -> bool:
        if u == "sink":
            return True
        seen.add(u)
        for v, cap in g[u].items():
            if cap > 0 and v not in seen and augment(v, seen):
                g[u][v] -= 1
                g[v][u] += 1
                return True
        return False

    return all(augment("src", set()) for _ in empty)


def normalise(picks: list) -> list[dict]:
    """Picks as a list of {"spin" (0-based), "id", "slot"}. Drafts saved before
    several picks per spin were allowed stored eleven entries, one per spin."""
    if picks and any(p is None or "spin" not in p for p in picks):
        return [{"spin": i, **p} for i, p in enumerate(picks) if p]
    return [dict(p) for p in picks]


class Draft:
    """Board logic over (spins, picks, revealed). Only spin ``revealed`` (the latest)
    is open; earlier spins are locked."""

    def __init__(self, fmt: str, spins: list[dict], picks: list, revealed: int):
        self.fmt, self.spins, self.revealed = fmt, spins, revealed
        self.picks: list[dict] = []
        self.rows: list[dict] = []
        for p in normalise(picks):
            # A pick whose player is no longer on the list (data reloaded) is dropped.
            row = next((c for c in spins[p["spin"]]["candidates"] if c["id"] == p["id"]), None) \
                if 0 <= p["spin"] < len(spins) else None
            if row:
                self.picks.append(p)
                self.rows.append(row)

    @property
    def current(self) -> int | None:
        """The open spin (0-based), if one has been revealed."""
        return self.revealed - 1 if self.revealed else None

    def taken_from(self, i: int, picks: list[dict] | None = None) -> int:
        return sum(1 for p in (self.picks if picks is None else picks) if p["spin"] == i)

    def board(self) -> Board:
        out: Board = [None] * 11
        for p, r in zip(self.picks, self.rows):
            out[p["slot"] - 1] = r
        return out

    def _pending(self, picks: list[dict], *, keep_open: bool = True) -> list[tuple[dict, int]]:
        """Spins that can still give players, with how many each may still give: the
        open one (unless it's about to be locked) and every spin not yet revealed."""
        out = [(s, MAX_PER_SPIN) for s in self.spins[self.revealed:]]
        if keep_open and self.current is not None:
            out.append((self.spins[self.current], MAX_PER_SPIN - self.taken_from(self.current, picks)))
        return out

    def _used(self) -> set[str]:
        return {r["person"] for r in self.rows}

    # -------------------------------------------------------------- spinning

    def spin_block(self) -> str | None:
        """Why you can't spin again now, or None if you can."""
        if len(self.picks) >= 11:
            return "Your XI is full."
        if self.revealed >= len(self.spins):
            return "All eleven spins are out."
        if not completable(self.board(), self._pending(self.picks, keep_open=False), self._used()):
            return "The spins left can't fill your XI: take more from this one first."
        return None

    # -------------------------------------------------------------- picking

    def options(self, i: int, c: dict) -> tuple[list[int], str | None]:
        """Slots ``c`` (from spin ``i``) could take now, in preference order, or why none."""
        if i != self.current:
            return [], "Spin locked"
        if c.get("greats"):
            return [], "In the Greats XI"
        if any(r["person"] == c["person"] for r in self.rows):
            return [], "Already in your XI"
        if len(self.picks) >= 11:
            return [], "Your XI is full"
        if self.taken_from(i) >= MAX_PER_SPIN:
            return [], f"{MAX_PER_SPIN} from this spin already"
        if self.fmt == "IPL" and OVERSEAS(c) and sum(map(OVERSEAS, self.rows)) >= MAX_OVERSEAS_IPL:
            return [], "Overseas limit reached"
        board = self.board()
        used = self._used() | {c["person"]}
        out = []
        for slot in dict.fromkeys(preference(c) + c["slots"]):
            if board[slot - 1] is not None:
                continue
            trial_board = list(board)
            trial_board[slot - 1] = c
            trial = self.picks + [{"spin": i, "id": c["id"], "slot": slot}]
            if fits(c, slot, trial_board) and completable(trial_board, self._pending(trial), used):
                out.append(slot)
        if not out:
            return [], "No room for this role in your XI" if c["slots"] else "Can't bat anywhere"
        return out, None

    def pick(self, i: int, pid: str, slot: int | None) -> list[dict]:
        if not 0 <= i < self.revealed:
            raise DraftError("That spin hasn't been revealed yet.")
        if i != self.current:
            raise DraftError("That spin is locked: you can only pick from your latest spin.")
        c = next((x for x in self.spins[i]["candidates"] if x["id"] == pid), None)
        if c is None:
            raise DraftError("That player isn't on this spin's list.")
        options, why = self.options(i, c)
        if why:
            raise DraftError(why)
        if slot is not None and slot not in options:
            raise DraftError(f"{c['name']} can't bat at {slot} without leaving your XI impossible to finish.")
        return self.picks + [{"spin": i, "id": pid, "slot": slot or options[0]}]

    def remove(self, pid: str) -> list[dict]:
        k = next((k for k, p in enumerate(self.picks) if p["id"] == pid), None)
        if k is None:
            raise DraftError("That player isn't in your XI.")
        if self.picks[k]["spin"] != self.current:
            raise DraftError("Players from earlier spins are locked in.")
        return self.picks[:k] + self.picks[k + 1:]

    # -------------------------------------------------------------- moving

    def moved(self, src: int, dst: int) -> list[dict] | None:
        """Picks after moving the player at slot ``src`` to ``dst`` (swapping if
        occupied), or None if that breaks a rule or strands the remaining spins."""
        if src == dst:
            return None
        a = next((k for k, p in enumerate(self.picks) if p["slot"] == src), None)
        if a is None:
            return None
        b = next((k for k, p in enumerate(self.picks) if p["slot"] == dst), None)
        out = list(self.picks)
        out[a] = {**out[a], "slot": dst}
        if b is not None:
            out[b] = {**out[b], "slot": src}
        board: Board = [None] * 11
        for p, r in zip(out, self.rows):
            board[p["slot"] - 1] = r
        if not all(p is None or fits(p, k + 1, board) for k, p in enumerate(board)):
            return None
        return out if completable(board, self._pending(out), self._used()) else None

    def move(self, src: int, dst: int) -> list[dict]:
        out = self.moved(src, dst)
        if out is None:
            raise DraftError("That move would break the batting-order rules.")
        return out

    # -------------------------------------------------------------- status

    def status(self) -> dict:
        board = self.board()
        overseas = sum(map(OVERSEAS, self.rows))
        keeper_top6 = any(p and p["role"] == "WK" for p in board[:KEEPER_SLOT])
        all_fit = all(p is None or fits(p, k + 1, board) for k, p in enumerate(board))
        ready = (len(self.rows) == 11 and keeper_top6 and all_fit
                 and (self.fmt != "IPL" or overseas <= MAX_OVERSEAS_IPL))
        return {"picked": len(self.rows), "openers": sum(1 for p in board[:2] if p),
                "keeper_top6": keeper_top6, "overseas": overseas if self.fmt == "IPL" else None,
                "ready": ready}

    def view(self) -> dict:
        """What the browser may see: revealed spins (the open one's candidates with
        their legal slots), the batting order with legal move targets, and the rules."""
        board = self.board()
        spins = []
        for i, s in enumerate(self.spins[: self.revealed]):
            cands = []
            for c in s["candidates"]:
                options, why = self.options(i, c) if i == self.current else ([], "Spin locked")
                cands.append({**{k: v for k, v in c.items() if k != "value"}, "options": options, "why": why})
            spins.append({"spin": s["spin"], "era": s["era"], "side": s["side"], "candidates": cands,
                          "open": i == self.current,
                          "picks": [{"id": p["id"], "slot": p["slot"]} for p in self.picks if p["spin"] == i]})
        lineup = []
        for pos in SLOTS:
            p = board[pos["slot"] - 1]
            k = next((k for k, x in enumerate(self.picks) if x["slot"] == pos["slot"]), None)
            lineup.append({**pos, "spin": self.picks[k]["spin"] + 1 if k is not None else None,
                           "player": {kk: v for kk, v in p.items() if kk != "value"} if p else None,
                           "locked": k is not None and self.picks[k]["spin"] != self.current,
                           "targets": [t for t in range(1, 12) if p and self.moved(pos["slot"], t)]})
        block = self.spin_block()
        return {"revealed": self.revealed, "total": len(self.spins), "max_per_spin": MAX_PER_SPIN,
                "spins": spins, "lineup": lineup, "can_spin": block is None,
                "spin_block": None if self.revealed >= len(self.spins) else block, "status": self.status()}


def reel(conn, fmt: str) -> dict:
    """Labels the spin animation cycles through: every era and side in the format,
    nothing about the draw itself."""
    sides = FULL_MEMBERS if FORMATS[fmt].unit == "nation" else _units(conn, fmt)
    return {"eras": list(FORMATS[fmt].eras), "sides": sides}
