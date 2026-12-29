"""Check exactly the Git index, both in pre-commit and after CI checkout."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory
from time import monotonic

HOOK = ".githooks/pre-commit"
# Reject local inputs even when added with git add -f. Public site data lives
# on the deployment branch. Do not print matched text in a CI log.
LOCAL = re.compile(
    r"(?:^|/)(?:\.env|\.dev\.vars|\.npmrc|\.data|\.benchmark|\.wrangler|node_modules|dist|"
    r"bgg-token|credentials|secrets?)(?:[./]|$)"
    r"|\.(?:sqlite\d*.*|db|sql|csv|xlsx?|xml|jsonl|zip|gz|log|token|key|pem|p12|pfx)$", re.I)
SECRET = re.compile(
    r"-----BEGIN [A-Z ]*PRIVATE KEY-----|Bearer\s+[\w.-]{16,}"
    r"|(?:BGG_TOKEN|_authToken)\s*[:=]\s*['\x22]?[\w.-]{16,}"
    r"|\b(?:gh[pousr]_|github_pat_)[a-zA-Z0-9_]{32,}"
    r"|https?://[^\s/]+:[^\s/]+@", re.I)
JSON_FILES = {"package.json", "package-lock.json", "web/terms.json"}


def snapshot(root):
    entries = subprocess.check_output(["git", "ls-files", "--stage", "-z"]).decode().split("\0")
    names = []
    for entry in entries[:-1]:
        header, name = entry.split("\t", 1)
        mode, _, stage = header.split()
        if stage != "0" or mode != ("100755" if name == HOOK else "100644"):
            raise SystemExit(f"检查文件模式或合并冲突 {name}")
        if LOCAL.search(name) or (name.lower().endswith(".json") and name not in JSON_FILES):
            raise SystemExit(f"不应提交本机数据或凭据文件 {name}")
        names.append(name)
    if HOOK not in names:
        raise SystemExit(f"暂存区缺少 {HOOK}")
    subprocess.run(["git", "checkout-index", "--all", "--prefix", str(root) + os.sep], check=True)
    return names


def check_file(root, name):
    path = root / name
    if path.suffix in {".png", ".webp"}:
        with path.open("rb") as image:
            head = image.read(12)
        if (path.suffix == ".png" and head.startswith(b"\x89PNG\r\n\x1a\n")) or (
                path.suffix == ".webp" and head[:4] == b"RIFF" and head[8:] == b"WEBP"):
            return
        raise SystemExit(f"图片格式与扩展名不符 {name}")
    try:
        text = path.read_text(encoding="utf-8")
    except UnicodeDecodeError:
        raise SystemExit(f"请检查非源码文件 {name}") from None
    if name == "web/tests/share.test.mjs":
        text = text.replace("http://" + "person:secret@example.test/", "")
    if SECRET.search(text):
        raise SystemExit(f"发现疑似凭据，请检查 {name}")
    if path.suffix == ".py":
        compile(text, name, "exec")
    elif path.suffix in {".js", ".mjs"}:
        subprocess.run(["node", "--check", "--", name], cwd=root, check=True)
    elif name in JSON_FILES:
        try:
            json.loads(text)
        except json.JSONDecodeError as error:
            raise SystemExit(f"{name} {error}") from None
    elif name == HOOK:
        subprocess.run(["sh", "-n", name], cwd=root, check=True)


def test_counts(log):
    python = [int(n) for n in re.findall(r"^Ran (\d+) tests? in ", log, re.M)]
    node = dict(re.findall(r"^# (tests|pass|skipped|todo) (\d+)$", log, re.M))
    if (len(python) != 2 or not all(python) or "skipped=" in log or not int(node.get("pass", 0))
            or node.get("tests") != node.get("pass")):
        raise ValueError("单测收录为空或有跳过项，请检查 Python 和 Node 测试范围")
    # Node can count each empty test file as a pass after filtering.
    for case in ("a published v5 backup", "published v1 and v2", "published CSV and XLSX"):
        if not re.search(r"^ok \d+ - " + re.escape(case), log, re.M):
            raise ValueError(f"缺少兼容性用例 {case}")
    return sum(python), int(node["pass"])


def test(root):
    # Keep npm test usable without Git. Request TAP here to distinguish a
    # successful run from a skipped suite or an accidental empty selection.
    env = dict(os.environ, NODE_OPTIONS="--test-reporter=tap")
    env.pop("PYTHONPATH", None)
    run = subprocess.run(["npm", "test"], cwd=root, env=env, text=True,
                         stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    if run.returncode:
        print(run.stdout, file=sys.stderr)
        raise SystemExit(run.returncode)
    try:
        python, node = test_counts(run.stdout)
    except ValueError as error:
        print(run.stdout, file=sys.stderr)
        raise SystemExit(str(error)) from None
    print(f"通过 {python} 项 Python 和 {node} 项 Node 测试，含备份、分享和表格兼容性")


def main():
    start = monotonic()
    with TemporaryDirectory(prefix="bbgs-check-") as folder:
        root = Path(folder)
        names = snapshot(root)
        # Check whitespace against the empty tree even in a shallow CI checkout.
        empty = subprocess.check_output(["git", "hash-object", "-t", "tree", "--stdin"], input=b"").strip()
        with ThreadPoolExecutor(max_workers=6) as pool:
            list(pool.map(lambda name: check_file(root, name), names))
        subprocess.run(["git", "diff", "--cached", "--check", empty, "--"], check=True)
        print(f"已检查 {len(names)} 个暂存文件，用时 {monotonic()-start:.2f} 秒")
        # Use the staged rules and staged inputs, even during a partial commit.
        subprocess.run(["node", root / "tools/lint.mjs", "--snapshot", root, *names], check=True)
        test(root)
    print(f"提交检查共用时 {monotonic()-start:.2f} 秒")


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as error:
        sys.exit(error.returncode)
