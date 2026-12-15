"""Read the complete BGG rankings export with its original field names."""

import csv
import math

from benchmark.data import csv_input, integer, positive


COLUMNS = (
    "id", "name", "yearpublished", "rank", "bayesaverage", "average",
    "usersrated", "is_expansion", "abstracts_rank", "cgs_rank",
    "childrensgames_rank", "familygames_rank", "partygames_rank",
    "strategygames_rank", "thematic_rank", "wargames_rank",
)
TOP_RANK = 10_000


def read_catalog(path):
    rows = {}
    with csv_input(path) as source:
        reader = csv.DictReader(source)
        if not set(COLUMNS).issubset(reader.fieldnames or ()):
            raise ValueError("BGG CSV 缺少排名导出的必要列")
        for record in reader:
            try:
                game_id = positive(record["id"])
                if game_id is None or game_id in rows or not (record["name"] or "").strip():
                    raise ValueError
                values = [game_id, record["name"]]
                for column in COLUMNS[2:]:
                    text = record[column]
                    value = None
                    if text is None:
                        raise ValueError
                    if text.strip():
                        if column in ("average", "bayesaverage"):
                            value = float(text)
                            if not math.isfinite(value) or not 0 <= value <= 10:
                                raise ValueError
                        else:
                            value = integer(text)
                            if value is None or (column != "yearpublished" and value < 0):
                                raise ValueError
                    if column == "is_expansion" and value not in (0, 1):
                        raise ValueError
                    values.append(value)
            except (ValueError, TypeError) as exc:
                raise ValueError(f"BGG CSV 第 {reader.line_num} 行的记录无效或 ID 重复") from exc
            rows[game_id] = tuple(values)
    if not rows:
        raise ValueError("BGG CSV 没有游戏记录")
    return rows


def top_ids(rows):
    selected = (row for row in rows.values()
                if row[7] == 0 and row[3] is not None and 1 <= row[3] <= TOP_RANK)
    return [row[0] for row in sorted(selected, key=lambda row: (row[3], row[0]))]


EXPANSION_LIMIT = 10_000


def expansion_ids(rows):
    """Use raw player averages, then publication year and ID, never a synthetic rank."""
    def order(row):
        game_id, _, year, _, _, average = row[:6]
        return (not average, -(average or 0), not year, -(year or 0), game_id)

    eligible = (row for row in rows.values() if row[7] == 1)
    return [row[0] for row in sorted(eligible, key=order)[:EXPANSION_LIMIT]]
