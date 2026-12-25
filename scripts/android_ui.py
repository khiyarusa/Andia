#!/usr/bin/env python3
"""خواندن خروجی uiautomator و پیدا کردن گره بر اساس متن یا resource-id."""
import re
import sys
import xml.etree.ElementTree as ET

BOUNDS = re.compile(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]")


def iter_nodes(path):
    try:
        root = ET.parse(path).getroot()
    except Exception:
        return
    for node in root.iter("node"):
        text = node.attrib.get("text", "") or ""
        desc = node.attrib.get("content-desc", "") or ""
        rid = node.attrib.get("resource-id", "") or ""
        m = BOUNDS.match(node.attrib.get("bounds", ""))
        if not m:
            continue
        x1, y1, x2, y2 = map(int, m.groups())
        if x2 <= x1 or y2 <= y1:
            continue
        yield {
            "text": text,
            "desc": desc,
            "rid": rid,
            "x": (x1 + x2) // 2,
            "y": (y1 + y2) // 2,
            "cls": node.attrib.get("class", ""),
        }


def matches(node, needle):
    if node["rid"] == needle or node["rid"].endswith("/" + needle):
        return True
    if needle in node["text"] or needle in node["desc"]:
        return True
    return False


def main():
    if len(sys.argv) < 3:
        print("usage: android_ui.py has|coords|typed <xml> <needle>", file=sys.stderr)
        return 2
    cmd, path, needle = sys.argv[1], sys.argv[2], sys.argv[3]
    nodes = list(iter_nodes(path))
    if cmd == "has":
        return 0 if any(matches(n, needle) for n in nodes) else 1
    if cmd == "coords":
        for n in nodes:
            if matches(n, needle):
                print(f"{n['x']} {n['y']}")
                return 0
        return 1
    if cmd == "edit":
        # پیدا کردن فیلد متنی بر اساس resource-id یا ترتیب
        for n in nodes:
            if n["rid"] == needle or n["rid"].endswith("/" + needle):
                print(f"{n['x']} {n['y']}")
                return 0
        return 1
    print("دستور ناشناخته", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
