"""The pipeline must roll into a new season with no code edits (offline tests)."""

import json
from datetime import date

import numpy as np
import pandas as pd
import pytest

import data.db as db
import data.upcoming as upcoming
import features.fast_features as ff
from data.ingest import ingest_season
from data.season import current_season
from models_v2.podium_predictor import PodiumPredictor


# -- current season ------------------------------------------------------

class _Calendars:
    def __init__(self, **by_year):
        self.by_year = {int(k[1:]): v for k, v in by_year.items()}

    def get_schedule(self, year):
        if isinstance(self.by_year.get(year), Exception):
            raise self.by_year[year]
        return [{"round": str(i), "date": d} for i, d in enumerate(self.by_year.get(year, []), 1)]


C2026 = ["2026-03-08", "2026-12-06"]
C2027 = ["2027-03-07", "2027-12-05"]


@pytest.mark.parametrize("today, calendars, expected", [
    (date(2026, 6, 1), dict(y2026=C2026, y2027=C2027), 2026),    # 2027 calendar already out, 2026 still running
    (date(2026, 12, 7), dict(y2026=C2026, y2027=C2027), 2026),   # final race just run: results may be late
    (date(2026, 12, 11), dict(y2026=C2026, y2027=C2027), 2027),  # season over, new calendar out
    (date(2026, 12, 11), dict(y2026=C2026), 2026),               # season over, no calendar yet: stay (no-op)
    (date(2027, 1, 5), dict(y2027=C2027), 2027),
    (date(2026, 6, 1), dict(y2026=RuntimeError("down")), 2026),  # API down: fall back to the calendar year
])
def test_current_season(today, calendars, expected):
    assert current_season(_Calendars(**calendars), today) == expected


# -- ingest -------------------------------------------------------------

def test_ingest_of_a_new_season_without_results_is_a_green_noop(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "_db_path", lambda: tmp_path / "t.db")
    client = _Calendars(y2999=["2999-03-07"])
    assert ingest_season(2999, client) == 0


def test_incremental_ingest_still_refreshes_last_season_after_rollover():
    from scripts.ingest_historical import _can_skip
    assert not _can_skip(2026, season=2027, logged=True)  # final round may have been ingested late
    assert _can_skip(2025, season=2027, logged=True)
    assert not _can_skip(2025, season=2027, logged=False)


# -- pipeline -----------------------------------------------------------

def _run_pipeline(tmp_path, monkeypatch, year, backtest):
    import scripts.automated_pipeline as ap

    (tmp_path / "data").mkdir()
    (tmp_path / "data" / f"rolling_backtest_{year}.json").write_text(json.dumps(backtest))
    cmds = []
    monkeypatch.setattr(ap, "ROOT", tmp_path)
    monkeypatch.setattr(ap, "current_season", lambda: year)
    monkeypatch.setattr(ap.subprocess, "run", lambda cmd, check: cmds.append(cmd))
    return ap.main(), cmds


def test_pipeline_targets_the_derived_season_and_noops_when_no_race_is_left(tmp_path, monkeypatch):
    code, cmds = _run_pipeline(tmp_path, monkeypatch, 2026, [{"round": 1, "correct": 2}])
    assert code == 0 and cmds[0][cmds[0].index("--test-year") + 1] == "2026"
    assert cmds[1][1].endswith("season_outlook.py")  # the coming seasons are still forecast
    assert not (tmp_path / "frontend").exists()  # nothing published


def test_pipeline_publishes_the_new_seasons_first_race(tmp_path, monkeypatch):
    future = {"round": 1, "is_future": True, "race_name": "X GP (R1)", "predicted": ["a"], "regime": "pre-qualifying"}
    code, cmds = _run_pipeline(tmp_path, monkeypatch, 2027, [future])
    assert code == 0 and "2027" in cmds[0]
    out = json.loads((tmp_path / "frontend/public/data/latest_prediction.json").read_text())
    assert out["season"] == 2027 and out["race"]["round"] == 1


def test_retraining_check_accepts_a_new_season_with_no_results_yet():
    import scripts.rolling_backtest as rb
    frame = pd.DataFrame({"year": list(range(2014, 2027))})  # 2026 complete, 2027 empty
    rb._check_inputs(frame, 2014, 2027, [])  # must not refuse


# -- a changed grid ------------------------------------------------------

DRIVERS = ("a", "b", "c", "d")
TEAMS = ("t1", "t1", "t2", "t2")


