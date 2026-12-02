"""Download the Election Commission of India's Lok Sabha statistical reports into raw/eci/.

Source: https://www.eci.gov.in/statistical-reports ("General Election to Loksabha").
Each 1977-2019 file on old.eci.gov.in sits behind a "Download Terms" page whose only term is
a disclaimer ("These reports are developed on the basis of information provided by Chief
Electoral Officers of States and UTs"); this script accepts it the way the button does.
2024 is served directly by the new site.

Files (constituency-level results, 13 elections):
  1977-2004  full statistical reports (Vol I, II[, III]), PDF with text
  2009       Constituency Wise Detailed Result, PDF
  2014/2019  Constituency Wise Detailed Result, Excel (+ PDF)
  2024       33. Constituency Wise Detailed Result, Excel (+ PDF)

Run from apps/elections/seats/scripts/:  python fetch.py
"""
from __future__ import annotations

import html
import re
import urllib.request
from http.cookiejar import CookieJar
from pathlib import Path

OUT = Path(__file__).parent / "raw" / "eci"
UA = {"User-Agent": "Mozilla/5.0 (india-from-data pipeline)"}

OLD = "https://old.eci.gov.in/files/file/"
FILE_PAGES = {
    "1977": "4116-general-election-1977-vol-i-ii/",
    "1980": "4117-general-election-1980-vol-i-ii/",
    "1984": "4118-general-election-1984-vol-i-ii/",
    "1985": "4119-general-election-1985-vol-i-ii/",
    "1989": "4120-general-election-1989-vol-i-ii/",
    "1991": "4121-general-election-1991-vol-i-ii/",
    "1992": "4122-general-election-1992-vol-i-ii/",
    "1996": "4123-general-election-1996-vol-i-ii/",
    "1998": "4124-general-election-1998-vol-i-ii/",
    "1999": "4125-general-election-1999-vol-i-ii-iii/",
    "2004": "4126-general-election-2004-vol-i-ii-iii/",
    "2009": "2857-constituency-wise-detailed-result/",
    "2014": "2785-constituency-wise-detailed-result/",
    "2019": "13539-33-constituency-wise-detailed-result/",  # includes Vellore PC
}
NEW_2024 = "https://www.eci.gov.in/eci-backend/public/all_files/GE-2024-statistical-report/"
FILES_2024 = ["33-Constituency-Wise-Detailed-Result.xls", "33-Constituency-Wise-Detailed-Result.pdf"]
# ECI's "Performance of National Parties" tables, used by validate.py to check 2009-2024
# (1977-2004 have the same table inside Vol I).
NATPARTY_PAGES = {
    "2009": "2881-performance-of-national-parties/",
    "2014": "2820-performance-of-national-parties/",
    "2019": "13565-20-performance-of-national-parties/",
}
NATPARTY_2024 = "20-PERFORMANCE-OF-NATIONAL-PARTY.xls"

opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(CookieJar()))


def get(url: str) -> tuple[bytes, dict]:
    with opener.open(urllib.request.Request(url, headers=UA), timeout=600) as r:
        return r.read(), dict(r.headers)


def links(page: bytes, pattern: str) -> list[str]:
    text = page.decode("utf-8", "replace")
    found = re.findall(r"""href=['"]([^'"]*%s[^'"]*)['"]""" % pattern, text)
    return sorted({html.unescape(u) for u in found})


def filename(headers: dict) -> str | None:
    cd = next((v for k, v in headers.items() if k.lower() == "content-disposition"), "")
    m = re.search(r'filename="?([^";]+)', cd)
    return m.group(1) if m else None


def save(year: str, body: bytes, name: str, prefix: str = "GE") -> None:
    out = OUT / f"{prefix}{year}_{name.replace(' ', '_')}"
    out.write_bytes(body)
    print(f"  {out.name} ({len(body):,} bytes)")


def fetch_old(year: str, page: str, prefix: str = "GE") -> None:
    terms, _ = get(f"{OLD}{page}?do=download")
    agree = links(terms, r"do=download&(?:amp;)?confirm=1&(?:amp;)?csrfKey=[0-9a-f]+")
    if not agree:
        raise RuntimeError(f"{year}: no 'Agree & Download' link")
    body, headers = get(agree[0])
    if filename(headers):  # a single file comes straight back
        save(year, body, filename(headers), prefix)
        return
    for url in links(body, r"do=download&(?:amp;)?r=\d+"):  # several volumes: one link each
        part, h = get(url)
        save(year, part, filename(h) or url.rsplit("r=", 1)[-1].split("&")[0], prefix)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for year, page in FILE_PAGES.items():
        if list(OUT.glob(f"GE{year}_*")):
            print(f"have {year}")
            continue
        print(f"get  {year}")
        fetch_old(year, page)
    for name in FILES_2024:
        if (OUT / f"GE2024_{name}").exists():
            print(f"have 2024 {name}")
            continue
        body, _ = get(NEW_2024 + name)
        save("2024", body, name)
    for year, page in NATPARTY_PAGES.items():
        if not list(OUT.glob(f"NP{year}_*")):
            print(f"get  {year} national parties")
            fetch_old(year, page, prefix="NP")
    if not list(OUT.glob("NP2024_*")):
        body, _ = get(NEW_2024 + NATPARTY_2024)
        save("2024", body, NATPARTY_2024, prefix="NP")
    # DataMeet's 2008-delimitation constituency boundaries (simplified for web; CC0 1.0).
    dm = OUT.parent / "datameet" / "india_pc_2019_simplified.geojson"
    if not dm.exists():
        dm.parent.mkdir(parents=True, exist_ok=True)
        body, _ = get("https://raw.githubusercontent.com/datameet/maps/master/parliamentary-constituencies/india_pc_2019_simplified.geojson")
        dm.write_bytes(body)
        print(f"  {dm.name} ({len(body):,} bytes)")


if __name__ == "__main__":
    main()
