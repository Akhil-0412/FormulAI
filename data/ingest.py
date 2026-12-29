"""Ingestion orchestrator — pulls from Jolpica + FastF1 into the SQLite DB."""

from __future__ import annotations

import logging
import re
from datetime import date, datetime, timedelta, timezone
from typing import Any

from data.db import (
    get_connection,
    init_db,
    upsert_constructor,
    upsert_driver,
    upsert_pit_stop,
    upsert_qualifying,
    upsert_race,
    upsert_result,
    upsert_sprint_result,
    upsert_standings,
)
from data.jolpica_client import JolpicaClient

logger = logging.getLogger(__name__)


class IncompleteSeasonError(RuntimeError):
    """Some API calls for the season failed; what did succeed is stored.

    Raised after the whole season has been attempted, so a caller can record
    the season as unfinished and retry it on the next run.
    """

    def __init__(self, year: int, failures: int, races: int):
        super().__init__(f"{year}: {failures} API call(s) failed across {races} races")
        self.year, self.failures, self.races = year, failures, races


def _parse_lap_time(time_str: str | None) -> float | None:
    """Convert 'M:SS.mmm' to seconds."""
    if not time_str:
        return None
    match = re.match(r"(\d+):(\d+\.\d+)", time_str)
    if match:
        return int(match.group(1)) * 60 + float(match.group(2))
    return None


def _circuit_key(circuit_id: str) -> str:
    """Normalise Jolpica circuit ID to our circuits.json key."""
    mapping = {
        "bahrain": "bahrain", "jeddah": "jeddah", "albert_park": "albert_park",
        "suzuka": "suzuka", "shanghai": "shanghai", "miami": "miami",
        "imola": "imola", "monaco": "monaco", "villeneuve": "montreal",
        "catalunya": "barcelona", "red_bull_ring": "spielberg",
        "silverstone": "silverstone", "hungaroring": "hungaroring",
        "spa": "spa", "zandvoort": "zandvoort", "monza": "monza",
        "baku": "baku", "marina_bay": "singapore", "americas": "cota",
        "rodriguez": "mexico_city", "interlagos": "interlagos",
        "las_vegas": "las_vegas", "losail": "lusail", "yas_marina": "yas_marina",
    }
    return mapping.get(circuit_id, circuit_id)


# A race that ran in the last few days may simply not be in Jolpica yet; that
# is "not ready", not a failure. Older than this and it counts as missing.
_RESULTS_GRACE = timedelta(days=3)
_PER_ROUND_MAX = 3  # at most this many due rounds are fetched one by one


def _completed_rounds(year: int) -> set[int]:
    with get_connection() as conn:
        rows = conn.execute("SELECT race_id FROM ingest_rounds WHERE substr(race_id, 1, 4) = ?", (str(year),))
        return {int(r[0].split("_")[1]) for r in rows}


def _mark_round_complete(race_id: str) -> None:
    with get_connection() as conn:
        conn.execute("INSERT OR REPLACE INTO ingest_rounds (race_id, completed_at) VALUES (?, ?)",
                     (race_id, datetime.now(timezone.utc).isoformat(timespec="seconds")))


def ingest_season(year: int, client: JolpicaClient | None = None) -> int:
    """Ingest the rounds of a season that are not yet in the database.

    One schedule call finds the rounds that have been run; rounds already
    recorded in `ingest_rounds` are never fetched again, so a run with nothing
    new costs a single request and succeeds. A round that fails is left
    unrecorded (retried next run) and IncompleteSeasonError is raised.

    Returns:
        Number of races ingested this call.
    """
    if client is None:
        client = JolpicaClient()

    init_db()
    today = date.today()
    done = _completed_rounds(year)
    due = {int(r["round"]): r for r in client.get_schedule(year)
           if r.get("date") and date.fromisoformat(r["date"]) <= today and int(r["round"]) not in done}
    if not due:
        logger.info("%d: nothing new to ingest", year)
        return 0

    failures = 0
    if len(due) <= _PER_ROUND_MAX:  # avoid re-paginating the whole season for a few rounds
        fetched = []
        for rnd in sorted(due):
            try:
                fetched += client.get_race_results(year, rnd)
            except Exception as exc:
                failures += 1
                logger.error("Failed to fetch results for %d R%d: %s", year, rnd, exc)
    else:
        fetched = client.get_all_season_results(year)
    # A race with no Results rows is "not published yet", never ingested or completed.
    races = [r for r in fetched if int(r["round"]) in due and r.get("Results")]
    logger.info("Ingesting %d new races for %d (rounds %s)", len(races), year, sorted(due))

    count = 0
    clean_rounds = []  # fully ingested; marked complete only once sprints succeed too
    for race_data in races:
        try:
            round_failures = _ingest_single_race(year, race_data, client)
            count += 1
            failures += round_failures
            if not round_failures:
                clean_rounds.append(int(race_data["round"]))
        except Exception as exc:
            failures += 1
            logger.error("Failed to ingest %s %d R%s: %s",
                         race_data.get("raceName", "?"), year, race_data.get("round", "?"), exc)

    got = {int(r["round"]) for r in races}
    for rnd, sched in sorted(due.items()):
        if rnd not in got and date.fromisoformat(sched["date"]) < today - _RESULTS_GRACE:
            failures += 1
            logger.error("%d R%d ran on %s but Jolpica has no results for it", year, rnd, sched["date"])

    logger.info("Ingested %d/%d races for %d", count, len(due), year)
    sprints_ok = year < 2021 or _ingest_sprints(year, client)  # sprints started in 2021
    if not sprints_ok:
        failures += 1
    else:
        for rnd in clean_rounds:
            _mark_round_complete(f"{year}_{rnd}")
    if failures:
        raise IncompleteSeasonError(year, failures, len(due))
    return count