def _tables():
    rng = np.random.default_rng(0)
    races, results = [], []
    for i in range(1, 7):
        year, rnd = (2025, i) if i <= 3 else (2026, i - 3)
        rid = f"{year}_{rnd}"
        races.append(dict(race_id=rid, year=year, round=rnd, circuit_id="monza", race_date=""))
        for pos, idx in enumerate(rng.permutation(4), start=1):
            results.append(dict(race_id=rid, driver_id=DRIVERS[idx], constructor_id=TEAMS[idx],
                                grid=pos, position=pos, points=0.0, status="Finished"))
    races = pd.DataFrame(races)
    races["seq"] = races["year"] * 100 + races["round"]
    return {"races": races, "results": pd.DataFrame(results),
            "quali": pd.DataFrame(columns=["race_id", "driver_id", "constructor_id", "quali_pos",
                                           "q1_sec", "q2_sec", "q3_sec"]),
            "weather": pd.DataFrame(columns=["race_id", "precipitation_prob"])}


@pytest.fixture
def new_grid(monkeypatch):
    states = ff.states_from_tables(_tables())
    monkeypatch.setattr(ff, "_states", lambda: states)
    # 2027 R1: "a" moves t1 -> t2, "e" is a rookie, "newteam" is a brand-new constructor.
    entries = pd.DataFrame({
        "race_id": "2027_1", "circuit_id": "monza", "grid": np.nan,
        "driver_id": ["a", "b", "c", "d", "e", "f"],
        "constructor_id": ["t2", "t1", "t2", "t1", "t1", "newteam"],
    })
    return entries


def test_new_season_grid_gets_priors_not_nans(new_grid):
    f = ff.build_features(new_grid).set_index("driver_id")
    assert f.loc["e", "d_races"] == 0 and f.loc["f", "d_races"] == 0
    form = ["d_finish_ewm", "d_points_ewm", "d_grid_ewm", "t_finish_ewm", "t_points_ewm", "t_grid_ewm"]
    assert not f[form].isna().any().any()          # rookie and new constructor get a neutral prior
    assert not f[[c for c in ff.PREQUALI_FEATURES if c.startswith("rank_")]].isna().any().any()
    # The mover is scored on his new team's car, and keeps his own career form.
    assert f.loc["a", "t_finish_ewm"] == f.loc["c", "t_finish_ewm"]
    assert f.loc["a", "d_races"] == 6


def test_forecast_for_a_changed_grid_does_not_crash(new_grid):
    frame = ff.build_training_frame(2025)
    model = PodiumPredictor(members={"post": ["base_grid"], "pre": ["base_season_points"]},
                            train_start=2025).fit(frame, calibrate=False)
    pred = model.predict(ff.build_features(new_grid), regime="pre")
    assert set(pred["driver_id"]) == set("abcdef")
    assert pred["p_podium"].sum() == pytest.approx(3.0, abs=1e-6)
    assert pred["p_podium"].notna().all()


# -- the new season's entry list -----------------------------------------

class _PreSeasonClient:
    def __init__(self, entries):
        self._entries = entries

    def get_schedule(self, year):
        return [{"round": "1", "raceName": "Opener GP", "date": "2027-03-07",
                 "Circuit": {"circuitId": "albert_park", "Location": {"country": "Australia"}}}]

    def get_qualifying(self, year, rnd):
        return []

    def get_season_entries(self, year):
        if isinstance(self._entries, Exception):
            raise self._entries
        return self._entries


def _pre_season(monkeypatch, entries):
    monkeypatch.setattr(upcoming, "_completed_rounds", lambda year: set())
    old_grid = pd.DataFrame({"driver_id": [f"old{i}" for i in range(20)],
                             "constructor_id": "old_team"})
    monkeypatch.setattr(upcoming, "_latest_field", lambda year: old_grid)
    return upcoming.find_upcoming_race(2027, _PreSeasonClient(entries))


def test_pre_season_entries_come_from_the_new_seasons_list(monkeypatch):
    entries = [(f"drv{i}", f"team{i // 2}") for i in range(22)]
    up = _pre_season(monkeypatch, entries)
    assert up.race_id == "2027_1" and not up.has_qualifying
    assert set(up.entries["driver_id"]) == {d for d, _ in entries}


@pytest.mark.parametrize("entries", [RuntimeError("no entry list yet"), [], [("x", "y")]])
def test_pre_season_falls_back_to_last_known_grid(monkeypatch, entries):
    up = _pre_season(monkeypatch, entries)
    assert set(up.entries["driver_id"]) == {f"old{i}" for i in range(20)}
