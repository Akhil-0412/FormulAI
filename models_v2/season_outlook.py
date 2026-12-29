"""Season and future-season outlook: title odds up to two seasons ahead.

`PodiumPredictor` needs this week's form, so it can only speak about the next
race. This module answers "who wins the 2028 title?" by asking a narrower
question of history: standing at this point of a season, how well did what we
knew then predict the races 0, 1 or 2 seasons later?

* One rank-ordered logit per horizon, trained only on pairs that are that far
  apart. Form that stops mattering gets a smaller weight, so the forecast
  flattens with distance on its own instead of by a hand-set decay.
* Whole seasons are then simulated. A team and a driver each draw one shock
  per season (a good or bad car stays that way all year); without it, 24
  independent races average out and title odds come out far too confident.
* `track_record` replays the method on past seasons using only what was known
  at the time, so a forecast can be shown next to how often it was right.

Scores split into a team part and a driver part, which is what lets a "what if
he changes team" question be answered from the published file in under a second.
"""

from __future__ import annotations

import math

import numpy as np
import pandas as pd

from data.db import query_df
from features.fast_features import TEAM_LINEAGE, _asof, _states
from models_v2.podium_model import PLLinearModel

# Season-long shock sizes (team, driver) by seasons ahead. Set so that about 8 in
# 10 drivers' points landed inside the 80% range on past seasons; fitting them
# afresh each season from a handful of seasons gave far too narrow ranges.
# Three seasons ahead is left out: the favourite won at most 1 of 5 titles.
SPREAD = {0: (0.3, 0.5), 1: (0.6, 0.6), 2: (1.0, 0.6)}
MAX_HORIZON = max(SPREAD)
TEAM_COLS = ["t_elo", "t_finish_ewm", "t_ppr"]
DRIVER_COLS = ["d_elo", "d_vs_teammate_ewm", "d_ppr"]
COLS = TEAM_COLS + DRIVER_COLS
MODEL_VERSION = "outlook-1"
POINTS = np.array([25, 18, 15, 12, 10, 8, 6, 4, 2, 1], dtype=float)
MIN_PAIRS = 3


# ── What was known, and what then happened ────────────────────────────────

def state_at(seq: int, entries: pd.DataFrame) -> pd.DataFrame:
    """Form of each (driver_id, team) entry using races up to and including `seq`."""
    st = _states()
    t = entries.reset_index(drop=True).copy()
    t["_row"], t["seq"], t["year"] = np.arange(len(t)), seq + 1, seq // 100
    drv, team = st["driver"], st["team"]
    parts = [
        _asof(t, st["d_elo"], ["driver_id"], ["d_elo"]),
        _asof(t, drv["ewm"], ["driver_id"], ["d_vs_teammate_ewm"]),
        _asof(t, drv["season"], ["driver_id", "year"], ["d_season_pts", "d_season_races"]),
        _asof(t, st["t_elo"], ["team"], ["t_elo"]),
        _asof(t, team["ewm"], ["team"], ["t_finish_ewm"]),
        _asof(t, team["season"], ["team", "year"], ["t_season_pts", "t_season_races"]),
    ]
    x = pd.concat(parts, axis=1).sort_index()
    x["d_ppr"] = x["d_season_pts"] / x["d_season_races"]
    x["t_ppr"] = x["t_season_pts"] / x["t_season_races"]
    x = x[COLS]
    # A driver nobody has seen is average; a brand-new team starts at the back.
    worst = x[TEAM_COLS].agg({"t_elo": "min", "t_finish_ewm": "max", "t_ppr": "min"})
    x = x.fillna({**x[DRIVER_COLS].median(), **worst})
    x = (x - x.mean()) / (x.std(ddof=0) + 1e-9)
    return pd.concat([t[["driver_id", "team"]], x], axis=1)


def origin_seq(year: int, done: float) -> int:
    """The race that sat `done` of the way through a season."""
    seqs = np.sort(_states()["hist"].query("year == @year")["seq"].unique())
    return int(seqs[max(1, math.ceil(done * len(seqs))) - 1])


def pairs(horizon: int, done: float) -> dict[int, pd.DataFrame]:
    """{target season: its races, described only by form `horizon` seasons before}."""
    hist = _states()["hist"]
    years = sorted(hist["year"].unique())
    out = {}
    for y in years:
        if y - horizon not in years:
            continue
        o = origin_seq(y - horizon, done)
        races = hist[(hist["year"] == y) & (hist["seq"] > o)]
        if races.empty:
            continue
        rows = races[["seq", "driver_id", "team", "position"]].rename(columns={"position": "finish_position"})
        form = state_at(o, rows[["driver_id", "team"]].drop_duplicates())
        out[int(y)] = rows.merge(form, on=["driver_id", "team"])
    return out


