"""One-way, search-only aliases for titles such as 7连翻."""
import re

DIGITS = "零一二三四五六七八九"
HAN = re.compile(r"[\u3400-\u9fff]")
KANA = re.compile(r"[ぁ-ヿ]")
NUMBER = re.compile(r"[-−－]?[0-9０-９]+")
# Do not turn part of a decimal, range or product code into a number.
CODE_EDGE = re.compile(r"[a-zA-Z0-9０-９.．−－–—-]")


def chinese_number(n):
    if n < 10:
        return DIGITS[n]
    for size, unit in ((10**8, "亿"), (10000, "万"), (1000, "千"), (100, "百"), (10, "十")):
        if n < size:
            continue
        high, low = divmod(n, size)
        prefix = "" if n < 20 else chinese_number(high)
        if not low:
            return prefix + unit
        zero = "零" if low < size // 10 else ""
        one = "一" if 10 <= low < 20 else ""
        return prefix + unit + zero + one + chinese_number(low)


def number_alias(title):
    if not HAN.search(title) or KANA.search(title) or not NUMBER.search(title):
        return None

    def replace(match):
        raw = match.group()
        before = title[match.start()-1] if match.start() else ""
        if (CODE_EDGE.match(before) or CODE_EDGE.match(title, match.end()) or
                (raw[0] in "-－" and before.isalnum())):
            return raw
        digits = raw.lstrip("-−－")
        if len(digits) > 9 or (len(digits) > 1 and digits[0] in "0０"):
            return raw
        n = int(digits)
        if n > 3000 and n % 1000:
            return raw
        return ("负" if raw != digits else "") + chinese_number(n)

    alias = NUMBER.sub(replace, title)
    return alias if alias != title else None
