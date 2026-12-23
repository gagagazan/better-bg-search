"""Produce an offline BBGS fixture from invented titles, scores and votes."""

import csv
import ctypes
import hashlib
import os
import re
import shutil
import sys
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

from benchmark.data import BATCH_SIZE
from pipeline.catalog import COLUMNS, expansion_ids, read_catalog, top_ids
from pipeline.collect import digest, prepare_round, save_response, state


# Two titles for each setting, plus four entries outside the ranked sample.
SETTINGS = [
    ("夜航书局", "Night Ferry Books", 1008, "Nautical", 2023, "Cooperative Game"),
    ("獭獭茶馆", "Otter Teahouse", 1089, "Animals", 2040, "Hand Management"),
    ("北窗来信", "Letters at Dawn", 1039, "Deduction", 3002, "Deduction"),
    ("雾港船坞", "Fog Pier", 1008, "Nautical", 2082, "Worker Placement"),
    ("彗星邮局", "Comet Mail", 1113, "Space Exploration", 2023, "Cooperative Game"),
    ("山雀驿站", "Chickadee Station", 1089, "Animals", 2072, "Dice Rolling"),
    ("落雪果园", "First Snow Orchard", 1013, "Farming", 2082, "Worker Placement"),
    ("灯塔账簿", "Lighthouse Ledger", 1002, "Card Game", 2040, "Hand Management"),
    ("流云工场", "Cloud Mill", 1088, "Industry / Manufacturing", 2004, "Set Collection"),
    ("绿岛夜巡", "Island Watch", 1084, "Environmental", 2023, "Cooperative Game"),
    ("四季棋室", "Season Court", 1009, "Abstract Strategy", 2002, "Tile Placement"),
    ("纸飞机密函", "Paper Plane Cipher", 1039, "Deduction", 2040, "Hand Management"),
    ("海猫渡口", "Cat Crossing", 1089, "Animals", 2002, "Tile Placement"),
    ("溪谷列车", "River Glen Express", 1011, "Transportation", 2081, "Network and Route Building"),
    ("明日花园", "Tomorrow Garden", 1013, "Farming", 2004, "Set Collection"),
]


