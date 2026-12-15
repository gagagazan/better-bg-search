"""Cache BGG edition XML for ranked games without rebuilding the site or gameplay data."""

import argparse
import hashlib
import json
import xml.etree.ElementTree as ET
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from pathlib import Path

from benchmark.data import BATCH_SIZE, positive, write_atomic
from pipeline.catalog import read_catalog, top_ids
from pipeline.collect import digest, request_batch, state, token_for
from pipeline.names import write_json


def measurements(version):
    # Keep the same 0.001 cm precision in the index and filters.
    # The source is in inches. Never silently reinterpret a suspected unit error.
    dims = []
    for field in ("length", "width", "depth"):
        node = version.find(field)
        if node is None:
            return
        try:
            n = Decimal(node.get("value", ""))
            if not n.is_finite() or not 0 < n < 80:
                return
            dims.append(int((n * 2540).to_integral_value(rounding=ROUND_HALF_UP)))
        except InvalidOperation:
            return
    if min(dims) > 0 and 1000 <= max(dims) <= 200000:
        return tuple(dims)


def version_sources(root):
    """Reuse old samples and completed batches, even if BGG omitted some IDs."""
    sources = sorted(path for path in root.glob("samples/bgg-versions-*") if path.is_dir())
    for folder in sorted(root.glob("bgg-versions-*")):
        report = folder / "report.json"
        if not report.is_file():
            continue
        try:
            data = json.loads(report.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, UnicodeDecodeError):
            continue
        remaining = data.get("remaining") if isinstance(data, dict) else None
        if type(remaining) is int and remaining == 0:
            sources.append(folder)
    return sources


def version_ids(body, expected=None):
    """An empty <versions> is a valid result. A bare Thing response is not."""
    root = ET.fromstring(body)
    if root.tag != "items" or root.find("error") is not None:
        raise ValueError("BGG 版本响应缺少 items 或含错误信息")
    found = set()
    for item in root.findall("item"):
        game = positive(item.get("id"))
        if (game is None or game in found or (expected is not None and game not in expected)
                or item.get("type") not in ("boardgame", "boardgameexpansion")
                or item.find("versions") is None):
            raise ValueError("BGG 版本响应含意外、重复或缺少版本节点的条目")
        editions = [positive(node.get("id")) for node in item.findall("versions/item")]
        if None in editions or len(set(editions)) != len(editions):
            raise ValueError("BGG 出版版本 ID 缺失或重复")
        found.add(game)
    return found


def cached_ids(folders):
    games = set()
    for folder in folders:
        for path in sorted(folder.glob("*.xml")):
            games.update(version_ids(path.read_bytes()))
    return games


def collect_versions(db, out, targets, source_sha, token, reuse):
    # Raw XML is the checkpoint. Skipping all returned games, including those
    # without measurements, avoids re-requesting the same empty editions.
    covered = cached_ids([out, *reuse]).intersection(targets)
    pending = [game for game in targets if game not in covered]
    cached = len(covered)
    missing = []
    run = "versions-" + source_sha[:16]

    def progress():
        report = {
            "input_sha256": source_sha, "targets": len(targets), "cached_at_start": cached,
            "received": len(covered), "missing_ids": missing,
            "remaining": len(targets) - len(covered) - len(missing),
            "requests": db.execute("SELECT COUNT(*) FROM requests WHERE round_id=?", (run,)).fetchone()[0],
        }
        write_json(out / "report.json", report)

    print(f"前 {len(targets):,} 款已有 {cached:,} 款的版本记录，还需查 {len(pending):,} 款", flush=True)
    if pending and (not token or not token.isascii() or not token.isprintable() or " " in token):
        raise ValueError("采集版本信息需要有效的 BGG 应用令牌")
    # A failed retry of a missing ID must not hide a completed run from exports.
    if not pending or not (out / "report.json").is_file():
        progress()
    for offset in range(0, len(pending), BATCH_SIZE):
        batch = pending[offset:offset + BATCH_SIZE]
        body = request_batch(db, run, batch, token, versions=True)
        found = version_ids(body, set(batch))
        # Never replace an older batch if the request log has been rebuilt.
        fingerprint = hashlib.sha256(body).hexdigest()[:24]
        write_atomic(out / f"batch-{fingerprint}.xml", body)
        covered.update(found)
        missing.extend(game for game in batch if game not in found)
        progress()
        if offset % (10 * BATCH_SIZE) == 0 or offset + BATCH_SIZE >= len(pending):
            print(f"已有版本记录 {len(covered):,}/{len(targets):,} 款，未返回 {len(missing):,} 款", flush=True)
    return missing


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("catalog", type=Path)
    parser.add_argument("--out", type=Path, required=True, help="独立版本目录，例如 .data/bgg-versions-2026-12-14")
    parser.add_argument("--token-file", type=Path)
    args = parser.parse_args()
    out = args.out.resolve()
    if not out.name.startswith("bgg-versions-"):
        parser.error("--out 请使用独立的 bgg-versions-* 目录")
    reuse = [path for path in version_sources(out.parent) if path != out]
    targets = top_ids(read_catalog(args.catalog))
    with state(out) as db:
        missing = collect_versions(db, out, targets, digest(args.catalog), token_for(args), reuse)
    if missing:
        print(f"BGG 未返回 {len(missing):,} 款，重跑同一命令只补缺口。详见 {out / 'report.json'}")
    return int(bool(missing))


if __name__ == "__main__":
    raise SystemExit(main())
