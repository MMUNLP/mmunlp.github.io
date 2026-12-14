import json
import re
import subprocess
import time
from pathlib import Path
from urllib.parse import urljoin

from bs4 import BeautifulSoup


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "data" / "scholar-publications.json"

AUTHORS = [
    ("Matthew Shardlow", "RMA0XzoAAAAJ"),
    ("Xia Cui", "JUqw-JgAAAAJ"),
    ("Seun Ajao", "XAzESeUAAAAJ"),
    ("Ashley Williams", "6Vz4Yo8AAAAJ"),
    ("Sam Attwood", "z1IzKeUAAAAJ"),
    ("Naomi Adel", "BLs-bJQAAAAJ"),
    ("Filippos Ventirozos", "LCeI1s8AAAAJ"),
    ("Charlie Roadhouse", "TCNfJ_YAAAAJ"),
    ("Paula Reyero Lobo", "8XUlBtwAAAAJ"),
    ("Mkululi Sikosana", "YUWkDZIAAAAJ"),
]


def clean(value):
    return re.sub(r"\s+", " ", value or "").strip()


def fetch_profile(author_name, author_id):
    url = (
        "https://scholar.google.com/citations"
        f"?hl=en&user={author_id}&pagesize=100"
        "&view_op=list_works&sortby=pubdate"
    )
    result = subprocess.run(
        [
            "curl.exe",
            "-L",
            "--max-time",
            "30",
            "-A",
            "Mozilla/5.0",
            url,
        ],
        capture_output=True,
        check=False,
    )
    if result.returncode != 0:
        raise RuntimeError(f"curl failed for {author_name}: {result.stderr.decode(errors='replace')}")

    soup = BeautifulSoup(result.stdout.decode("utf-8", errors="replace"), "html.parser")
    works = []
    for row in soup.select("tr.gsc_a_tr"):
        title_link = row.select_one("a.gsc_a_at")
        if not title_link:
            continue
        title = clean(title_link.get_text(" ", strip=True))
        year_node = row.select_one(".gsc_a_y span")
        year = clean(year_node.get_text(" ", strip=True)) if year_node else ""
        gray_node = row.select_one(".gsc_a_t div.gs_gray")
        venue_node = row.select_one(".gsc_a_t div.gs_gray + div.gs_gray")
        venue = clean(venue_node.get_text(" ", strip=True)) if venue_node else ""
        authors_text = clean(gray_node.get_text(" ", strip=True)) if gray_node else ""
        href = title_link.get("href")
        citation_url = urljoin("https://scholar.google.com", href) if href else ""
        works.append(
            {
                "title": title,
                "publication_year": int(year) if year.isdigit() else None,
                "venue": venue,
                "authors": authors_text,
                "scholar_url": citation_url,
                "scholar_author": author_name,
                "scholar_author_id": author_id,
            }
        )
    return works


def main():
    all_works = []
    for author_name, author_id in AUTHORS:
        works = fetch_profile(author_name, author_id)
        all_works.extend(works)
        time.sleep(1)

    seen = set()
    merged = []
    for work in all_works:
        key = re.sub(r"[^a-z0-9]+", " ", work["title"].lower()).strip()
        if not key or key in seen:
            continue
        seen.add(key)
        merged.append(work)

    merged.sort(
        key=lambda work: (work["publication_year"] or 0, work["title"].lower()),
        reverse=True,
    )
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(
        json.dumps(
            {
                "source": "Google Scholar",
                "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                "works": merged,
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    print(f"Wrote {len(merged)} Google Scholar works to {OUTPUT}")


if __name__ == "__main__":
    main()