def fixture(folder):
    # Refuse existing directories. Never seed a user's real database.
    folder.mkdir()
    ranking = folder / "ranking.csv"
    games, editions = ET.Element("items"), ET.Element("items")
    with ranking.open("w", encoding="utf-8", newline="") as out:
        writer = csv.DictWriter(out, COLUMNS)
        writer.writeheader()
        for i in range(len(SETTINGS) * 2):
            zh, en, category, subject, mechanic, play = SETTINGS[i % len(SETTINGS)]
            if i >= len(SETTINGS):
                zh, en = zh + "：风暴来临", en + ": Gathering Storm"
            game = str(9_100_000 + i)
            writer.writerow(dict(id=game, name=en, yearpublished=2024 - (i % 9), rank=i + 1,
                                 bayesaverage=round(7.9 - i * .04, 2), average=round(8.3 - i * .05, 2),
                                 usersrated=1500 + 77 * i, is_expansion=0))
            item = ET.SubElement(games, "item", id=game, type="boardgame")
            ET.SubElement(item, "name", type="primary", value=en)
            ET.SubElement(item, "name", type="alternate", value=zh)
            ET.SubElement(item, "link", type="boardgamecategory", id=str(category), value=subject)
            ET.SubElement(item, "link", type="boardgamemechanic", id=str(mechanic), value=play)
            if i % 2 == 0:
                ET.SubElement(item, "link", type="boardgamedesigner", id="9300001", value="River Wallace")
            if i % 3 == 0:
                ET.SubElement(item, "link", type="boardgameartist", id="9300002", value="Loïc Moon")
            ET.SubElement(item, "minage", value=str(8 + i % 5))
            for key, field, level in [("suggested_playerage", "value", 6 + 2 * (i % 3)),
                                      ("language_dependence", "level", 1 + i % 5)]:
                results = ET.SubElement(ET.SubElement(item, "poll", name=key), "results")
                ET.SubElement(results, "result", numvotes=str(i+1), **{field: str(level)})
            counts = ET.SubElement(item, "poll", name="suggested_numplayers")
            for size in (2, 3, "4+"):
                group = ET.SubElement(counts, "results", numplayers=str(size))
                for label, count in zip(("Best", "Recommended", "Not Recommended"), (i+1, 4, 2)):
                    ET.SubElement(group, "result", value=label, numvotes=str(count))
            maximum = (30, 45, 60, 90, 120)[i % 5]
            for key, value in (("minplayers", 1 + i % 2), ("maxplayers", 4 + i % 3),
                               ("playingtime", maximum), ("minplaytime", maximum // 2),
                               ("maxplaytime", maximum)):
                ET.SubElement(item, key, value=str(value))
            poll = ET.SubElement(item, "poll-summary", name="suggested_numplayers")
            recommended = "2–4" if i % 3 != 2 else "3–4"
            ET.SubElement(poll, "result", name="recommmendedwith", value=f"Recommended with {recommended} players")
            ET.SubElement(poll, "result", name="bestwith", value=f"Best with {2 + i % 3} players")
            ratings = ET.SubElement(ET.SubElement(item, "statistics"), "ratings")
            ET.SubElement(ratings, "averageweight", value=f"{1.5 + i % 13 * .2:.2f}")
            ET.SubElement(ratings, "numweights", value="25")
            edition = ET.SubElement(editions, "item", id=game, type="boardgame")
            versions = ET.SubElement(edition, "versions")
            if i % 4 != 3:
                box = ET.SubElement(versions, "item", id=str(9_200_000 + i))
                for key, value in (("length", 7 + i % 7), ("width", 7 + i % 4), ("depth", 2 + i % 3)):
                    ET.SubElement(box, key, value=str(value))
        # The last game has the same traditional spelling in both sources.
        for i, name in enumerate(["Tide Mill", "Sky Lanterns", "Tide Mill: East Wind", "天燈：月華"]):
            writer.writerow(dict(id=9_300_000 + i, name=name, rank=0, is_expansion=int(i >= 2),
                                 yearpublished=2025, usersrated=11, average=7))

    # These two have no overall rank. Give only the first a player poll
    # and measured edition so the demo can exercise unknowns and negation.
    extra = ET.Element("items")
    ids = expansion_ids(read_catalog(ranking))
    for index, (game, name) in enumerate(zip(ids, ("潮汐磨坊：东风", "天燈：月華"), strict=True)):
        item = ET.SubElement(extra, "item", id=str(game), type="boardgameexpansion")
        ET.SubElement(item, "name", type="alternate", value=name)
        if index:
            ET.SubElement(item, "name", type="alternate", value="Sky Lanterns: Moon")
        ET.SubElement(item, "link", type="boardgamecategory", id="1042", value="Expansion for Base-game")
        ET.SubElement(item, "link", type="boardgamemechanic", id="2023", value="Cooperative Game")
        for key, value in (("minplayers", "2"), ("maxplayers", "5"), ("minplaytime", "30"), ("maxplaytime", "60")):
            ET.SubElement(item, key, value=value)
        ET.SubElement(ET.SubElement(item, "statistics"), "ratings")
        versions = ET.SubElement(item, "versions")
        if not index:
            edition = ET.SubElement(versions, "item", id="9400001")
            for key, value in (("length", "6"), ("width", "4"), ("depth", "1")):
                ET.SubElement(edition, key, value=value)
            poll = ET.SubElement(item, "poll-summary", name="suggested_numplayers")
            ET.SubElement(poll, "result", name="recommmendedwith", value="Recommended with 2 players")
    with state(folder / "bgg-expansions") as db:
        prepare_round(db, "demo", digest(ranking), ids)
        save_response(db, "demo", ids, ET.tostring(extra, encoding="utf-8"), with_versions=True)

    output = folder / "bgg-versions-demo"
    output.mkdir()
    with state(folder) as db:
        ids = top_ids(read_catalog(ranking))
        prepare_round(db, "demo", digest(ranking), ids)
        for start in range(0, len(ids), BATCH_SIZE):
            batch = slice(start, start + BATCH_SIZE)
            details, boxes = ET.Element("items"), ET.Element("items")
            details.extend(games[batch])
            boxes.extend(editions[batch])
            save_response(db, "demo", ids[batch], ET.tostring(details, encoding="utf-8"))
            ET.ElementTree(boxes).write(output / f"{start}.xml", encoding="utf-8")


# Keep the ownership check inside the HTML so the output is a deployable site
# with no sidecar or unrelated files. Never replace an edited or foreign tree.
STAMP = re.compile(rb"\n<!-- BBGS-demo ([a-f0-9]{64}) -->\n\Z")


def fingerprint(folder):
    digest = hashlib.sha256()
    for file in sorted(folder.rglob("*")):
        if file.is_symlink() or not (file.is_dir() or file.is_file()):
            raise ValueError("演示目录包含不受支持的文件")
        digest.update(os.fsencode(file.relative_to(folder)) + b"\0")
        if file.is_file():
            data = file.read_bytes()
            if file.name == "index.html":
                data = STAMP.sub(b"", data)
            digest.update(hashlib.sha256(data).digest())
    return digest.hexdigest().encode("ascii")


def publish(site, target):
    if b"data-bbgs-demo" not in (site / "index.html").read_bytes():
        raise ValueError("只接受离线演示构建")
    if target.parent.is_symlink() or target.is_symlink():
        raise ValueError("拒绝将演示写入符号链接")
    target.parent.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=target.parent, prefix=".demo-") as tmp:
        stage = Path(tmp) / "site"
        shutil.copytree(site, stage, symlinks=True)
        stamp = fingerprint(stage)
        with (stage / "index.html").open("ab") as index:
            index.write(b"\n<!-- BBGS-demo " + stamp + b" -->\n")
        if not target.exists():
            stage.rename(target)
            return
        index = target / "index.html"
        previous = STAMP.search(index.read_bytes()) if index.is_file() and not index.is_symlink() else None
        if not previous or previous[1] != fingerprint(target):
            raise ValueError(f"保留已有或手动改过的 {target}，请移走后再构建")
        if previous[1] == stamp:
            return
        # Both paths are on the same filesystem. Atomically exchange complete
        # directories; readers never encounter a missing or partially built site.
        libc = ctypes.CDLL(None, use_errno=True)
        old, new = os.fsencode(target), os.fsencode(stage)
        if sys.platform == "darwin":
            result = libc.renamex_np(old, new, 2)  # RENAME_SWAP
        elif sys.platform == "linux" and hasattr(libc, "renameat2"):
            result = libc.renameat2(-100, old, -100, new, 2)  # AT_FDCWD, RENAME_EXCHANGE
        else:
            raise RuntimeError("当前系统不支持原子交换目录，已保留原有演示")
        if result:
            raise OSError(ctypes.get_errno(), "演示目录交换失败，原有演示已保留")


if __name__ == "__main__":
    if sys.argv[1:] == ["--publish"]:
        publish(Path("dist"), Path(__file__).resolve().parents[1] / ".benchmark/pages-demo")
    else:
        fixture(Path(sys.argv[1]))
