"use client";

import { useEffect, useState } from "react";
import { useSeason } from "../lib/useSeason";
import { API_URL, useBacktest, useLatest } from "../lib/useLatest";

type Api = "checking" | "up" | "down";

/** Which round the data runs through, and whether the live API answers. */
export default function Freshness() {
    const { data, error } = useLatest();
    const { season, races } = useSeason();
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

    const { data: bt } = useBacktest(season ?? 0);

    /* Season is complete when the schedule has no race date still ahead. */
    const over =
        races.length > 0 &&
        !races.some((x) => new Date(`${x.date}T${x.time || "00:00:00Z"}`).getTime() > Date.now());
    const current = data?.season === season;

    /* Newest round covered by either file. */
    const fromPrediction = current ? Number(data?.data_through?.split("_")[1]) || 0 : 0;
    const fromBacktest = bt?.length ? Math.max(...bt.map((r) => r.round)) : 0;
    const through = Math.max(fromPrediction, fromBacktest) || undefined;
    const dot =
        api === "up" ? "bg-good" : api === "down" ? "bg-warn" : "bg-fg-subtle";
    const apiText =
        api === "up" ? "Live API online" : api === "down" ? "Live API asleep" : "Checking API";

    return (
        <p className="text-[12px] text-fg-muted text-right leading-tight min-w-0">
            <span className="block text-fg truncate">
                {error
                    ? "Forecast data unavailable"
                    : through && over
                        ? <><span className="hidden sm:inline">{season} season complete · data</span><span className="sm:hidden">Data</span> through R{through}<span className="hidden sm:inline"> · model v{data?.model_version}</span></>
                    : through
                        ? <>Data through R{through}<span className="hidden sm:inline"> · model v{data?.model_version}</span></>
                        : "Loading data"}
            </span>
            <span className="inline-flex items-center gap-1.5">
                <span className={`w-1.5 h-1.5 rounded-full ${dot}`} aria-hidden />
                {apiText}
            </span>
        </p>
    );
}
