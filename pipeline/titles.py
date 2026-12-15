"""Resolve local display names once, when building the catalog."""

import json
import re
from collections import Counter


HAN = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff\U00020000-\U0002fa1f]")
# BGG alternate names have no language field. Exclude kana, Hangul and
# characteristic Japanese spellings that also occur in all-kanji aliases.
# U+30FB (・) is punctuation also used in Chinese titles.
OTHER_SCRIPT = re.compile(
    r"[\u3040-\u30fa\u30fc-\u30ff\u31f0-\u31ff\uff66-\uff9f\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]"
    r"|[戦対鉄発図脳悪伝査]|日本語版|Japanese edition", re.I)
EDITION = re.compile(
    r"\s*[(（](?:(?:simplified |traditional )?chinese edition|繁體版|简体版|简体中文版|繁體中文版)"
    r"[)）](?:\s*[(（]\d{4}[)）])?$", re.I)


def chinese(value):
    if not isinstance(value, str) or not HAN.search(value) or OTHER_SCRIPT.search(value):
        return None
    return value.strip()


def preference(name):
    # Prefer a simplified spelling if available, without transliterating the name.
    han = "".join(HAN.findall(name))
    outside_gb2312 = len(han) - len(han.encode("gb2312", errors="ignore")) // 2
    return (outside_gb2312 > 0, len(name), name)


def gstone_titles(root, links):
    """Only use names attached to the same accepted BGG ↔ Gstone ID pair."""
    selected = {}
    cache = root / "name-candidates.json"
    if cache.is_file():
        for entry in json.loads(cache.read_text(encoding="utf8"))["candidates"]:
            game = entry["bgg_id"]
            name = chinese(entry["name"])
            if name and links.get(game) == entry["gstone_id"]:
                if game not in selected or preference(name) < preference(selected[game]):
                    selected[game] = name

    return selected


def resolve_titles(details, gstone):
    """The sparse result contains only localized titles. Other games keep their BGG name."""
    titles = {game: (name, "gstone") for game, name in gstone.items()}
    for game, alias in details.execute("SELECT game_id, name FROM aliases"):
        if game in gstone or not chinese(alias):
            continue
        name = EDITION.sub("", alias.strip()).strip()
        if chinese(name) and (game not in titles or preference(name) < preference(titles[game][0])):
            titles[game] = name, "bgg"
    return titles


def title_counts(titles, ids):
    counts = Counter(titles[game][1] if game in titles else "original" for game in ids)
    return {key: counts[key] for key in ("gstone", "bgg", "original")}
