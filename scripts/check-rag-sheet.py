"""Check private CSV exports against the public release. Never print row content."""
import csv
import json
import sys
from pathlib import Path


def check(folder):
    def read(tab):
        with (folder / (tab + ".csv")).open(encoding="utf-8-sig", newline="") as stream:
            rows = list(csv.reader(stream))
        if rows[3][1:4] != ["ID V2", "Kiểm định", "Phạm vi"]:
            raise ValueError("layout")
        return [r for r in rows[4:] if len(r) > 1 and r[1]]

    base = Path(__file__).resolve().parents[1]
    guides = json.loads((base / "src/server/rag/guides.json").read_text(encoding="utf-8"))
    approved = {"PUB-" + g["id"]: g for g in guides}
    sources = read("Sources")
    urls = {r[1]: r[8] for r in sources if r[2:4] == ["VERIFIED", "SOURCE"]}
    seen = {r[1] for r in sources}
    if len(seen) != len(sources):
        raise ValueError("source ids")
    for tab in ["Knowledge", "Glossary"]:
        for r in read(tab):
            if r[1] in seen:
                raise ValueError("duplicate")
            seen.add(r[1])
            if r[2] != "VERIFIED":
                continue
            guide = approved.pop(r[1])
            if (r[3] != "STATIC" or tab != guide["kind"] or r[7] != guide["title"]
                    or r[8] != guide["text"] or urls.get(r[9]) != guide["url"]):
                raise ValueError("review mismatch")
    if approved:
        raise ValueError("missing approvals")
    print(json.dumps({"matched": len(guides), "network": False}))


if __name__ == "__main__":
    try:
        check(Path(sys.argv[1]))
    except (IndexError, KeyError, ValueError, OSError, csv.Error):
        sys.exit("Export invalid or changed. Reconcile with reviewed public guides before publishing.")
