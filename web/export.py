"""Build the browser's data files offline. Never copy an upstream response to the site."""
import argparse
from collections import defaultdict
from contextlib import ExitStack, closing
from datetime import date, datetime, timedelta, timezone
import json
from pathlib import Path
import re
import sqlite3
import xml.etree.ElementTree as ET

from web.editions import add_first_publishers, pack_editions, read_editions
from web.title_numbers import number_alias
from pipeline.details import credits, PUBLISHER_SCHEMA_VERSION, ROLES
from pipeline.expansions import snapshot_path
from pipeline.versions import measurements, version_sources


def database(path):
    db = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    return closing(db)


def dump(path, data):
    with path.open("w", encoding="utf8") as out:
        json.dump(data, out, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def read_boxes(paths, supplement=None, editions=None):
    """Index distinct dimension triples per game; keep a real edition for each."""
    boxes = defaultdict(dict)
    for folder in paths:
        for path in sorted(folder.glob("*.xml")):
            for item in ET.parse(path).findall("item"):
                if editions is not None:
                    read_editions(item, editions)
                for version in item.findall("versions/item"):
                    dims = measurements(version)
                    if dims:
                        boxes[int(item.get("id"))][int(version.get("id"))] = dims
    if supplement is not None:
        for game, version, length, width, depth in supplement.execute("SELECT * FROM boxes"):
            boxes[game][version] = length, width, depth
    for game, versions in boxes.items():
        first = {}
        for key, dims in sorted(versions.items()):
            first.setdefault(dims, key)
        boxes[game] = [(key, *dims) for dims, key in first.items()]
    return boxes


def pack_boxes(core, tail):
    # Columnar sidecar, indexed by the same positions as top + rest. Trimming
    # trailing zeroes avoids writing 170k empty slots for the basic catalog.
    counts, ids, lengths, widths, heights = [], [], [], [], []
    offset = 0
    for part in (core, tail):
        for i, versions in sorted(part["box"].items()):
            counts.extend([0] * (offset + i - len(counts)))
            counts.append(len(versions))
            for key, length, width, height in versions:
                ids.append(key)
                lengths.append(length)
                widths.append(width)
                heights.append(height)
        part["box"] = {}
        offset += len(part["id"])
    return [counts, ids, lengths, widths, heights]


BASE = ("id", "name", "year", "rank", "average", "geek", "votes", "expansion")
RANKS = ("abstracts", "cgs", "childrensgames", "familygames", "partygames",
         "strategygames", "thematic", "wargames")
DETAIL = ("minPlayers", "maxPlayers", "minTime", "time", "weight", "weightVotes",
          "recommended", "best", "category", "mechanic")


def table():
    return {**{name: [] for name in BASE},
            **{name: {} for name in (*RANKS, "display", "stone", "alias", "box")}}


def read_titles(catalog, details, root):
    if catalog.execute("PRAGMA user_version").fetchone()[0] >= 3:
        return dict(catalog.execute("SELECT bgg_id, name FROM localized_names"))
    # Older snapshots only contain the original CSV and verified spellings.
    from pipeline.titles import gstone_titles, resolve_titles
    links = dict(catalog.execute("SELECT bgg_id, gstone_id FROM gstone_links"))
    return {game: value[0] for game, value in resolve_titles(details, gstone_titles(root, links)).items()}


def build_catalog(db, maximum, boxes, titles):
    core, tail = table(), table()
    names = defaultdict(set)
    for game_id, name in db.execute("SELECT bgg_id, name FROM verified_names"):
        names[game_id].add(name)
    # Sort only once. Concatenating both parts preserves the BGG order.
    for row in db.execute("""
        SELECT g.*, l.gstone_id AS stone
        FROM games g
        LEFT JOIN gstone_links l ON l.bgg_id=g.id
        ORDER BY NULLIF(g.rank,0) IS NULL, NULLIF(g.rank,0), g.id
    """):
        game_id, rank = row["id"], row["rank"] or None
        part = core if rank and rank <= maximum else tail
        i = len(part["id"])
        values = (game_id, row["name"], row["yearpublished"] or None, rank,
                  row["average"] or None, row["bayesaverage"] or None, row["usersrated"], row["is_expansion"])
        for key, value in zip(BASE, values):
            part[key].append(value)
        for key in RANKS:
            if row[key + "_rank"]:
                part[key][i] = row[key + "_rank"]
        if row["stone"]:
            part["stone"][i] = row["stone"]
        # The original and localized spelling may both be traditional Chinese.
        # Compare them after the builder simplifies the heading.
        if game_id in titles:
            part["display"][i] = titles[game_id]
        if game_id in names:
            part["alias"][i] = sorted(names[game_id])
        if game_id in boxes:
            part["box"][i] = boxes[game_id]
    return core, tail


def add_details(db, core, terms=None):
    """Build dense detail columns. A missing vote is never a 'no'."""
    positions = {key: i for i, key in enumerate(core["id"])}
    for key in DETAIL:
        core[key] = [None] * len(positions)
    for row in db.execute("""
        SELECT id,min_players,max_players,min_minutes,max_minutes,weight,weight_votes,name FROM details
    """):
        i = positions[row["id"]]
        for key, value in zip(DETAIL[:6], row[1:7]):
            core[key][i] = value
        if row["name"] and row["name"] != core["name"][i]:
            core["alias"].setdefault(i, []).append(row["name"])
    for game, name in db.execute("SELECT game_id, name FROM aliases ORDER BY game_id,name"):
        core["alias"].setdefault(positions[game], []).append(name)
    for game, kind, low, high in db.execute("""
        SELECT game_id,kind,min_players,max_players FROM player_ranges ORDER BY game_id,kind,position
    """):
        i = positions[game]
        if core[kind][i] is None:
            core[kind][i] = []
        core[kind][i].extend((low, high))
    labels = json.loads(Path(__file__).with_name("terms.json").read_text())
    if terms is None:
        terms = {}
    for kind, key, english in db.execute("SELECT kind,id,name FROM terms ORDER BY id"):
        if key in terms:
            if terms[key]["kind"] != kind:
                raise ValueError(f"BGG 类别与机制 ID 冲突 {key}")
            if terms[key]["english"] != english and english not in terms[key]["aliases"]:
                terms[key]["aliases"].append(english)
            continue
        words = labels.get(str(key), english).split("|")
        terms[key] = dict(kind=kind, title=words[0], english=english, aliases=words[1:], count=0)
    for game, kind, key in db.execute("SELECT * FROM game_terms ORDER BY game_id,kind,term_id"):
        i = positions[game]
        if core[kind][i] is None:
            core[kind][i] = []
        core[kind][i].append(key)
        terms[key]["count"] += 1
    return terms


def add_supplement(db, core, tail, terms, loaded, *, expansions_only):
    """Keep the ranking order and attach sparse details to their actual rows."""
    games = {row[0] for row in db.execute("SELECT id FROM details")}
    if not games.isdisjoint(loaded):
        raise ValueError("补充详情和榜单详情 ID 重复")
    rows = {"id": [], "name": [], "alias": {}}
    indices = []
    for part in (core, tail):
        for i, game in enumerate(part["id"]):
            if game in games:
                if expansions_only and part["expansion"][i] != 1:
                    raise ValueError(f"目录内 {game} 没有扩展标记")
                rows["id"].append(game)
                rows["name"].append(part["name"][i])
                indices.append(i)
        if part is core:
            ranked = len(indices)
    if len(indices) != len(games):
        raise ValueError("补充详情含目录外的条目")
    add_details(db, rows, terms)
    for j, names in rows["alias"].items():
        part = core if j < ranked else tail
        part["alias"].setdefault(indices[j], []).extend(names)
    for j in range(ranked):
        for key in DETAIL:
            core[key][indices[j]] = rows[key][j]
    if len(indices) > ranked:
        tail["extra"] = {"rows": indices[ranked:], **{key: rows[key][ranked:] for key in DETAIL}}
    loaded.update(games)
    return len(games)


def pack_credits(core, tail, sources, caches, publishers=None):
    """Align credits with the top rows and packed tail, leaving the search files unchanged."""
    games = core["id"] + [tail["id"][i] for i in tail.get("extra", {}).get("rows", [])]
    positions = {game: i for i, game in enumerate(games)}
    names, keys = [], {}
    columns = {role: [None] * len(games) for role in ROLES.values()}

    def store(game, role, person, name):
        if (person, name) not in keys:
            keys[person, name] = len(names)
            names.append((person, name))
        column, pos = columns[role], positions[game]
        if column[pos] is None:
            column[pos] = []
        column[pos].append(keys[person, name])

    legacy, missing_publishers = set(), set()
    for db in sources:
        if db is None:
            continue
        ids = {game for game, in db.execute("SELECT id FROM details") if game in positions}
        if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='game_credits'").fetchone():
            legacy.update(ids)
            continue
        # Some interim v2 builds already stored publisher rows. A status-only
        # game in such a snapshot must not acquire a publisher from older XML.
        supports_publishers = db.execute("PRAGMA user_version").fetchone()[0] >= PUBLISHER_SCHEMA_VERSION
        published = False
        for row in db.execute("SELECT game_id,role,person_id,name FROM game_credits ORDER BY game_id,role,position"):
            if row[0] in ids:
                if row[1] == "publisher":
                    published = True
                store(*row)
        if not supports_publishers and not published:
            missing_publishers.update(ids)

    backfill = legacy | missing_publishers
    missing_publishers.difference_update(publishers or {})
    needed = legacy | missing_publishers

    # Snapshots made before credits were stored can reuse the original Thing
    # cache. Never include a game outside the selected snapshots or read an
    # edition as a game. Short reads avoid holding up a running collector.
    for path in dict.fromkeys(caches):
        if not needed:
            break
        if not path.is_file():
            continue
        with database(path) as db:
            ids = sorted(needed)
            for start in range(0, len(ids), 400):
                batch = ids[start:start + 400]
                query = "SELECT game_id,xml FROM cached_details WHERE game_id IN (" + ",".join("?" * len(batch)) + ") ORDER BY game_id"
                for game, xml in db.execute(query, batch).fetchall():
                    item = ET.fromstring(xml)
                    if item.tag != "item" or item.get("id") != str(game):
                        raise ValueError(f"署名缓存与 BGG {game} 不符")
                    for entry in credits(item):
                        if entry[0] == "publisher":
                            if publishers is not None and game in publishers:
                                continue
                        elif game not in legacy:
                            continue
                        store(game, *entry)
                    needed.remove(game)
    # Backfill game-level publishers for older snapshots without another XML pass.
    # A renamed publisher has one dictionary entry per ID, using its longest label.
    if publishers:
        labels = {}
        for game, entries in publishers.items():
            if game not in backfill:
                continue
            for publisher, name in entries:
                if len(name) > len(labels.get(publisher, "")):
                    labels[publisher] = name
        for game in games:
            if game not in backfill:
                continue
            for publisher, _ in publishers.get(game, ()):
                store(game, "publisher", publisher, labels[publisher])
    if not any(columns["publisher"]):
        del columns["publisher"]
    return {"names": names, **columns}


def split_credits(people, top):
    """Keep a single dictionary, putting names used in the top rows first."""
    names = people["names"]
    roles = [role for role in ROLES.values() if role in people]
    first = {i for role in roles for row in people[role][:top] if row for i in row}
    # Don't add a request for small catalogs where the front already contains
    # most of the dictionary. Both parts use the same global person offsets.
    if not first or len(first) * 2 >= len(names):
        return None, people
    order = sorted(first) + [i for i in range(len(names)) if i not in first]
    positions = {old: new for new, old in enumerate(order)}
    front = {"names": [names[i] for i in order[:len(first)]]}
    rest = {"names": [names[i] for i in order[len(first):]]}
    for role in roles:
        rows = [[positions[i] for i in row] if row else None for row in people[role]]
        front[role], rest[role] = rows[:top], rows[top:]
    if "first" in people:
        front["first"], rest["first"] = people["first"][:top], people["first"][top:]
    return front, rest


def deduplicate_names(part):
    # The worker searches display titles as well. Ship each spelling once.
    for i, name in enumerate(part["name"]):
        titles = {name, part["display"].get(i)}
        aliases = set(part["alias"].get(i, ())) - titles
        for text in titles | aliases:
            if text and (alternate := number_alias(text)) and alternate not in titles:
                aliases.add(alternate)
        if aliases:
            part["alias"][i] = sorted(aliases)
        else:
            part["alias"].pop(i, None)


def export_sample(path):
    # The baseline has only a 2-player verdict, never use this adapter for real data.
    sample = table()
    with database(path) as db:
        for key in DETAIL:
            sample[key] = []
        for row in db.execute("SELECT * FROM games JOIN details USING(id) ORDER BY rank IS NULL,rank,id"):
            for key, value in zip(BASE, (row["id"], row["name"], row["year"], row["rank"],
                                         row["average"], None, row["ratings"], row["is_expansion"])):
                sample[key].append(value)
            for key in DETAIL:
                value = None
                if key in {"best", "recommended"}:
                    verdict = row[key + "_two"]
                    value = None if verdict is None else [2, 2] if verdict else []
                if key == "time":
                    value = row["max_minutes"]
                sample[key].append(value)
    return sample


def cover_packs(db, positions, packs):
    # Export image references only. Never include the XML or local paths.
    if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='covers'").fetchone():
        for game, thumb, large in db.execute("SELECT game_id,thumb,large FROM covers ORDER BY game_id"):
            if game not in positions:
                continue
            for kind, url in (("thumb", thumb), ("large", large)):
                if url and url.startswith("https://cf.geekdo-images.com/"):
                    packs[kind, positions[game]][game] = url
        return
    patterns = {
        "thumb": re.compile(rb"<thumbnail>(https://cf\.geekdo-images\.com/[^<]+)</thumbnail>"),
        "large": re.compile(rb"<image>(https://cf\.geekdo-images\.com/[^<]+)</image>"),
    }
    for game, xml in db.execute("SELECT game_id,xml FROM cached_details ORDER BY game_id"):
        if game not in positions:
            continue
        for kind, pattern in patterns.items():
            match = pattern.search(xml)
            if match:
                packs[kind, positions[game]][game] = match[1].decode("utf8").replace("&amp;", "&")


def update_dates(manifest):
    """Expose calendar dates, never local paths, source URLs or credentials."""
    dates = {}
    if built := manifest.get("built_at"):
        moment = datetime.fromisoformat(built.replace("Z", "+00:00"))
        if moment.tzinfo is not None:
            moment = moment.astimezone(timezone(timedelta(hours=8)))
        dates["indexDate"] = moment.date().isoformat()
    source = manifest.get("source") or {}
    if snapshot := source.get("snapshot_date"):
        dates["rankDate"] = date.fromisoformat(snapshot).isoformat()
    elif archived := re.search(r"GitHub 提交 (\d{4}-\d\d-\d\d)", source.get("label", "")):
        dates["archiveDate"] = date.fromisoformat(archived[1]).isoformat()
    return dates


def add_polls(path, sha, core, tail, loaded, out):
    # Align the tail with its dense detail slots, not catalog positions.
    packs = [{} for _ in range(64)]
    with database(path) as db:
        if db.execute("SELECT sha FROM source").fetchone()[0] != sha:
            raise ValueError("投票与目录快照不符")
        values = {}
        for game, age, rage, ld, few, players in db.execute("SELECT id,age,rage,ld,few,players FROM polls"):
            # Bits 0–1 flag small samples, bit 2 enables the player-count disclosure.
            if players:
                packs[game % len(packs)][game] = json.loads(players)
            values[game] = (age, rage, ld, few | (4 if players else 0))
    if values.keys() != loaded:
        raise ValueError("投票与玩法详情 ID 不符")
    for part in (core, tail):
        dest = part if part is core else part.get("extra")
        if dest is None:
            continue
        ids = part["id"] if part is core else [part["id"][i] for i in dest["rows"]]
        for j, key in enumerate(("age", "rage", "ld", "fewVotes")):
            dest[key] = [values[i][j] if i in values else None for i in ids]
    for i, pack in enumerate(packs):
        dump(out / f"poll-{i}.json", pack)
    return len(packs)


def main(*, version_folders=version_sources, print_covers=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("out", type=Path)
    parser.add_argument("--manifest", type=Path)
    parser.add_argument("--supplement", type=Path)
    parser.add_argument("--credit-state", type=Path, action="append", default=[])
    parser.add_argument("--versions", type=Path, action="append")
    parser.add_argument("--preview-covers", action="store_true")
    parser.add_argument("--relation-state", type=Path, action="append", default=[])
    parser.add_argument("--relation-xml", type=Path, action="append", default=[])
    parser.add_argument("--polls", type=Path)
    parser.add_argument("--sample", type=Path)
    args = parser.parse_args()
    out = args.out
    out.mkdir(exist_ok=True, parents=True)
    expansions = 0
    image_meta = {}
    credit_meta = {}
    if args.sample:
        source = {}
        core, tail, terms = export_sample(args.sample), table(), {}
        details, maximum, missing = len(core["id"]), None, []
    else:
        path = args.manifest or next((path for path in map(Path, (".data/current.json", ".data/preview.json"))
                                     if path.exists()), None)
        if path is None:
            parser.error("没有找到本地快照，请先依照 pipeline/README.md 生成 .data/current.json 或 .data/preview.json")
        source = json.loads(path.read_text())
        root = path.parent
        if path.name == "manifest.json":
            root = path.parents[2]
        maximum = source["detail_filter"]["maximum_rank"]
        artifacts = source["artifacts"]
        versions = args.versions or version_folders(root)
        sha = (source.get("source") or {}).get("input_sha256")
        supplement = args.supplement or (snapshot_path(root, sha) if sha else None)
        if any(not path.is_file() for path in args.credit_state):
            parser.error("找不到指定的署名缓存")
        if args.supplement and not args.supplement.is_file():
            parser.error("找不到指定的补充快照")
        with (ExitStack() as stack, database(root / artifacts["catalog"]["sqlite"]["file"]) as catalog,
              database(root / artifacts["details"]["sqlite"]["file"]) as detail_db):
            titles = read_titles(catalog, detail_db, root)
            extra_db = None
            if supplement and supplement.is_file():
                extra_db = stack.enter_context(database(supplement))
                fingerprint, collected, records = extra_db.execute("SELECT * FROM source").fetchone()
                if fingerprint != sha:
                    raise ValueError("补充详情与目录快照不符")
                source["built_at"] = max(source.get("built_at") or "", collected)
                for game, title in extra_db.execute("SELECT bgg_id,name FROM localized_names"):
                    titles.setdefault(game, title)
            editions = {}
            core, tail = build_catalog(catalog, maximum, read_boxes(versions, extra_db, editions), titles)
            terms = add_details(detail_db, core)
            loaded = {row[0] for row in detail_db.execute("SELECT id FROM details")}
            details = len(loaded)
            if extra_db is not None:
                added = add_supplement(extra_db, core, tail, terms, loaded,
                                       expansions_only=not args.supplement)
                if added != records:
                    raise ValueError("补充详情条数不一致")
            if args.polls:
                credit_meta["pollPacks"] = add_polls(args.polls, sha, core, tail, loaded, out)
            expansions = sum(kind == 1 and game in loaded for part in (core, tail)
                             for game, kind in zip(part["id"], part["expansion"]))
            # A row with missing votes still has details. Keep just the holes
            # in the ranked segment, independent of which fields are populated.
            missing = [i for i, game in enumerate(core["id"]) if game not in loaded]
            publishers = {}
            if args.relation_state:
                from web.relations import export_relations
                caches = [stack.enter_context(database(path)) for path in args.relation_state]
                cached_editions = {}
                credit_meta["relationPacks"] = export_relations(
                    caches, args.relation_xml, source["detail_version"], core, tail, out, dump, publishers, cached_editions)
                for game, entries in cached_editions.items():
                    editions.setdefault(game, {}).update(entries)
            credit_meta.update(pack_editions(core, tail, editions))
            people = pack_credits(core, tail, [detail_db, extra_db],
                                  [*args.credit_state, root / "state.sqlite", root / "bgg-expansions/state.sqlite"], publishers)
            add_first_publishers(people, core, tail, editions)
            del editions
            if people["names"]:
                front, rest = split_credits(people, len(core["id"]))
                if front:
                    dump(out / "credits-front.json", front)
                dump(out / "credits.json", rest)
                credit_meta["credits"] = {role: sum(map(bool, people[role])) for role in (*ROLES.values(), "first") if role in people}
        deduplicate_names(core)
        deduplicate_names(tail)
        if len(core["id"]) + len(tail["id"]) != artifacts["catalog"]["rows"] or details != artifacts["details"]["rows"]:
            raise ValueError("本地清单与索引条数不一致")
        if args.preview_covers:
            images = defaultdict(dict)
            positions = {game: i // 500 for i, game in enumerate(core["id"])}
            if (root / "state.sqlite").is_file():
                with database(root / "state.sqlite") as db:
                    cover_packs(db, positions, images)
            offset = (len(core["id"]) + 499) // 500
            extra_packs = {tail["id"][i]: offset + j // 500
                           for j, i in enumerate(tail.get("extra", {}).get("rows", []))}
            positions.update(extra_packs)
            if supplement and supplement.is_file():
                image_source = args.supplement or supplement.parent / "state.sqlite"
                if image_source.is_file():
                    with database(image_source) as db:
                        cover_packs(db, positions, images)
            for (kind, number), pack in images.items():
                dump(out / f"{kind}-{number}.json", pack)
            if print_covers is not None:
                links = {part["id"][i]: site for part in (core, tail) for i, site in part["stone"].items()}
                base, covers = print_covers(root, links)
                packs = defaultdict(dict)
                for game, url in covers.items():
                    if game in links:
                        packs[positions.get(game, "rest")][game] = url
                if packs:
                    image_meta["printBase"] = base
                for part, data in packs.items():
                    dump(out / f"print-{part}.json", data)
    rest_boxes = len(tail["box"])
    boxes = len(core["box"]) + rest_boxes
    if boxes:
        dump(out / "boxes.json", pack_boxes(core, tail))
    dump(out / "top.json", core)
    if tail["id"]:
        dump(out / "rest.json", tail)
    dump(out / "terms.json", terms)
    rest_kinds = [tail["expansion"][i] for i in tail.get("extra", {}).get("rows", [])]
    dump(out / "meta.json", {
        **update_dates(source), **image_meta, **credit_meta,
        "total": len(core["id"]) + len(tail["id"]), "top": len(core["id"]),
        "details": len(core["id"]) - len(missing) + len(rest_kinds), "expansionDetails": expansions,
        "restDetails": len(rest_kinds),
        "restDetailTypes": [rest_kinds.count(k) for k in (0, 1, None)],
        "maximum": maximum, "boxes": boxes, "separateBoxes": bool(boxes),
        "restBoxes": rest_boxes, "missingDetails": missing,
        "restTypes": [tail["expansion"].count(kind) for kind in (0, 1, None)],
    })


if __name__ == "__main__":
    main()
