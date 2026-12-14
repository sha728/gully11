"""Load player tables from DuckDB into Postgres.

Drops and recreates the player tables (api/db/schema/players.sql) and bulk
copies every row in one transaction, so the API never sees a half-loaded state.
"""

from __future__ import annotations

import os
from pathlib import Path

import duckdb
import psycopg

from .aggregate import DEFAULT_HALF_LIFE
from .paths import PIPELINE_ROOT

REPO_ROOT = PIPELINE_ROOT.parent
SCHEMA_SQL = REPO_ROOT / "api" / "db" / "schema" / "players.sql"

# Parents before children (foreign keys). Postgres gets only the current form
# ratings (latest as_of, default half-life); the full grid stays in DuckDB.
TABLES = {
    "players": "SELECT * FROM players",
    "player_format_stats": "SELECT * FROM player_format_stats",
    "player_season_stats": "SELECT * FROM player_season_stats",
    "player_phase_stats": "SELECT * FROM player_phase_stats",
    "player_phase_form": f"""
        SELECT * EXCLUDE (pid), pid AS player_id FROM player_phase_form
        WHERE as_of = (SELECT max(as_of) FROM player_phase_form)
          AND half_life = {DEFAULT_HALF_LIFE}""",
    "player_matchups": "SELECT * EXCLUDE (as_of) FROM player_matchups WHERE as_of = 9999",
    "venues": "SELECT * FROM venues",
    "venue_format_stats": "SELECT * FROM venue_format_stats",
    "player_dismissals": "SELECT * FROM player_dismissals",
    "player_wicket_kinds": "SELECT * FROM player_wicket_kinds",
    "player_venue_stats": "SELECT * FROM player_venue_stats",
    "legends": "SELECT * FROM legends",
    "player_teams": "SELECT * FROM player_teams",
    "player_opening": "SELECT * FROM player_opening",
    "player_h2h": "SELECT * FROM player_h2h",
    "player_splits": "SELECT * FROM player_splits",
}


def database_url() -> str:
    if url := os.environ.get("DATABASE_URL"):
        return url
    env = REPO_ROOT / ".env"
    if env.exists():
        for line in env.read_text().splitlines():
            key, _, value = line.partition("=")
            if key.strip() == "DATABASE_URL":
                return value.strip()
    raise SystemExit("DATABASE_URL not set (copy .env.example to .env)")


def load(db_path: Path, url: str) -> dict[str, int]:
    counts: dict[str, int] = {}
    with duckdb.connect(str(db_path), read_only=True) as duck, psycopg.connect(url) as pg:
        with pg.cursor() as cur:
            cur.execute(SCHEMA_SQL.read_text())
            for table, query in TABLES.items():
                rel = duck.execute(query)
                cols = [c[0] for c in rel.description]
                col_list = ", ".join(cols)
                n = 0
                with cur.copy(f"COPY {table} ({col_list}) FROM STDIN") as copy:
                    while batch := rel.fetchmany(50_000):
                        for row in batch:
                            copy.write_row(row)
                        n += len(batch)
                counts[table] = n
            cur.execute("ANALYZE")
        pg.commit()
    counts["player_portraits"] = load_portraits(url)
    counts["data_coverage"] = load_coverage(db_path, url)
    return counts


def load_coverage(db_path: Path, url: str, parquet: Path = PIPELINE_ROOT / "data" / "parquet" / "all") -> int:
    """What the records cover, for the methodology page: matches and first/last
    match date per format, and when this load ran. Replaced whole."""
    matches = parquet / "matches.parquet"
    if not matches.exists():
        return 0
    with duckdb.connect(str(db_path), read_only=True) as duck:
        rows = duck.execute(f"""
            SELECT f.format, count(DISTINCT f.match_id)::INT, min(m.start_date), max(m.start_date)
            FROM match_formats f JOIN read_parquet('{matches.as_posix()}') m USING (match_id)
            GROUP BY f.format ORDER BY f.format""").fetchall()
    with psycopg.connect(url) as pg, pg.cursor() as cur:
        cur.execute("""
            CREATE TABLE IF NOT EXISTS data_coverage (
                format     text PRIMARY KEY,
                matches    integer NOT NULL,
                first_date date,
                last_date  date,
                loaded_at  timestamptz NOT NULL DEFAULT now()
            )""")
        cur.execute("DELETE FROM data_coverage")
        cur.executemany("INSERT INTO data_coverage (format, matches, first_date, last_date) VALUES (%s, %s, %s, %s)", rows)
        pg.commit()
    return len(rows)


PORTRAITS_CSV = PIPELINE_ROOT / "reference" / "player_portraits.csv"


def load_portraits(url: str, csv_path: Path = PORTRAITS_CSV) -> int:
    """reference/player_portraits.csv (`gully-pipeline portraits`) into Postgres,
    matched to players by ESPNcricinfo id. Replaced whole; optional."""
    import csv
    if not csv_path.exists():
        return 0
    with csv_path.open(encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    with psycopg.connect(url) as pg, pg.cursor() as cur:
        cur.execute("""
            CREATE TABLE IF NOT EXISTS player_portraits (
                player_id   text PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
                file        text NOT NULL,
                author      text NOT NULL,
                licence     text NOT NULL,
                licence_url text
            );
            CREATE TEMP TABLE pp (cricinfo_id text, file text, author text, licence text, licence_url text) ON COMMIT DROP;
        """)
        with cur.copy("COPY pp (cricinfo_id, file, author, licence, licence_url) FROM STDIN") as copy:
            for r in rows:
                copy.write_row((r["cricinfo_id"], r["file"], r["author"], r["licence"], r["licence_url"] or None))
        cur.execute("DELETE FROM player_portraits")
        cur.execute("""
            INSERT INTO player_portraits (player_id, file, author, licence, licence_url)
            SELECT DISTINCT ON (p.id) p.id, pp.file, pp.author, pp.licence, pp.licence_url
            FROM pp JOIN players p ON p.cricinfo_id = pp.cricinfo_id
            ORDER BY p.id""")
        n = cur.rowcount
        pg.commit()
    return n
