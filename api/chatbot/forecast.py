"""What ParcFermé may say about the future, read from the published outlook.

The outlook (scripts/season_outlook.py) is rebuilt after each race and labelled
with the last race it knows. Answers are saved under that label, so everyone
gets the saved one until the next race, and then it is worked out again.
"""

from __future__ import annotations

import json
import logging
import os
import re
import time
import unicodedata
from functools import lru_cache
from pathlib import Path

import httpx

from models_v2.season_outlook import play

logger = logging.getLogger(__name__)

LOCAL = Path(__file__).resolve().parents[2] / "data" / "season_outlook.json"
REFRESH_SECONDS = 600
_loaded: tuple[float, dict] | None = None


def load() -> dict:
    """The newest outlook. FORECAST_URL lets a running server see one published after it was deployed."""
    global _loaded
    if _loaded and time.monotonic() - _loaded[0] < REFRESH_SECONDS:
        return _loaded[1]
    data = None
    url = os.environ.get("FORECAST_URL")
    if url:
        try:
            response = httpx.get(url, timeout=5, follow_redirects=True)
            response.raise_for_status()
            data = response.json()
        except (httpx.HTTPError, ValueError) as exc:
            logger.warning("Could not refresh the outlook: %s", exc)
            data = _loaded[1] if _loaded else None
    data = data or json.loads(LOCAL.read_text())
    _loaded = (time.monotonic(), data)
    return data


def label(data: dict) -> str:
    """Changes when a race is added, the model changes or the next race's forecast is updated."""
    nxt = data.get("next_race") or {}
    return f"{data['model_version']}|{data['data_through']}|{nxt.get('round')}|{nxt.get('regime')}"


# ── Matching what people type ─────────────────────────────────────────────

def _plain(text: str) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", text.replace("drv_", "")).strip()


def _match(query: str, options: dict[str, list[str]]) -> str | None:
    q = _plain(query)
    if not q:
        return None
    for exact in (True, False):
        for key, names in options.items():
            for name in map(_plain, names):
                if q == name or (not exact and (f" {q} " in f" {name} " or f" {name} " in f" {q} ")):
                    return key
    return None


def _driver(data: dict, query: str) -> str | None:
    return _match(query, {d: [d, n["name"], n["code"] or d] for d, n in data["names"].items()})


def _team(data: dict, query: str) -> str | None:
    extra = {"rb": ["racing bulls", "vcarb"], "red_bull": ["red bull racing"]}
    return _match(query, {t: [t, n, *extra.get(t, [])] for t, n in data["team_names"].items()})


# ── Answers ───────────────────────────────────────────────────────────────

@lru_cache(maxsize=256)
def _what_if(saved_as: str, season: str, moves: tuple) -> dict:
    return play(load()["seasons"][season], dict(moves))


def _swap_seats(drivers: list[dict], changes: dict[str, str | None]) -> dict[str, str | None]:
    """A team runs two cars: whoever a move pushes out takes the seat the mover left."""
    changes = dict(changes)
    home = {d["driver_id"]: d["team"] for d in drivers}
    for mover, team in list(changes.items()):
        if team is None or team == home[mover]:
            continue
        crew = [d for d in drivers if changes.get(d["driver_id"], d["team"]) == team]
        staying = [d for d in crew if d["driver_id"] not in changes]
        if len(crew) > 2 and staying:
            changes[min(staying, key=lambda d: d["driver_score"])["driver_id"]] = home[mover]
    return changes


def _pct(p: float) -> str:
    return "under 1%" if p < 0.01 else "over 99%" if p > 0.99 else f"{p * 100:.0f}%"


def _confidence(record: dict) -> str:
    share = record["favourite_won"] / record["tested"]
    level = "HIGH" if share >= 0.75 else "MEDIUM" if share >= 0.5 else "LOW"
    return (f"Confidence: {level}. Tested on {record['tested']} past seasons from the same distance, the model's "
            f"favourite won the title {record['favourite_won']} times.")


