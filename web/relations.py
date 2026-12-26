"""Project cached BGG item links into a bidirectional, catalog-local graph."""
from collections import Counter, defaultdict
import re
import xml.etree.ElementTree as ET

from pipeline.details import credits
from web.editions import read_editions


# Only explicit statements about the described game. Never infer standalone
# support from an integration link or from the absence of a parent.
STANDALONE = re.compile(
    r"^(?:this (?:game|expansion|set)|it) (?:can (?:also )?be played (?:on its own|as a stand[ -]?alone(?: game)?|independently)"
    r"|is (?:also )?a stand[ -]?alone (?:game|expansion))\b", re.I | re.M)
REQUIRES = re.compile(
    r"^(?:(?:this (?:expansion|set|game)|it) (?:cannot be played (?:on its own|alone|independently)"
    r"|requires (?:a copy of )?the (?:base|original|core) game)|"
    r"(?:a copy of )?the (?:base|original|core) game is (?:required|needed) to play)\b", re.I | re.M)


def play_mode(description):
    standalone = STANDALONE.search(description)
    requires = REQUIRES.search(description)
    if standalone and not requires:
        return "standalone"
    if requires and not standalone:
        return "requires"
    return None


def links(game, xml, modes=None, publishers=None, editions=None):
    item = ET.fromstring(xml)
    if int(item.attrib["id"]) != game:
        raise ValueError("详情缓存的 BGG ID 不一致")
    if editions is not None:
        editions.pop(game, None)
        read_editions(item, editions)
    if publishers is not None:
        publishers[game] = [(i, name) for role, i, name in credits(item) if role == "publisher"]
    if modes is not None:
        mode = play_mode(item.findtext("description") or "")
        if mode:
            modes[game] = mode
    for link in item.findall("link"):
        kind = link.get("type")
        if kind not in ("boardgameexpansion", "boardgameintegration"):
            continue
        peer = int(link.attrib["id"])
        if kind == "boardgameintegration":
            yield "peer", peer
        elif link.get("inbound") == "true":
            yield "parent", peer
        else:
            yield "child", peer


def collect(databases, games, version, modes=None, publishers=None, editions=None):
    # Choose the latest complete record for each ID before interpreting edges.
    latest = {}
    for db in databases:
        for game, fetched, xml in db.execute(
                "SELECT game_id,fetched,xml FROM cached_details WHERE version=?", (version,)):
            if game in games and (game not in latest or latest[game][0] < fetched):
                relevant = b'boardgameexpansion' in xml or b'boardgameintegration' in xml
                if modes is not None:
                    modes.pop(game, None)
                latest[game] = (fetched, list(links(game, xml, modes, publishers, editions))
                                if relevant or publishers is not None or editions is not None else [])
    return {game: edges for game, (_, edges) in latest.items()}


def graph(records, games):
    edges, peers = set(), set()
    stats = Counter(records=len(records), missing=len(games)-len(records))
    for game, links_for_game in records.items():
        for kind, other in links_for_game:
            if game == other or other not in games:
                stats["self" if game == other else "outside"] += 1
                continue
            if kind == "peer":
                peers.add(tuple(sorted((game, other))))
            else:
                edges.add((game, other) if kind == "child" else (other, game))
    result = defaultdict(lambda: [[], [], []])
    for parent, child in sorted(edges):
        if (child, parent) in edges:
            stats["conflict"] += 1
            continue
        result[parent][1].append(child)
        result[child][0].append(parent)
        stats["edges"] += 1
        if games[parent] == 1:
            stats["expansion_parent"] += 1
        if games[child] != 1:
            stats["other_child"] += 1
    for a, b in sorted(peers):
        if (a, b) in edges or (b, a) in edges:
            continue
        result[a][2].append(b)
        result[b][2].append(a)
        stats["integrations"] += 1
    stats["linked"] = len(result)
    stats["multiple"] = sum(len(up) > 1 for up, _, _ in result.values())
    return dict(result), stats


def export_relations(databases, archives, version, core, tail, out, dump, publishers=None, editions=None):
    from pipeline.supplement import read_fallbacks
    games = {i: kind for part in (core, tail) for i, kind in zip(part["id"], part["expansion"])}
    modes = {}
    records = collect(databases, games, version, modes, publishers, editions)
    for game, xml in read_fallbacks(archives, games, records).items():
        records[game] = list(links(game, xml, modes, publishers, editions))
    relations, counts = graph(records, games)
    counts.update(mode for game, mode in modes.items() if game in relations)
    print("BGG 关联", dict(counts))
    if not records:
        raise ValueError("关联缓存与目录没有匹配条目")
    packs = [{} for _ in range(64)]
    for game, groups in sorted(relations.items()):
        packs[game % len(packs)][game] = groups + ([modes[game]] if game in modes else [])
    for i, pack in enumerate(packs):
        dump(out / f"relation-{i}.json", pack)
    return len(packs)
