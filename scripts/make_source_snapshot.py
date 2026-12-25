#!/usr/bin/env python3
"""ساخت JSON متن کد تولیدشده برای نمایش در پنل خروجی رابط (خروجی قطعی کدجن Rust)."""
import json
import os
import sys

TEXT_EXT = (".kt", ".kts", ".xml", ".toml", ".properties", ".md", ".pro")


def main():
    if len(sys.argv) != 3:
        print("usage: make_source_snapshot.py <generated_dir> <out_json>", file=sys.stderr)
        return 2
    root, out = sys.argv[1], sys.argv[2]
    sources = {}
    binaries = []
    for base, _, files in os.walk(root):
        for name in sorted(files):
            path = os.path.join(base, name)
            rel = os.path.relpath(path, root).replace(os.sep, "/")
            if rel.startswith("app/src/main/res/font/") or rel.startswith("app/src/main/res/drawable-nodpi/") or rel.endswith(".png") or rel.endswith(".ttf"):
                binaries.append(rel)
                continue
            if rel.endswith(TEXT_EXT):
                with open(path, encoding="utf-8") as f:
                    sources[rel] = f.read()
    payload = {"files": sources, "binaryFiles": sorted(binaries)}
    with open(out, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=1, sort_keys=True)
        f.write("\n")
    print(f"wrote {out}: {len(sources)} text files, {len(binaries)} binary files")
    return 0


if __name__ == "__main__":
    sys.exit(main())
