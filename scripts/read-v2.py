"""Decode local table exports only. No network, formula evaluation or row logging."""
import csv
import json
import sys
from pathlib import Path
from zipfile import ZipFile


def table(rows):
    header = [str(v or "").strip() for v in next(rows)]
    if len(header) != len(set(header)) or not all(header) or "id" not in header:
        raise ValueError("schema")
    for row in rows:
        if any(v is not None and v != "" for v in row):
            yield dict(zip(header, row, strict=True))


def read(path):
    if path.stat().st_size > 16_000_000:
        raise ValueError("size")
    if path.suffix.lower() == ".csv":
        with path.open(encoding="utf-8-sig", newline="") as stream:
            yield from table(csv.reader(stream, strict=True))
    elif path.suffix.lower() == ".xlsx":
        import openpyxl
        with ZipFile(path) as z:
            if sum(x.file_size for x in z.infolist()) > 64_000_000:
                raise ValueError("expanded size")
        book = openpyxl.load_workbook(path, read_only=True, keep_links=False)
        try:
            for sheet in book:
                if (sheet.max_column or 0) > 48 or (sheet.max_row or 0) > 10001:
                    raise ValueError("sheet size")
                yield from table(sheet.values)
        finally:
            book.close()
    else:
        raise ValueError("format")


if __name__ == "__main__":
    try:
        print(json.dumps(list(read(Path(sys.argv[1]))), ensure_ascii=False))
    except Exception:
        sys.exit("Invalid local table or missing decoder")