# ── Model ─────────────────────────────────────────────────────────────────

def split_scores(model: PLLinearModel, x: pd.DataFrame) -> tuple[np.ndarray, np.ndarray]:
    """(team part, driver part) of each row's score."""
    z = model.scaler.transform(x[COLS]) * model.beta
    k = len(TEAM_COLS)
    return z[:, :k].sum(axis=1), z[:, k:].sum(axis=1)


def simulate(team_score, driver_score, team, n_races: int, sd_team: float, sd_driver: float,
             n_sims: int = 4000, seed: int = 0) -> dict[str, np.ndarray]:
    """Play `n_races` races `n_sims` times. Every result is indexed by driver."""
    rng = np.random.default_rng(seed)
    score = np.asarray(team_score, float) + np.asarray(driver_score, float)
    _, t = np.unique(np.asarray(team), return_inverse=True)
    n = len(score)
    season = (score + sd_team * rng.standard_normal((n_sims, t.max() + 1))[:, t]
              + sd_driver * rng.standard_normal((n_sims, n)))
    points = np.zeros((n_sims, n))
    wins, podiums = np.zeros((n_sims, n)), np.zeros((n_sims, n))
    rows = np.arange(n_sims)
    for _ in range(n_races):  # Gumbel noise makes the sort a Plackett-Luce draw
        order = np.argsort(-(season + rng.gumbel(size=(n_sims, n))), axis=1)
        for place in range(min(len(POINTS), n)):
            who = order[:, place]
            points[rows, who] += POINTS[place]
            if place == 0:
                wins[rows, who] += 1
            if place < 3:
                podiums[rows, who] += 1
    return {"points": points, "wins": wins, "podiums": podiums}


def _season_table(df: pd.DataFrame) -> pd.DataFrame:
    """One row per driver, in the team they raced for most, with points actually scored."""
    pts = df["finish_position"].map(lambda p: POINTS[int(p) - 1] if p <= len(POINTS) else 0.0)
    total = pts.groupby(df["driver_id"]).sum().rename("actual")
    main = df.groupby(["driver_id", "team"]).size().reset_index(name="n").sort_values("n", ascending=False)
    main = main.drop_duplicates("driver_id")
    form = df.drop_duplicates(["driver_id", "team"])[["driver_id", "team"] + COLS]
    return main.merge(form, on=["driver_id", "team"]).merge(total, on="driver_id").sort_values("driver_id")


def fit(train: dict[int, pd.DataFrame]) -> PLLinearModel:
    return PLLinearModel(COLS).fit(pd.concat(train.values()))


# ── Track record ──────────────────────────────────────────────────────────

def track_record(horizon: int, done: float) -> list[dict]:
    """Replay past forecasts with only the seasons finished by their origin."""
    data = pairs(horizon, done)
    rows = []
    for y, df in data.items():
        # At the origin, a pair is usable once its target season is over.
        known = {t: d for t, d in data.items() if t <= y - max(horizon, 1)}
        if len(known) < MIN_PAIRS:
            continue
        s = _season_table(df)
        sim = simulate(*split_scores(fit(known), s), s["team"], df["seq"].nunique(), *SPREAD[horizon])
        actual, pts = s["actual"].to_numpy(), sim["points"]
        # Points already banked are common knowledge at the origin.
        if horizon == 0:
            hist = _states()["hist"]
            past = hist[(hist["year"] == y) & (hist["seq"] < df["seq"].min())]
            banked = s["driver_id"].map(past.groupby("driver_id")["pts_std"].sum()).fillna(0).to_numpy()
            actual, pts = actual + banked, pts + banked
        champ = np.bincount(pts.argmax(axis=1), minlength=len(s)) / len(pts)
        lo, hi = np.percentile(pts, [10, 90], axis=0)
        top, team = int(actual.argmax()), s["team"].to_numpy()
        rows.append({
            "season": y,
            "favourite": s["driver_id"].iloc[int(champ.argmax())],
            "favourite_chance": float(champ.max()),
            "champion": s["driver_id"].iloc[top],
            "champion_chance": float(champ[top]),
            "champion_team_chance": float(champ[team == team[top]].sum()),
            "in_range": float(((actual >= lo) & (actual <= hi)).mean()),
        })
    return rows


# ── Published outlook ─────────────────────────────────────────────────────

