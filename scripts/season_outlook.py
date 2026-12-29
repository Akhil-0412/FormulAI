"""CLI script — publish the rest-of-season and future-season outlook.

Run by scripts/automated_pipeline.py after the next-race forecast, which it
bundles in. Everything the chatbot says about the future comes from this file,
and its `data_through` label is what expires the answers saved from it.

Output:
    data/season_outlook.json
    frontend/public/data/season_outlook.json
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

os.environ.setdefault("OMP_NUM_THREADS", "4")
os.environ.setdefault("KMP_DUPLICATE_LIB_OK", "TRUE")

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from data.db import query_df  # noqa: E402
from data.jolpica_client import JolpicaClient  # noqa: E402
from models_v2.season_outlook import build_outlook  # noqa: E402

OUTPUT_DIRS = [ROOT / "data", ROOT / "frontend" / "public" / "data"]


def published_next_race(last_raced: tuple[int, int]) -> dict | None:
    """The forecast rolling_backtest.py published, unless that race has been run."""
    for path in sorted((ROOT / "data").glob("rolling_backtest_*.json"), reverse=True):
        year = int(path.stem.rsplit("_", 1)[1])
        for e in json.loads(path.read_text()):
            if e.get("is_future") and (year, e["round"]) > last_raced:
                return {"season": year, **{k: e.get(k) for k in (
                    "round", "grand_prix", "date", "regime", "probabilities", "win_probabilities")}}
    return None


def main() -> None:
    row = query_df(
        "SELECT r.year, MAX(r.round) AS round FROM races r JOIN results x ON x.race_id = r.race_id "
        "WHERE x.status != 'Pending' GROUP BY r.year ORDER BY r.year DESC LIMIT 1").iloc[0]
    year, rnd = int(row["year"]), int(row["round"])
    client = JolpicaClient()
    try:
        total = len(client.get_schedule(year))
    finally:
        client.close()
    if total < rnd:  # an empty or partial calendar would misjudge how much is left
        raise SystemExit(f"Not publishing: calendar lists {total} rounds but {rnd} have been run")

    text = json.dumps(build_outlook(total, published_next_race((year, rnd))), indent=1)
    for out in OUTPUT_DIRS:
        (out / "season_outlook.json").write_text(text)
        print(f"Saved {out / 'season_outlook.json'}")


if __name__ == "__main__":
    main()
