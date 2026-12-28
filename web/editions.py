"""Derive edition languages and estimated original publishers independently of box sizes."""
from collections import Counter
from typing import NamedTuple

from benchmark.data import positive
from pipeline.details import PUBLICATION_STATUS


class Edition(NamedTuple):
    languages: tuple
    year: int | None
    publishers: frozenset


def read_editions(item, records):
    versions = item.find("versions")
    if versions is None:
        return
    game = int(item.attrib["id"])
    editions = records.setdefault(game, {})
    for version in versions.findall("item"):
        names = {link.get("value", "").strip() for link in version.findall("link[@type='language']")}
        # BGG also has a neutral marker. It isn't a language or a vote about reading.
        languages = tuple(sorted(names - {"", "(neutral)"}))
        year = version.find("yearpublished")
        ids = (positive(link.get("id")) for link in version.findall("link[@type='boardgamepublisher']"))
        publishers = frozenset(i for i in ids if i and i not in PUBLICATION_STATUS)
        editions[int(version.attrib["id"])] = Edition(
            languages, positive(year.get("value")) if year is not None else None, publishers)


def first_publisher(year, publishers, editions):
    """Return a one-based position in the original publisher row. Zero means unknown."""
    if not year or year < 1 or not publishers:
        return 0
    counts = Counter()
    for edition in editions:
        if edition.year and edition.year < year:
            return 0
        if edition.year == year:
            if not edition.publishers:
                return 0
            counts.update(edition.publishers)
    if not counts or not counts.keys() <= set(publishers):
        return 0
    if len(counts) == 1:
        return publishers.index(next(iter(counts))) + 1
    # The first listed company must at least tie for most first-year editions.
    return 1 if counts[publishers[0]] == max(counts.values()) else 0


def add_first_publishers(people, core, tail, records):
    if "publisher" not in people or not records:
        return
    positions = []
    for part, rows in ((core, range(len(core["id"]))), (tail, tail.get("extra", {}).get("rows", []))):
        for i in rows:
            row = people["publisher"][len(positions)]
            ids = [people["names"][n][0] for n in row or ()]
            versions = records.get(part["id"][i], {})
            positions.append(first_publisher(part["year"][i], ids, versions.values()))
    people["first"] = positions


def pack_editions(core, tail, records):
    # One code per game; keep combinations intact, even when a language occurs
    # in both a monolingual edition and a joint edition of the same game.
    games = {}
    counts = Counter()
    for game in core["id"] + tail["id"]:
        groups = {v.languages for v in records.get(game, {}).values() if v.languages}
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