def play(season: dict, moves: dict[str, str | None] | None = None) -> dict:
    """Title, win and podium chances for one season of the published outlook.

    `moves` answers what-ifs: {driver_id: new team id}, or None as the team for
    a driver who leaves. Needs only the published numbers, no database.
    """
    moves = moves or {}
    pace = {d["team"]: d["team_score"] for d in season["drivers"]}
    rows = [{**d, "team": moves.get(d["driver_id"], d["team"])} for d in season["drivers"]]
    rows = [d for d in rows if d["team"] is not None]
    team = np.array([d["team"] for d in rows])
    n = season["races"]
    sim = simulate([pace[t] for t in team], [d["driver_score"] for d in rows], team, n, *season["spread"])
    pts = sim["points"] + np.array([d["banked"] for d in rows])
    title = np.bincount(pts.argmax(axis=1), minlength=len(rows)) / len(pts)
    lo, mid, hi = np.percentile(pts, [10, 50, 90], axis=0)
    names = sorted(pace)
    banked = np.array([season["team_banked"].get(t, 0.0) for t in names])
    team_pts = np.stack([sim["points"][:, team == t].sum(axis=1) for t in names], axis=1) + banked
    team_title = np.bincount(team_pts.argmax(axis=1), minlength=len(names)) / len(pts)
    drivers = [{
        "driver_id": d["driver_id"], "team": d["team"],
        "title": round(float(title[i]), 4),
        "win_a_race": round(float(sim["wins"][:, i].mean() / n), 4),
        "podium_a_race": round(float(sim["podiums"][:, i].mean() / n), 4),
        "points": [int(lo[i]), int(mid[i]), int(hi[i])],
    } for i, d in enumerate(rows)]
    return {
        "drivers": sorted(drivers, key=lambda d: (-d["title"], -d["points"][1], d["driver_id"])),
        "teams": sorted(({"team": t, "title": round(float(team_title[i]), 4)} for i, t in enumerate(names)),
                        key=lambda t: (-t["title"], t["team"])),
    }


def _banked(year: int) -> tuple[pd.Series, pd.Series]:
    """Official points so far (sprints included) by driver and by team."""
    pts = query_df(
        "SELECT driver_id, constructor_id, points FROM results WHERE race_id LIKE ? "
        "UNION ALL SELECT driver_id, constructor_id, points FROM sprint_results WHERE race_id LIKE ?",
        (f"{year}_%", f"{year}_%"),
    )
    team = pts["constructor_id"].map(lambda c: TEAM_LINEAGE.get(c, c))
    return pts.groupby("driver_id")["points"].sum(), pts.groupby(team)["points"].sum()


def build_outlook(total_rounds: int, next_race: dict | None = None) -> dict:
    """Everything the chatbot may say about the future, as one JSON-ready dict.

    `total_rounds` is the length of the calendar for the season last raced.
    Contains no clock time, so rerunning on the same results changes nothing.
    """
    hist = _states()["hist"]
    last = int(hist["seq"].max())
    year, rnd = divmod(last, 100)
    done, left = min(rnd / total_rounds, 1.0), max(total_rounds - rnd, 0)

    field = hist[hist["seq"] == last][["driver_id", "constructor_id", "team"]]
    form = state_at(last, field[["driver_id", "team"]]).sort_values("driver_id")
    names = query_df("SELECT driver_id, code, full_name FROM drivers").set_index("driver_id")
    team_names = query_df("SELECT constructor_id, name FROM constructors").set_index("constructor_id")["name"]
    driver_pts, team_pts = _banked(year)

    seasons = {}
    for h in SPREAD:
        if h == 0 and left == 0:
            continue
        team_score, driver_score = split_scores(fit(pairs(h, done)), form)
        record = track_record(h, done)
        season = {
            "races": left if h == 0 else total_rounds,
            "seasons_ahead": h,
            "spread": SPREAD[h],
            "team_banked": {t: float(p) for t, p in team_pts.items()} if h == 0 else {},
            "drivers": [{
                "driver_id": d, "team": t,
                "team_score": round(float(a), 4), "driver_score": round(float(b), 4),
                "banked": float(driver_pts.get(d, 0.0)) if h == 0 else 0.0,
            } for d, t, a, b in zip(form["driver_id"], form["team"], team_score, driver_score)],
            "track_record": {
                "tested": len(record),
                "favourite_won": sum(r["favourite"] == r["champion"] for r in record),
                "average_favourite_chance": round(float(np.mean([r["favourite_chance"] for r in record])), 2),
                "points_in_range": round(float(np.mean([r["in_range"] for r in record])), 2),
            },
        }
        season["outcome"] = play(season)
        seasons[str(year + h)] = season

    return {
        "model_version": MODEL_VERSION,
        "data_through": f"{year}_{rnd}",
        "names": {d: {"name": names["full_name"].get(d, d), "code": names["code"].get(d)}
                  for d in form["driver_id"]},
        "team_names": {t: team_names.get(c, c) for c, t in
                       sorted(zip(field["constructor_id"], field["team"]))},
        "next_race": next_race,
        "seasons": seasons,
    }
