"""Rate-limit handling: incomplete ingests must be detected, never published."""

import json

import pandas as pd
import pytest
import httpx

import data.db as db
from data.ingest import IncompleteSeasonError, ingest_season
from data.jolpica_client import JolpicaClient, RateLimitExhausted, RequestFailed


def test_circuit_breaker_fails_fast_after_repeated_exhausted_retries(monkeypatch):
    client = JolpicaClient()
    calls = []

    def always_429(path, params=None):
        calls.append(path)
        raise RequestFailed('x')

    monkeypatch.setattr(client, "_get_with_retry", always_429)
    for _ in range(3):
        with pytest.raises(RequestFailed):
            client._get("/x")
    with pytest.raises(RateLimitExhausted):
        client._get("/y")
    assert calls == ["/x", "/x", "/x"]  # the 4th call never reached the network


class _HalfBrokenClient:
    """Season results succeed; every per-race follow-up call is rate-limited."""

    def get_schedule(self, year):
        return [{"round": "1", "date": "2026-03-01"}]

    def get_all_season_results(self, year):
        return [{
            "round": "1", "raceName": "Test GP", "date": "2026-03-01",
            "Circuit": {"circuitId": "monza", "circuitName": "Monza", "Location": {"country": "Italy"}},
            "Results": [{"position": "1", "positionText": "1", "grid": "1", "status": "Finished",
                         "points": "25", "laps": "53",
                         "Driver": {"driverId": "a", "code": "AAA", "givenName": "A", "familyName": "A"},
                         "Constructor": {"constructorId": "t1", "name": "T1"}}],
        }]

    def get_race_results(self, year, rnd):
        return [r for r in self.get_all_season_results(year) if r["round"] == str(rnd)]

    def _fail(self, *args, **kwargs):
        raise RateLimitExhausted("limit")

    get_qualifying = get_driver_standings = get_constructor_standings = _fail
    get_pit_stops = get_sprint_results = _fail


def test_season_with_failed_calls_is_reported_incomplete(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "_db_path", lambda: tmp_path / "test.db")
    with pytest.raises(IncompleteSeasonError) as info:
        ingest_season(2026, _HalfBrokenClient())
    assert info.value.failures >= 2
    # What did succeed is kept, so the retry only has to fill the gaps.
    assert len(db.query_df("SELECT * FROM results")) == 1


def test_backtest_refuses_to_publish_from_partial_data(tmp_path, monkeypatch):
    import scripts.rolling_backtest as rb

    monkeypatch.setattr(rb, "OUTPUT_DIRS", [tmp_path])
    (tmp_path / "rolling_backtest_2026.json").write_text(
        json.dumps([{"round": r, "correct": 2} for r in range(1, 16)])
    )
    frame = pd.DataFrame({"year": [2014, 2015, 2016, 2017, 2018, 2019]})

    with pytest.raises(SystemExit):  # 2020-2025 missing
        rb._check_inputs(frame, 2014, 2026, [{"round": 1, "correct": 2}])

    full = pd.DataFrame({"year": list(range(2014, 2027))})
    with pytest.raises(SystemExit):  # 3 scored races vs 15 published
        rb._check_inputs(full, 2014, 2026, [{"round": r, "correct": 1} for r in (1, 2, 3)])

    rb._check_inputs(full, 2014, 2026, [{"round": r, "correct": 1} for r in range(1, 17)])


# -- Incremental, polite ingestion --------------------------------------

def _race(rnd, date="2026-03-01"):
    r = _HalfBrokenClient().get_all_season_results(2026)[0]
    return {**r, "round": str(rnd), "date": date}


class _HealthyClient:
    """Every call succeeds; records what was fetched."""

    def __init__(self, rounds):
        self.rounds, self.calls = rounds, []

    def get_schedule(self, year):
        self.calls.append("schedule")
        return [{"round": str(r), "date": "2026-03-01"} for r in self.rounds]

    def get_all_season_results(self, year):
        self.calls.append("results")
        return [_race(r) for r in self.rounds]

    def get_race_results(self, year, rnd):
        self.calls.append(f"race{rnd}")
        return [_race(rnd)]

    def get_sprint_results(self, year, rnd=None):
        self.calls.append("sprint")
        return []

    def get_qualifying(self, year, rnd):
        self.calls.append(f"quali{rnd}")
        return []

    def get_driver_standings(self, year, rnd):
        self.calls.append(f"ds{rnd}")
        return []

    def get_constructor_standings(self, year, rnd):
        self.calls.append(f"cs{rnd}")
        return []

    def get_pit_stops(self, year, rnd):
        self.calls.append(f"pit{rnd}")
        return []


