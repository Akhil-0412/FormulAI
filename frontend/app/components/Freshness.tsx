"use client";

import { useEffect, useState } from "react";
import { API_URL, useBacktest, useLatest } from "../lib/useLatest";

type Api = "checking" | "up" | "down";

/** Which round the data runs through, and whether the live API answers. */
export default function Freshness() {
    const { data, error } = useLatest();
    const [api, setApi] = useState<Api>("checking");

    useEffect(() => {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 6000);
        fetch(`${API_URL}/health`, { signal: ctl.signal })
            .then((r) => setApi(r.ok ? "up" : "down"))
            .catch(() => setApi("down"))
            .finally(() => clearTimeout(timer));
        return () => {
            clearTimeout(timer);
            ctl.abort();
        };
    }, []);

    const { data: bt } = useBacktest(data?.season ?? 2026);
    const [over, setOver] = useState(false);

    /* Season is complete when the schedule has no race date still ahead. */
    useEffect(() => {
        const season = data?.season;
        if (!season) return;
        fetch(`https://api.jolpi.ca/ergast/f1/${season}.json`)
            .then((r) => r.json())
            .then((j) => {
                const races = j?.MRData?.RaceTable?.Races ?? [];
                setOver(
                    races.length > 0 &&
                        !races.some((x: { date: string; time?: string }) =>
                            new Date(`${x.date}T${x.time || "00:00:00Z"}`).getTime() > Date.now())
                );
            })
            .catch(() => {});
    }, [data?.season]);

    /* Newest round covered by either file. */
    const fromPrediction = Number(data?.data_through?.split("_")[1]) || 0;
    const fromBacktest = bt?.length ? Math.max(...bt.map((r) => r.round)) : 0;
    const through = Math.max(fromPrediction, fromBacktest) || undefined;
    const dot =
        api === "up" ? "bg-good" : api === "down" ? "bg-warn" : "bg-fg-subtle";
    const apiText =
        api === "up" ? "Live API online" : api === "down" ? "Live API asleep" : "Checking API";

    return (
        <p className="text-[11px] sm:text-[12px] text-fg-muted text-right leading-tight min-w-0">
            <span className="block text-fg truncate">
                {error
                    ? "Forecast data unavailable"
                    : through && over
                        ? `${data?.season} season complete · data through R${through} · model v${data?.model_version}`
                    : through
                        ? `Data through round ${through} · model v${data?.model_version}`
                        : "Loading data"}
            </span>
            <span className="inline-flex items-center gap-1.5">
                <span className={`w-1.5 h-1.5 rounded-full ${dot}`} aria-hidden />
                {apiText}
            </span>
        </p>
    );
}
