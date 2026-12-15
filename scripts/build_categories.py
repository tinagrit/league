#!/usr/bin/env python3
import argparse
import json
import re
from pathlib import Path
from urllib.request import Request, urlopen

WIKI_RAW_URL = "https://wiki.leagueoflegends.com/en-us/Module:ItemData/data?action=raw"
WIKI_API_URL = "https://wiki.leagueoflegends.com/en-us/api.php?action=query&prop=revisions&titles=Module%3AItemData%2Fdata&rvprop=content&rvslots=main&format=json"
DDRAGON = "https://ddragon.leagueoflegends.com"
CLASSES = ("fighter", "marksman", "assassin", "mage", "tank", "support")


def download(url):
    request = Request(url, headers={"User-Agent": "LoLShopCategoryBuilder/1.0"})
    with urlopen(request, timeout=30) as response:
        return response.read().decode("utf-8-sig")


def fetch_wiki_source():
    try:
        source = download(WIKI_RAW_URL)
        if 'return {' in source and '["menu"]' in source:
            return source
        raise ValueError("Wiki raw url didnt return lua source")
    except Exception as exc:
        print(f"wiki fetch err ({exc})")
        payload = json.loads(download(WIKI_API_URL))
        pages = payload["query"]["pages"]
        page = next(iter(pages.values()))
        slot = page["revisions"][0]["slots"]["main"]
        source = slot.get("*") or slot.get("content")
        if not isinstance(source, str):
            raise ValueError("no readable Lua source")
        return source


def lua_braces(source):
    i = 0
    while i < len(source):
        if source.startswith("--", i):
            m = re.match(r"--\[(=*)\[", source[i:])
            if m:
                closing = "]" + m.group(1) + "]"
                end = source.find(closing, i + len(m.group(0)))
                i = len(source) if end < 0 else end + len(closing)
            else:
                end = source.find("\n", i)
                i = len(source) if end < 0 else end + 1
            continue
        if source[i] in ("'", '"'):
            quote = source[i]
            i += 1
            while i < len(source):
                if source[i] == "\\":
                    i += 2
                elif source[i] == quote:
                    i += 1
                    break
                else:
                    i += 1
            continue
        if source[i] == "[":
            m = re.match(r"\[(=*)\[", source[i:])
            if m:
                closing = "]" + m.group(1) + "]"
                end = source.find(closing, i + len(m.group(0)))
                i = len(source) if end < 0 else end + len(closing)
                continue
        if source[i] in "{}":
            yield i, source[i]
        i += 1


def parse_wiki_categories(source):
    root = re.search(r"\breturn\s*\{", source)
    if not root:
        raise ValueError("Could not locate Lua 'return {' table")

    result = {}
    depth = 0
    item_start = None
    item_name = None
    for pos, brace in lua_braces(source):
        if pos < root.end() - 1:
            continue
        if brace == "{":
            depth += 1
            if depth == 2:
                line_start = source.rfind("\n", 0, pos) + 1
                prefix = source[line_start:pos]
                match = re.fullmatch(r'\s*\["((?:\\.|[^"\\])+)"\]\s*=\s*', prefix)
                if match:
                    item_start = pos
                    item_name = match.group(1)
        else:
            if depth == 2 and item_start is not None:
                body = source[item_start:pos + 1]
                id_match = re.search(r'(?m)^\s*\["id"\]\s*=\s*(\d+)\s*,?', body)
                menu_match = re.search(r'\["menu"\]\s*=\s*\{([^{}]*)\}', body, re.S)
                if id_match and menu_match:
                    item_id = id_match.group(1)
                    menu = menu_match.group(1)
                    classes = [name for name in CLASSES
                               if re.search(r'\["' + name + r'"\]\s*=\s*true\b', menu)]
                    if classes:
                        if item_id in result and result[item_id] != classes:
                            print(f"Warning: duplicate wiki ID {item_id} ({item_name})")
                        result[item_id] = classes
                item_start = None
                item_name = None
            depth -= 1
            if depth == 0:
                break
    if not result:
        raise ValueError("No item classes found")
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--patch", help="Specific Data Dragon patch (default: latest)")
    parser.add_argument("--items", type=Path, help="Use existing Data Dragon item.json")
    parser.add_argument("--lua", type=Path, help="Use downloaded wiki Lua source")
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().with_name("categories.json"))
    args = parser.parse_args()

    source = args.lua.read_text(encoding="utf-8") if args.lua else fetch_wiki_source()
    wiki_categories = parse_wiki_categories(source)

    if args.items:
        ddragon = json.loads(args.items.read_text(encoding="utf-8"))
    else:
        patch = args.patch or json.loads(download(f"{DDRAGON}/api/versions.json"))[0]
        print(f"Data Dragon patch: {patch}")
        ddragon = json.loads(download(f"{DDRAGON}/cdn/{patch}/data/en_US/item.json"))

    categories = {}
    missing = []
    for item_id, item in sorted(ddragon["data"].items(), key=lambda x: int(x[0])):
        gold = item.get("gold") or {}
        if not (item.get("maps", {}).get("11") is True
                and gold.get("purchasable") is True
                and gold.get("total", 0) > 0
                and item.get("inStore") is not False
                and not item.get("requiredChampion")):
            continue
        classes = wiki_categories.get(item_id, [])
        categories[item_id] = classes
        if not classes:
            missing.append(f"{item_id}: {item['name']}")

    args.output.write_text(json.dumps(categories, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Saved {len(categories)} items to {args.output}")
    print(f"Classified: {len(categories) - len(missing)}; missing categories: {len(missing)}")
    if missing:
        print("Missing (first 30):", ", ".join(missing[:30]))


if __name__ == "__main__":
    main()