def _ingest_sprints(year: int, client: JolpicaClient) -> bool:
    """Sprint results, keyed to the weekend's Grand Prix race_id.

    Only weekends whose race is already ingested are stored (races is the
    FK parent); an upcoming weekend's sprint is read live by data.upcoming.
    """
    try:
        sprints = client.get_sprint_results(year)
    except Exception as exc:
        logger.warning("No sprint data for %d: %s", year, exc)
        return False
    with get_connection() as conn:
        known = {r[0] for r in conn.execute("SELECT race_id FROM races WHERE year = ?", (year,))}
        n = 0
        for race in sprints:
            race_id = f"{year}_{int(race['round'])}"
            if race_id not in known:
                continue
            for res in race.get("SprintResults", []):
                upsert_sprint_result(conn, {
                    "race_id": race_id,
                    "driver_id": res.get("Driver", {}).get("driverId", ""),
                    "constructor_id": res.get("Constructor", {}).get("constructorId", ""),
                    "grid": _safe_int(res.get("grid")),
                    "position": _safe_int(res.get("position")),
                    "status": res.get("status", ""),
                    "points": _safe_float(res.get("points")),
                })
                n += 1
    logger.info("Ingested %d sprint result rows for %d", n, year)
    return True


def _ingest_single_race(year: int, race_data: dict, client: JolpicaClient) -> int:
    """Ingest one race's results, qualifying, standings, and pit stops.

    Returns the number of follow-up API calls that failed (0 = complete).
    """
    round_num = int(race_data["round"])
    race_id = f"{year}_{round_num}"
    circuit_data = race_data.get("Circuit", {})
    circuit_id = circuit_data.get("circuitId", "")

    with get_connection() as conn:
        # ── Race ────────────────────────────────────────────────────
        upsert_race(conn, {
            "race_id": race_id,
            "year": year,
            "round": round_num,
            "circuit_id": _circuit_key(circuit_id),
            "circuit_name": circuit_data.get("circuitName", ""),
            "country": circuit_data.get("Location", {}).get("country", ""),
            "race_date": race_data.get("date", ""),
            "total_laps": None,
        })

        # ── Results ─────────────────────────────────────────────────
        for result in race_data.get("Results", []):
            driver = result.get("Driver", {})
            constructor = result.get("Constructor", {})
            driver_id = driver.get("driverId", "")
            constructor_id = constructor.get("constructorId", "")

            upsert_driver(conn, {
                "driver_id": driver_id,
                "code": driver.get("code", ""),
                "full_name": f"{driver.get('givenName', '')} {driver.get('familyName', '')}".strip(),
                "nationality": driver.get("nationality", ""),
            })

            upsert_constructor(conn, {
                "constructor_id": constructor_id,
                "name": constructor.get("name", ""),
                "nationality": constructor.get("nationality", ""),
            })

            pos_text = result.get("positionText", "")
            pos = _safe_int(result.get("position"))
            upsert_result(conn, {
                "race_id": race_id,
                "driver_id": driver_id,
                "constructor_id": constructor_id,
                "grid": _safe_int(result.get("grid")),
                "position": pos,
                "position_text": pos_text,
                "status": result.get("status", ""),
                "points": _safe_float(result.get("points")),
                "laps_completed": _safe_int(result.get("laps")),
                "fastest_lap_rank": _safe_int(
                    result.get("FastestLap", {}).get("rank") if result.get("FastestLap") else None
                ),
                "is_podium": 1 if pos and pos <= 3 else 0,
            })

    ok = [
        _ingest_qualifying(year, round_num, race_id, client),
        _ingest_standings(year, round_num, race_id, client),  # snapshot before this race
        _ingest_pit_stops(year, round_num, race_id, client),
    ]
    return ok.count(False)


