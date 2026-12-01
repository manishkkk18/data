"""Download the two official source files into scripts/raw/ (run once; they don't change).

1. Census of India 2011, Table A-02 "Decadal variation in population 1901-2011", India level:
   every state's population at each census since 1901, on 2011 boundaries (so 1971 is the
   population of today's states, not of the states as drawn in 1971).
   Catalogue page: https://censusindia.gov.in/nada/index.php/catalog/43333
2. Report of the Technical Group on Population Projections 2011-2036 (National Commission on
   Population, MoHFW, 2019/2020). Table 21: projected population on 1 March, by state, every
   five years. https://nhm.gov.in/New_Updates_2018/Report_Population_Projection_2019.pdf
"""
from pathlib import Path
import urllib.request

RAW = Path(__file__).parent / "raw"
FILES = {
    "census_a02_india.xls": "https://censusindia.gov.in/nada/index.php/catalog/43333/download/47001",
    "population_projections_2011_2036.pdf": "https://nhm.gov.in/New_Updates_2018/Report_Population_Projection_2019.pdf",
}


def main() -> None:
    RAW.mkdir(exist_ok=True)
    for name, url in FILES.items():
        out = RAW / name
        if out.exists():
            print(f"have {name}")
            continue
        print(f"get  {url}")
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (india-from-data pipeline)"})
        with urllib.request.urlopen(req, timeout=120) as r:
            out.write_bytes(r.read())
        print(f"     -> {out} ({out.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
