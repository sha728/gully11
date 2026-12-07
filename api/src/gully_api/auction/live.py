"""Live auction rooms: one ``Room`` per code, held in this process, a clock task
per room, and every connected browser on a WebSocket.

The server owns the clock: lots close when *its* time says so, and clients only
draw a countdown from ``ends_at`` (with ``server_now`` sent alongside, so a
browser with a wrong clock still counts down correctly). Every change bumps the
room's version and the new state goes to everyone in the room.

Rooms run in memory, and each one is also saved to Postgres as it goes
(``auction_live``, at most every few seconds). An API restart (a deploy, or the
host putting an idle free server to sleep) used to lose every running room, so a
long auction could finish in the browser and then not be found for the season.
Now the next request for the room brings it back from its snapshot, with its
clocks moved on by the time the server was away, so nobody's lot timed out while
it was down. A finished auction is saved to ``auction_rooms`` and its snapshot
dropped. Running more than one API process would still need the room state in
Redis instead, as the plan describes.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import pickle
import time

from fastapi import WebSocket
from psycopg.types.json import Jsonb

from .room import AuctionError, Room

log = logging.getLogger(__name__)

TICK = 0.2                 # seconds between clock checks
IDLE_LIMIT = 6 * 3600      # forget rooms nobody has touched for this long
SNAPSHOT_EVERY = 3.0       # seconds between saves of a running room, at most
SAVE_TRIES = 4             # attempts at saving a finished auction
KEEP_SNAPSHOT = "1 day"    # a room untouched for longer is abandoned: not restored, and pruned


class Store:
    """Where rooms are kept between restarts: a snapshot of each running room
    (``auction_live``) and, once it's over, the result (``auction_rooms``)."""

    def __init__(self, conn_factory):
        self.conn = conn_factory

    def write(self, code: str, state: bytes) -> None:
        with self.conn() as conn:
            conn.execute("INSERT INTO auction_live (code, state, saved_at) VALUES (%s, %s, now()) "
                         "ON CONFLICT (code) DO UPDATE SET state = EXCLUDED.state, saved_at = now()",
                         (code, state))
            conn.commit()

    def load(self, code: str) -> tuple[Room, float] | None:
        """The room as last saved and when (unix time), or None."""
        with self.conn() as conn:
            row = conn.execute("SELECT state, extract(epoch FROM saved_at) AS at FROM auction_live "
                               f"WHERE code = %s AND saved_at > now() - interval '{KEEP_SNAPSHOT}'",
                               (code,)).fetchone()
        if row is None:
            return None
        try:
            return pickle.loads(row["state"]), float(row["at"])   # our own bytes, written above
        except Exception as e:                                       # e.g. saved by an older Room
            log.warning("auction room %s could not be restored: %s", code, e)
            return None

    def prune(self) -> None:
        """Forget abandoned rooms (on startup)."""
        with self.conn() as conn:
            conn.execute(f"DELETE FROM auction_live WHERE saved_at < now() - interval '{KEEP_SNAPSHOT}'")
            conn.commit()

    def finish(self, room: Room) -> None:
        """Save the finished auction and drop its snapshot."""
        save_room(self.conn)(room)
        with self.conn() as conn:
            conn.execute("DELETE FROM auction_live WHERE code = %s", (room.code,))
            conn.commit()


def _resume(room: Room, saved_at: float, now: float) -> None:
    """Move a restored room's clocks on by the time the server was away, so the
    lot that was running gets the time it had left rather than closing at once."""
    gap = max(0.0, now - saved_at)
    if room.lot is not None:
        room.lot.ends_at += gap
    room._bot_due = {fid: t + gap for fid, t in room._bot_due.items()}
    room.online = None          # nobody has reconnected yet: don't count people as away
    room.version += 1