def _through(data: dict) -> str:
    year, rnd = data["data_through"].split("_")
    return f"Based on results through round {rnd} of {year}."


def next_race_text() -> str:
    data = load()
    race = data.get("next_race")
    if not race:
        return (f"{_through(data)} There is no forecast for the next race yet. "
                f"Season forecasts are available for {', '.join(data['seasons'])}.")
    podium, win = race["probabilities"], race["win_probabilities"]
    lines = [f"- {data['names'].get(d, {}).get('name', d)}: win {_pct(win.get(d, 0))}, podium {_pct(podium[d])}"
             for d in sorted(podium, key=lambda d: -win.get(d, 0))[:10]]
    return "\n".join([f"Forecast for the {race['grand_prix']} ({race['date']}), {race['regime']}. {_through(data)}", *lines])


def season_text(season: int | None = None, drivers: list[str] | None = None,
                moves: dict[str, str] | None = None) -> str:
    data = load()
    year = str(season) if season else min(data["seasons"])
    if year not in data["seasons"]:
        return (f"No forecast for {year}. Available: {', '.join(data['seasons'])}. Further ahead is not forecast: "
                "three seasons out, the model's favourite won at most 1 of 5 past titles.")
    entry = data["seasons"][year]

    changes, asked = {}, []
    for who, where in (moves or {}).items():
        driver = _driver(data, who)
        leaving = _plain(where) in {"retired", "retires", "retire", "out", "none", "leaves"}
        team = None if leaving else _team(data, where)
        if driver is None or (team is None and not leaving):
            return f"Cannot work out that what-if: '{who}' to '{where}' is not a current driver and team."
        changes[driver] = team
        asked.append(driver)
    changes = _swap_seats(entry["drivers"], changes)
    unknown = []
    for who in drivers or []:
        driver = _driver(data, who)
        asked.append(driver) if driver else unknown.append(who)

    outcome = _what_if(label(data), year, tuple(sorted(changes.items()))) if changes else entry["outcome"]
    before = {d["driver_id"]: d["title"] for d in entry["outcome"]["drivers"]}
    lines = [f"Forecast for the {year} season. {_through(data)}", _confidence(entry["track_record"])]
    if changes:
        lines.append("What-if: " + "; ".join(
            f"{data['names'][d]['name']} " + (f"moves to {data['team_names'][t]}" if t else "leaves F1")
            for d, t in changes.items()))
    elif entry["seasons_ahead"]:
        lines.append(f"Assumes today's drivers and teams stay as they are; the real {year} line-up may differ.")
    lines.append("Drivers' title chances (chance of winning any one race; points, 8-in-10 range):")
    for i, d in enumerate(outcome["drivers"]):
        if i < 6 or d["driver_id"] in asked:
            lo, _, hi = d["points"]
            was = f" (was {_pct(before[d['driver_id']])} without the change)" if d["driver_id"] in changes else ""
            lines.append(f"- {data['names'][d['driver_id']]['name']}, {data['team_names'][d['team']]}: title "
                         f"{_pct(d['title'])}{was}; any one race {_pct(d['win_a_race'])}; {lo}-{hi} points")
    lines.append("Teams' title chances: " + ", ".join(
        f"{data['team_names'][t['team']]} {_pct(t['title'])}" for t in outcome["teams"][:5]))
    lines.append("The season model does not know individual tracks, weather or tyres.")
    if unknown:
        lines.append(f"Not in the current line-up, so no forecast: {', '.join(unknown)}.")
    return "\n".join(lines)


def unsupported_percentages(answer: str, source: str) -> set[float]:
    """Percentages in an answer that the forecast did not contain."""
    find = lambda text: {float(n) for n in re.findall(r"(\d+(?:\.\d+)?)\s*(?:%|per ?cent)", text)}  # noqa: E731
    return find(answer) - find(source)
