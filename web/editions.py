"""Derive language combinations from individual BGG editions, independent of box sizes."""
from collections import Counter


def read_editions(item, records):
    versions = item.find("versions")
    if versions is None:
        return
    game = int(item.attrib["id"])
    editions = records.setdefault(game, {})
    for version in versions.findall("item"):
        names = {link.get("value", "").strip() for link in version.findall("link[@type='language']")}
        # BGG also has a neutral marker. It isn't a language or a vote about reading.
        editions[int(version.attrib["id"])] = tuple(sorted(names - {"", "(neutral)"}))


def pack_editions(core, tail, records):
    # One code per game; keep combinations intact, even when a language occurs
    # in both a monolingual edition and a joint edition of the same game.
    games = {}
    counts = Counter()
    for game in core["id"] + tail["id"]:
        groups = {langs for langs in records.get(game, {}).values() if langs}
        if groups:
            games[game] = groups
            counts.update({lang for group in groups for lang in group})
    if not counts:
        return {}
    names = sorted(counts, key=lambda x: (x != "Chinese", -counts[x], x))
    codes = {name: i for i, name in enumerate(names)}
    for part in (core, tail):
        # A partial gameplay snapshot may still have editions for every catalog row.
        # Keep the existing split file layout when the tail is fully populated.
        extra = part.get("extra")
        detail = extra if extra and len(extra["rows"]) == len(part["id"]) else part
        rows = range(len(part["id"]))
        patterns = {(): 0}
        slots = []
        for i in rows:
            groups = games.get(part["id"][i], ())
            pattern = tuple(sorted(tuple(sorted(codes[name] for name in group)) for group in groups))
            slots.append(patterns.setdefault(pattern, len(patterns)))
        detail["editionRows"] = slots
        detail["editionGroups"] = list(patterns)
    return {"editionLanguages": names}
