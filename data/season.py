"""Which season is "current"? Derived from the Jolpica calendar, never hardcoded.

The next year's calendar is usually published months before the current
season ends, so "newest published schedule" would jump to next year too
early. The current season is therefore this calendar year's, until its last
round is past (plus a few days for results to be published); only then does
it roll to next year, provided that calendar is out.
"""

from __future__ import annotations

import logging
from datetime import date, timedelta

from data.jolpica_client import JolpicaClient

logger = logging.getLogger(__name__)

SEASON_END_GRACE = timedelta(days=3)  # same slack ingest allows for late results


def _schedule(client, year: int) -> list[dict]:
    try:
        return client.get_schedule(year)
    except Exception as exc:
        logger.warning("Could not fetch the %d schedule: %s", year, exc)
        return []


def current_season(client: JolpicaClient | None = None, today: date | None = None) -> int:
    today = today or date.today()
    own_client = client is None
    client = client or JolpicaClient()
    try:
        this_year = _schedule(client, today.year)
        dates = [r["date"] for r in this_year if r.get("date")]
        if dates and date.fromisoformat(max(dates)) + SEASON_END_GRACE >= today:
            return today.year  # still running (or about to start)
        if dates and _schedule(client, today.year + 1):
            return today.year + 1  # this season is over and next year's calendar is out
        return today.year
    finally:
        if own_client:
            client.close()
