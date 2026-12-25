"""Translate cached BGG Thing XML into the detail search tables."""

import re
import xml.etree.ElementTree as ET

from benchmark.data import SUMMARY_LABELS, integer, parse_detail, positive, summarize


PUBLISHER_SCHEMA_VERSION = 3
DETAIL_SCHEMA_VERSION = PUBLISHER_SCHEMA_VERSION
ROLES = {"boardgamedesigner": "designer", "boardgameartist": "artist",
         "boardgamepublisher": "publisher"}
# BGG also files publication statuses as publisher links. None names an organisation.
PUBLICATION_STATUS = {4, 171, 772, 1001, 3320, 14029}

SCHEMA = """
CREATE TABLE details (
    id INTEGER PRIMARY KEY,
    name TEXT,
    min_players INTEGER, max_players INTEGER,
    playing_minutes INTEGER, min_minutes INTEGER, max_minutes INTEGER,
    is_expansion INTEGER,
    weight REAL, weight_votes INTEGER,
    recommended_summary TEXT, best_summary TEXT
);
CREATE TABLE aliases (
    game_id INTEGER NOT NULL REFERENCES details(id),
    name TEXT NOT NULL,
    PRIMARY KEY (game_id, name)
) WITHOUT ROWID;
CREATE TABLE player_ranges (
    game_id INTEGER NOT NULL REFERENCES details(id),
    kind TEXT NOT NULL,
    position INTEGER NOT NULL,
    min_players INTEGER NOT NULL,
    max_players INTEGER,
    PRIMARY KEY (game_id, kind, position)
) WITHOUT ROWID;
CREATE TABLE terms (
    kind TEXT NOT NULL,
    id INTEGER NOT NULL,
    name TEXT NOT NULL,
    PRIMARY KEY (kind, id)
) WITHOUT ROWID;
CREATE TABLE game_terms (
    game_id INTEGER NOT NULL REFERENCES details(id),
    kind TEXT NOT NULL,
    term_id INTEGER NOT NULL,
    PRIMARY KEY (game_id, kind, term_id),
    FOREIGN KEY (kind, term_id) REFERENCES terms(kind, id)
) WITHOUT ROWID;
CREATE INDEX game_terms_search ON game_terms(kind, term_id, game_id);
CREATE TABLE game_credits (
    game_id INTEGER NOT NULL REFERENCES details(id),
    role TEXT NOT NULL,
    position INTEGER NOT NULL,
    person_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    PRIMARY KEY (game_id, role, position)
) WITHOUT ROWID;
"""


def value(item, path):
    node = item.find(path)
    return node.get("value") if node is not None else None


def credits(item):
    """Keep BGG's game-level order. Edition artists belong to individual versions."""
    seen = set()
    for link in item.findall("link"):
        role = ROLES.get(link.get("type"))
        if not role:
            continue
        person = positive(link.get("id"))
        name = (link.get("value") or "").strip()
        if not person or not name or name.casefold() in {"(uncredited)", "(public domain)"}:
            continue
        if role == "publisher" and person in PUBLICATION_STATUS:
            continue
        if (role, person) not in seen:
            seen.add((role, person))
            yield role, person, name


def read_summary(item, kind):
    results = item.findall("poll-summary[@name='suggested_numplayers']/result")
    return next((entry.get("value") for entry in results
                 if entry.get("name") in SUMMARY_LABELS[kind]), None)


def ranges(summary, kind):
    label = {"best": "Best", "recommended": "Recommended"}[kind]
    match = re.fullmatch(rf"{label} with (.+) players?", (summary or "").strip(), re.IGNORECASE)
    if match is None:
        return []
    parts = re.split(r"\s*(?:,|\band\b|&)\s*", match[1], flags=re.IGNORECASE)
    parsed = []
    for part in filter(None, parts):
        interval = re.fullmatch(r"([1-9][0-9]*)(?:\s*[-–—]\s*([1-9][0-9]*))?(\+)?", part)
        if interval is None:
            return []
        start, end = int(interval[1]), int(interval[2] or interval[1])
        if end < start:
            return []
        parsed.append((start, None if interval[3] else end))
    return parsed