def _ingest_qualifying(year: int, round_num: int, race_id: str, client: JolpicaClient) -> bool:
    """Ingest qualifying results for a race. False if the API call failed."""
    try:
        quali_races = client.get_qualifying(year, round_num)
    except Exception as exc:
        logger.warning("No qualifying data for %s: %s", race_id, exc)
        return False

    if not quali_races:
        return True  # Jolpica genuinely has none (e.g. much of 2021)

    with get_connection() as conn:
        for result in quali_races[0].get("QualifyingResults", []):
            driver_id = result.get("Driver", {}).get("driverId", "")
            constructor_id = result.get("Constructor", {}).get("constructorId", "")
            upsert_qualifying(conn, {
                "race_id": race_id,
                "driver_id": driver_id,
                "constructor_id": constructor_id,
                "position": _safe_int(result.get("position")),
                "q1_sec": _parse_lap_time(result.get("Q1")),
                "q2_sec": _parse_lap_time(result.get("Q2")),
                "q3_sec": _parse_lap_time(result.get("Q3")),
            })
    return True


def _ingest_standings(year: int, round_num: int, race_id: str, client: JolpicaClient) -> bool:
    """Ingest championship standings snapshot before a race. False if the API call failed."""
    # Use previous round's standings as the "before race" snapshot
    prev_round = round_num - 1
    if prev_round < 1:
        return True  # No standings before first race

    try:
        driver_standings = client.get_driver_standings(year, prev_round)
        constructor_standings = client.get_constructor_standings(year, prev_round)
    except Exception as exc:
        logger.warning("No standings for %s R%d: %s", year, prev_round, exc)
        return False

    # Build constructor standings lookup
    constructor_lookup: dict[str, tuple[float, int]] = {}
    for cs in constructor_standings:
        cid = cs.get("Constructor", {}).get("constructorId", "")
        constructor_lookup[cid] = (
            _safe_float(cs.get("points")),
            _safe_int(cs.get("position")),
        )

    with get_connection() as conn:
        for ds in driver_standings:
            driver_id = ds.get("Driver", {}).get("driverId", "")
            # Jolpica returns Constructors as a list
            constructors = ds.get("Constructors", [])
            cid = constructors[0].get("constructorId", "") if constructors else ""
            c_pts, c_pos = constructor_lookup.get(cid, (None, None))

            upsert_standings(conn, {
                "race_id": race_id,
                "driver_id": driver_id,
                "points": _safe_float(ds.get("points")),
                "position": _safe_int(ds.get("position")),
                "constructor_id": cid,
                "constructor_pts": c_pts,
                "constructor_pos": c_pos,
            })
    return True


def _ingest_pit_stops(year: int, round_num: int, race_id: str, client: JolpicaClient) -> bool:
    """Ingest pit stop data for a race. False if the API call failed."""
    try:
        pit_stops = client.get_pit_stops(year, round_num)
    except Exception as exc:
        logger.warning("No pit stop data for %s: %s", race_id, exc)
        return False

    with get_connection() as conn:
        for pit in pit_stops:
            upsert_pit_stop(conn, {
                "race_id": race_id,
                "driver_id": pit.get("driverId", ""),
                "stop_number": _safe_int(pit.get("stop")),
                "lap": _safe_int(pit.get("lap")),
                "duration_sec": _safe_float(pit.get("duration")),
            })
    return True


def _safe_int(val: Any) -> int | None:
    if val is None:
        return None
    try:
        return int(val)
    except (ValueError, TypeError):
        return None


def _safe_float(val: Any) -> float | None:
    if val is None:
        return None
    try:
        return float(val)
    except (ValueError, TypeError):
        return None


def backfill_seasons(start: int = 2018, end: int | None = None) -> None:
    """Backfill historical data for multiple seasons.
    
    Args:
        start: Start year (inclusive)
        end: End year (inclusive); default the current season
    """
    from data.season import current_season

    client = JolpicaClient()
    end = end or current_season(client)
    logger.info("Starting backfill for seasons %d to %d...", start, end)
    
    total_races = 0
    for year in range(start, end + 1):
        try:
            count = ingest_season(year, client=client)
            total_races += count
        except Exception as exc:
            logger.error("Failed to backfill season %d: %s", year, exc)
            
    logger.info("Backfill complete. Ingested %d total races across %d seasons.", total_races, end - start + 1)