class LiveRoom:
    def __init__(self, room: Room, store: Store | None):
        self.room = room
        self.lock = asyncio.Lock()
        self.sockets: dict[WebSocket, str | None] = {}     # socket -> franchise id (None = watcher)
        self.task: asyncio.Task | None = None
        self.sent = -1
        self.touched = time.time()
        self.saved = False
        self.store = store
        self._snap_version = -1
        self._snap_at = 0.0
        self._snap_later: asyncio.Task | None = None

    def refresh_online(self) -> None:
        """Tell the room which franchises have someone connected: a friend who has
        closed the tab doesn't hold up every lot."""
        self.room.online = {fid for fid in self.sockets.values() if fid}

    def state(self) -> dict:
        return {"type": "state", "server_now": time.time(), **self.room.view()}

    async def broadcast(self) -> None:
        if self.room.version == self.sent:
            return
        self.sent = self.room.version
        msg = json.dumps(self.state(), default=str)
        dead = []
        for ws in list(self.sockets):
            try:
                await ws.send_text(msg)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.sockets.pop(ws, None)

    async def persist(self) -> None:
        """Save a snapshot if the room changed, at most every ``SNAPSHOT_EVERY``
        seconds; a change inside that window is saved when it ends."""
        if self.store is None or self.room.version == self._snap_version or self.room.phase == "ended":
            return
        wait = self._snap_at + SNAPSHOT_EVERY - time.time()
        if wait > 0:
            if self._snap_later is None or self._snap_later.done():
                self._snap_later = asyncio.create_task(self._persist_after(wait))
            return
        await self.snapshot()

    async def _persist_after(self, wait: float) -> None:
        await asyncio.sleep(wait)
        await self.persist()

    async def snapshot(self) -> None:
        if self.store is None or self.room.phase == "ended":
            return
        async with self.lock:
            version, state = self.room.version, pickle.dumps(self.room)
        self._snap_at = time.time()
        try:
            await asyncio.to_thread(self.store.write, self.room.code, state)
            self._snap_version = version
        except Exception as e:
            log.warning("auction room %s not snapshotted: %s", self.room.code, e)

    async def finish(self) -> None:
        """Save the finished auction, trying again if the database hiccups."""
        if self.saved or self.store is None:
            return
        for attempt in range(SAVE_TRIES):
            try:
                await asyncio.to_thread(self.store.finish, self.room)
                self.saved = True
                return
            except Exception as e:
                log.warning("auction room %s not saved (try %d): %s", self.room.code, attempt + 1, e)
                await asyncio.sleep(2 * (attempt + 1))
        log.error("auction room %s could not be saved; its snapshot is kept", self.room.code)

    async def run(self) -> None:
        """The room's clock: tick, broadcast, snapshot, and save once it's over."""
        while True:
            async with self.lock:
                self.room.tick(time.time())
                ended = self.room.phase == "ended"
            await self.broadcast()
            if ended:
                await self.finish()
                return
            await self.persist()
            await asyncio.sleep(TICK)

    async def act(self, fn) -> None:
        async with self.lock:
            fn()
            self.touched = time.time()
        await self.broadcast()
        await self.persist()