def build_details(db, payloads):
    db.execute(f"PRAGMA user_version = {DETAIL_SCHEMA_VERSION}")
    db.executescript(SCHEMA)
    reference = {}
    terms = {}
    game_terms = []
    # Sort only the IDs so a disk-backed catalog need not hold all XML in RAM.
    for game_id in sorted(payloads):
        xml = payloads[game_id]
        item = ET.fromstring(xml)
        name = value(item, "name[@type='primary']")
        numbers = [positive(value(item, field)) for field in (
            "minplayers", "maxplayers", "playingtime", "minplaytime", "maxplaytime",
        )]
        is_expansion = {"boardgame": 0, "boardgameexpansion": 1}.get(item.get("type"))
        votes = integer(value(item, "statistics/ratings/numweights"))
        if votes is not None and votes < 0:
            votes = None
        try:
            weight = float(value(item, "statistics/ratings/averageweight") or 0)
        except ValueError:
            weight = 0
        summaries = {kind: read_summary(item, kind) for kind in ("recommended", "best")}
        db.execute("INSERT INTO details VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                   (game_id, name, *numbers, is_expansion,
                    weight if votes and 1 <= weight <= 5 else None, votes,
                    summaries["recommended"], summaries["best"]))
        aliases = {entry.get("value") for entry in item.findall("name[@type='alternate']")}
        db.executemany("INSERT INTO aliases VALUES (?, ?)",
                       ((game_id, alias) for alias in sorted(a for a in aliases if a and a != name)))
        db.executemany("INSERT INTO game_credits VALUES (?, ?, ?, ?, ?)",
                       ((game_id, role, pos, person, label)
                        for pos, (role, person, label) in enumerate(credits(item))))
        for kind, summary in summaries.items():
            db.executemany("INSERT INTO player_ranges VALUES (?, ?, ?, ?, ?)",
                           ((game_id, kind, position, low, high)
                            for position, (low, high) in enumerate(ranges(summary, kind))))
        attached = set()
        for link in item.findall("link"):
            kind = {"boardgamemechanic": "mechanic", "boardgamecategory": "category"}.get(link.get("type"))
            term_id, label = positive(link.get("id")), link.get("value")
            if kind and term_id and label:
                terms[kind, term_id] = label
                attached.add((game_id, kind, term_id))
        game_terms.extend(sorted(attached))
        reference[game_id] = parse_detail(item)
    db.executemany("INSERT INTO terms VALUES (?, ?, ?)",
                   ((kind, term_id, label) for (kind, term_id), label in sorted(terms.items())))
    db.executemany("INSERT INTO game_terms VALUES (?, ?, ?)", game_terms)
    return verify_filters(db, reference)


def verify_filters(db, reference):
    filters = {}
    coverage = {}
    for kind in SUMMARY_LABELS:
        rows = db.execute("""
            SELECT id, CASE
                WHEN EXISTS (
                    SELECT 1 FROM player_ranges WHERE game_id=details.id AND kind=?
                    AND min_players <= 2 AND (max_players >= 2 OR max_players IS NULL)
                ) THEN 1
                WHEN EXISTS (SELECT 1 FROM player_ranges WHERE game_id=details.id AND kind=?) THEN 0
            END
            FROM details
        """, (kind, kind)).fetchall()
        coverage[kind + "_players"] = sum(verdict is not None for _, verdict in rows)
        expected = {game_id: fields[0 if kind == "best" else 1]
                    for game_id, fields in reference.items()}
        if dict(rows) != expected:
            raise ValueError(f"索引中的 {kind} 人数与原始 XML 核对结果不一致")
        summary, matches = summarize(reference, reference, kind)
        sql_matches = set(row[0] for row in db.execute("""
            SELECT id FROM details
            WHERE is_expansion = 0 AND max_minutes BETWEEN 1 AND 60 AND EXISTS (
                SELECT 1 FROM player_ranges WHERE game_id=details.id AND kind=?
                AND min_players <= 2 AND (max_players >= 2 OR max_players IS NULL)
            )
        """, (kind,)))
        if sql_matches != matches:
            raise ValueError(f"索引中的 {kind} 组合结果与原始 XML 核对结果不一致")
        filters[kind] = summary
    for column in ("name", "min_players", "max_players", "playing_minutes", "min_minutes",
                   "max_minutes", "is_expansion", "weight", "weight_votes"):
        coverage[column] = db.execute(f"SELECT count({column}) FROM details").fetchone()[0]
    coverage["aliases"] = db.execute("SELECT count(DISTINCT game_id) FROM aliases").fetchone()[0]
    for kind in ("category", "mechanic"):
        coverage[kind] = db.execute("SELECT count(DISTINCT game_id) FROM game_terms WHERE kind=?",
                                    (kind,)).fetchone()[0]
    for role in ROLES.values():
        coverage[role] = db.execute("SELECT count(DISTINCT game_id) FROM game_credits WHERE role=?",
                                    (role,)).fetchone()[0]
    return {"coverage": coverage, "filters": filters}
