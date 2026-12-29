---
title: FormulAI Backend API
emoji: 🏎️
colorFrom: yellow
colorTo: yellow
sdk: docker
pinned: false
---

# 🏎️ F1 Podium Predictor

Predicts Formula 1 podiums with gradient-boosted learning-to-rank models over
leak-free pre-race features, and turns the scores into calibrated
probabilities with an exact Plackett-Luce layer.

## Architecture (v4)

```
Jolpica / Open-Meteo ─▶ SQLite ─▶ v4 features (features/fast_features.py)
                                      │   strictly-before-the-race history, built in ~2 s
                                      ▼
            PodiumPredictor (models_v2/podium_predictor.py)
              post-qualifying blend  ┐  LambdaMART rankers + rank-ordered logit,
              pre-qualifying blend   ┘  members picked by the walk-forward lab
                                      │
                                      ▼
            Plackett-Luce layer ─▶ P(win), P(P2), P(P3), P(podium) (sums to 3)
```

**Walk-forward results, 2022–2026 (107 races, each predicted only from earlier races):**

| After qualifying | Podium picks / 3 | Podium log-loss |
|---|---|---|
| v4 model | **2.00** | **0.213** |
| Grid order baseline | 1.99 | 0.237 |
| Legacy LTR ensemble | 1.91 | 0.282 |

Podium picks sit at the grid baseline's ceiling for every approach tested; the gain is in calibrated probabilities. Details: `reports/formulai_v4_report.html`, `reports/model_lab/summary.json`.

**Data Sources:** Jolpica API (results, qualifying, sprints, standings, pit stops) • Open-Meteo (race weather) • FastF1 / OpenF1 (live endpoints)

## Quick Start

### 1. Install

```bash
uv sync --extra dev
cp .env.example .env
```

### 2. Ingest data

```bash
# Full history (first run), then incremental top-ups
uv run python scripts/ingest_historical.py --start-year 2014 --latest --incremental
uv run python scripts/ingest_weather.py --start-year 2014 --end-year 2026
```

### 3. Backtest, train and forecast

```bash
# Walk-forward backtest of a season + forecast of the next race;
# --save-model stores the all-data model used by the API
uv run python scripts/rolling_backtest.py --test-year 2026 --save-model

# Or just train/save the production model
uv run python -m models_v2.podium_predictor
```

### 4. Compare models (optional, slow)

```bash
# One process per season/regime, then aggregate
uv run python scripts/model_lab.py run --season 2025 --regime post
uv run python scripts/model_lab.py aggregate   # -> reports/model_lab/summary.json
```

### 5. Run API + Next.js dashboard

```bash
uv run uvicorn api.main:app --reload --port 8000   # Terminal 1
cd frontend && npm run dev                          # Terminal 2
```

### Or via Docker

```bash
docker-compose up --build
```

## API Endpoints

| Endpoint | Description |
|---|---|
| `GET /health` | Health check |
| `GET /api/v1/predict/{year}/{round}/full-race` | Native LTR predictions + Plackett-Luce upset likelihoods |
| `GET /api/v1/predict/{year}/{round}/live` | LTR prior + Bayesian live updates (Live telemetry) |
| `GET /api/v1/predict/{year}/{round}/simulate` | LTR prior + Counterfactual modifiers |
| `GET /api/v1/races/{year}` | Race calendar |
| `GET /api/v1/evaluation` | Historical Backtest Accuracy |

## Features (v4, `features/fast_features.py`)

- **This weekend (post-qualifying only):** grid slot, quali position, gap to pole (%), Q1 gap, teammate grid gap, sprint result
- **Driver form:** exponentially weighted finish / points / podium / win / grid / positions gained / DNF rate, in-season points and averages, circuit history, Elo
- **Team (car) form:** the same for both cars, in-season averages, circuit history, team Elo with regression to the mean after regulation resets
- **Field-relative:** each driver's rank in this field on the key form signals
- **Context:** round, regulation-reset season flag, years into the rules era, street circuit, rain