class Rooms:
    def __init__(self):
        self.rooms: dict[str, LiveRoom] = {}
        self.store: Store | None = None     # set at startup (main.lifespan)

    def add(self, room: Room) -> LiveRoom:
        self._sweep()
        live = LiveRoom(room, self.store)
        self.rooms[room.code] = live
        return live

    def get(self, code: str) -> LiveRoom | None:
        """A room running in this process (see ``find`` for one saved before a restart)."""
        return self.rooms.get(code.upper())

    async def find(self, code: str) -> LiveRoom | None:
        """A running room: in memory, or brought back from its last snapshot."""
        code = code.upper()
        live = self.rooms.get(code)
        if live is not None or self.store is None:
            return live
        saved = await asyncio.to_thread(self.store.load, code)
        if saved is None:
            return None
        live = self.rooms.get(code)            # another request restored it meanwhile
        if live is not None:
            return live
        room, saved_at = saved
        _resume(room, saved_at, time.time())
        live = self.add(room)
        if room.phase == "ended":
            await live.finish()                # it finished just before the restart
        elif room.phase == "live":
            live.task = asyncio.create_task(live.run())
        log.info("auction room %s restored (%s)", code, room.phase)
        return live

    async def save_all(self) -> None:
        """Snapshot every running room now (on shutdown)."""
        for live in list(self.rooms.values()):
            if live.room.phase != "ended":
                live._snap_at = 0.0
                await live.snapshot()

    def _sweep(self) -> None:
        now = time.time()
        for code, live in list(self.rooms.items()):
            if now - live.touched > IDLE_LIMIT and not live.sockets:
                if live.task:
                    live.task.cancel()
                self.rooms.pop(code, None)

    async def start(self, live: LiveRoom, token: str | None) -> None:
        await live.act(lambda: live.room.start(time.time(), token))
        live.task = asyncio.create_task(live.run())

    async def connect(self, live: LiveRoom, ws: WebSocket, token: str | None) -> None:
        """Serve one browser until it disconnects."""
        await ws.accept()
        franchise = live.room.by_token(token)
        live.sockets[ws] = franchise.id if franchise else None
        live.refresh_online()
        await ws.send_text(json.dumps({**live.state(), "you": franchise.id if franchise else None,
                                       "host": token is not None and token == live.room.host_token},
                                      default=str))
        try:
            while True:
                msg = json.loads(await ws.receive_text())
                await self._handle(live, ws, franchise, token, msg)
        except Exception as e:                       # disconnect or bad frame
            if not _is_disconnect(e):
                log.debug("auction socket closed: %s", e)
        finally:
            live.sockets.pop(ws, None)
            live.refresh_online()

    async def _handle(self, live: LiveRoom, ws: WebSocket, franchise, token, msg: dict) -> None:
        kind = msg.get("type")
        franchise = live.room.by_token(token)        # fresh: picking a team moves the seat
        try:
            if kind == "start":
                await self.start(live, token)
            elif franchise is None:
                raise AuctionError("You're watching this room: join to bid.")
            elif kind == "bid":
                await live.act(lambda: live.room.bid(franchise.id, int(msg["amount"]), time.time()))
            elif kind == "pass":
                await live.act(lambda: live.room.pass_(franchise.id))
            elif kind == "choose":
                await live.act(lambda: live.room.choose(franchise, str(msg["franchise"])))
                # Now running another franchise: re-point this socket and tell the browser.
                franchise = live.room.by_token(token)
                live.sockets[ws] = franchise.id
                live.refresh_online()
                await ws.send_text(json.dumps({"type": "you", "you": franchise.id}))
            elif kind == "ping":
                await ws.send_text(json.dumps({"type": "pong", "server_now": time.time()}))
        except (AuctionError, KeyError, ValueError, TypeError) as e:
            await ws.send_text(json.dumps({"type": "error", "message": str(e)}))


def _is_disconnect(e: Exception) -> bool:
    return type(e).__name__ in ("WebSocketDisconnect", "ConnectionClosed", "ConnectionClosedOK")


ROOMS = Rooms()


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def seats(room: Room) -> dict:
    """Who ran which franchise, as token hashes (the tokens themselves aren't kept)."""
    host = room.by_token(room.host_token)
    return {"host": host.id if host else None,
            "franchises": {f.id: token_hash(f.token) for f in room.franchises.values() if f.token}}


def save_room(pool_factory):
    """A saver bound to the DB pool: writes the finished auction."""
    def save(room: Room) -> None:
        with pool_factory() as conn:
            conn.execute(
                "INSERT INTO auction_rooms (code, mode, teams, result, seats, ended_at) "
                "VALUES (%s, %s, %s, %s, %s, now()) "
                "ON CONFLICT (code) DO UPDATE SET result = EXCLUDED.result, seats = EXCLUDED.seats, ended_at = now()",
                (room.code, room.mode, len(room.franchises), Jsonb(room.summary()), Jsonb(seats(room))))
            conn.commit()
    return save