def test_completed_rounds_are_never_refetched(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "_db_path", lambda: tmp_path / "t.db")
    assert ingest_season(2026, _HealthyClient([1, 2])) == 2
    second = _HealthyClient([1, 2, 3])
    assert ingest_season(2026, second) == 1  # only round 3 is new
    per_round = [c for c in second.calls if c.startswith(("quali", "pit"))]
    assert per_round == ["quali3", "pit3"]


def test_nothing_new_is_a_cheap_successful_noop(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "_db_path", lambda: tmp_path / "t.db")
    ingest_season(2026, _HealthyClient([1, 2]))
    again = _HealthyClient([1, 2])
    assert ingest_season(2026, again) == 0  # no exception: the run succeeds
    assert again.calls == ["schedule"]  # one request, nothing else


def test_failed_round_is_retried_next_run_not_marked_complete(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "_db_path", lambda: tmp_path / "t.db")
    with pytest.raises(IncompleteSeasonError):
        ingest_season(2026, _HalfBrokenClient())
    retry = _HealthyClient([1])
    assert ingest_season(2026, retry) == 1
    assert "quali1" in retry.calls


def test_few_due_rounds_skip_the_full_season_fetch(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "_db_path", lambda: tmp_path / "t.db")
    c = _HealthyClient([1])
    ingest_season(2026, c)
    assert "results" not in c.calls and "race1" in c.calls


def test_failed_sprint_fetch_leaves_round_unmarked_then_retries(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "_db_path", lambda: tmp_path / "t.db")

    class SprintDown(_HealthyClient):
        def get_sprint_results(self, year, rnd=None):
            raise RateLimitExhausted("limit")

    with pytest.raises(IncompleteSeasonError):
        ingest_season(2026, SprintDown([1]))
    retry = _HealthyClient([1])
    assert ingest_season(2026, retry) == 1
    assert "sprint" in retry.calls


def test_round_without_results_is_not_marked_complete(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "_db_path", lambda: tmp_path / "t.db")

    class Empty(_HealthyClient):
        def get_race_results(self, year, rnd):
            return [{**_race(rnd), "Results": []}]

    with pytest.raises(IncompleteSeasonError):  # 2026-03-01 is old, so missing results = failure
        ingest_season(2026, Empty([1]))
    assert db.query_df("SELECT * FROM ingest_rounds").empty


def test_retry_after_above_cap_aborts_instead_of_retrying_early(monkeypatch):
    sleeps = []
    monkeypatch.setattr("data.jolpica_client.time.sleep", sleeps.append)
    seen = []

    def handler(req):
        seen.append(1)
        return httpx.Response(429, headers={"Retry-After": "600"})

    with pytest.raises(RequestFailed):
        _client_with(handler)._get("/x")
    assert len(seen) == 1 and max(sleeps, default=0) < 1


def _client_with(handler):
    c = JolpicaClient(base_url="https://x.test")
    c._client = httpx.Client(base_url="https://x.test", transport=httpx.MockTransport(handler))
    return c


def test_retry_after_header_is_honoured_on_429(monkeypatch):
    sleeps = []
    monkeypatch.setattr("data.jolpica_client.time.sleep", sleeps.append)
    answers = [httpx.Response(429, headers={"Retry-After": "17"}), httpx.Response(200, json={"MRData": {"ok": 1}})]
    client = _client_with(lambda req: answers.pop(0))
    assert client._get("/x") == {"ok": 1}
    assert max(sleeps) >= 17


def test_5xx_backs_off_exponentially_and_404_is_not_retried(monkeypatch):
    sleeps = []
    monkeypatch.setattr("data.jolpica_client.time.sleep", sleeps.append)
    seen = []

    def handler(req):
        seen.append(1)
        return httpx.Response(503)

    with pytest.raises(RequestFailed):
        _client_with(handler)._get("/x")
    waits = [s for s in sleeps if s >= 1]
    assert len(seen) > 2 and waits == sorted(waits) and waits[-1] > waits[0]

    seen.clear()
    with pytest.raises(httpx.HTTPStatusError):
        _client_with(lambda req: (seen.append(1), httpx.Response(404))[1])._get("/y")
    assert len(seen) == 1


def test_request_budget_stops_before_the_hourly_limit(monkeypatch):
    monkeypatch.setattr("data.jolpica_client.time.sleep", lambda s: None)
    client = _client_with(lambda req: httpx.Response(200, json={"MRData": {}}))
    client.max_requests = 3
    for _ in range(3):
        client._get("/x")
    with pytest.raises(RateLimitExhausted):
        client._get("/x")