Every rolling feature is joined with `merge_asof(..., allow_exact_matches=False)`,
so a race can only see races strictly before it (`tests/test_fast_features.py`).

## Model

- **Members:** LightGBM / XGBoost LambdaMART rankers (linear-gain top-10 relevance) and a Plackett-Luce rank-ordered logit; each regime blends z-scored member scores.
- **Probabilities:** exact Plackett-Luce over ordered top-3 triples, temperature fitted on out-of-sample races by podium log-loss.
- **Regimes:** post-qualifying (grid known) and pre-qualifying (no weekend data) are separate models; the forecast picks the one that matches what is known.
- The legacy LTR ensemble (`models_v2/ltr_ranker.py`) stays as the API's fallback.

## Tests

```bash
uv run pytest tests/ -v
```

## Runbook: season rollover (no code edits needed)

**Automatic.** Every run derives the current season from the Jolpica calendar (`data/season.py`): this year's until its last round is 3+ days past, then next year's once that calendar is published. Until then, runs are green no-ops ("No upcoming race" exits 0).

- Ingest, `automated_pipeline.py` and `check_baseline.py` switch to the new season together. The previous season is still refreshed for one more season, so its final round is not lost.
- The model retrains every run on all completed seasons (from `train_start_year`), so the finished season is in the training data from the first run after rollover.
- `rolling_backtest_<year>.json` for the new year is created on the first run; before round 1 it holds only the forecast.
- `season_outlook.json` (rest of the season and the next two) is rebuilt after every race. ParcFermé answers from it. Set `FORECAST_URL` on the API server to the published copy (`<site>/data/season_outlook.json`), or the server keeps the one it was deployed with.
- Round 1 is forecast pre-qualifying from last season's form plus the new entry list (`/<year>/constructors/<id>/drivers.json`). If that list is missing or has fewer than 10 drivers, it falls back to the last race's grid. Rookies and new constructors get the field's median form; movers keep their own history on the new team's car.

**Check in the first week of the new season.**
1. The Actions log shows `Current season: <new year>` and the run is green.
2. `frontend/public/data/latest_prediction.json` has `"season": <new year>` and round 1 with `regime: pre-qualifying`.
3. The predicted field matches the real grid (new drivers present, departed drivers absent). If the entry list was not yet published, rerun once it is.
4. After round 1: `rolling_backtest_<year>.json` gains a scored entry and the next forecast is round 2. Review the retired-year file, which should be complete.
5. Not automatic: regulation-reset years (`REG_RESET_YEARS` in `features/fast_features.py`), team rebrands (`TEAM_LINEAGE`), new circuits (`config/circuits.json`, for weather), and the hardcoded 2026 text in `dashboard/` and `api/chatbot/tools.py`.

## Automation (Cron Scheduling)

The GitHub Actions workflow (`.github/workflows/f1_pipeline.yml`) does this every 6 hours. Equivalent cron:

```bash
# Every 6 hours: top up data, backtest the season, retrain, forecast the next race
0 */6 * * * cd /path/to/F1PodiumPredictor && .venv/bin/python scripts/ingest_historical.py --start-year 2014 --latest --incremental && .venv/bin/python scripts/automated_pipeline.py >> /var/log/f1_pipeline.log 2>&1
```

## Project Layout

```
F1PodiumPredictor/
├── config/           # Settings, circuit metadata
├── data/             # API clients, DB, ingestion
├── features/         # Feature engineering (pre-race + live)
├── models_v2/        # PodiumPredictor (v4), legacy LTR ensemble, live/simulation stages
├── api/              # FastAPI application
├── frontend/         # Next.js dashboard
├── scripts/          # CLI tools (ingest, backtest, model lab, pipeline)
├── reports/          # Model lab results and model reports
└── tests/            # Test suite
```
