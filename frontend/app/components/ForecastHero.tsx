"use client";

import { useState } from "react";
import { useLatest } from "../lib/useLatest";
import { useSeason } from "../lib/useSeason";
import { resolveDriver, prettyName } from "../constants/drivers";
import DriverAvatar from "./ui/DriverAvatar";
import { Placeholder } from "./ui/Primitives";

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

const REGIME: Record<string, string> = {
    "post-qualifying": "Made after qualifying, so the grid is known.",
    "pre-qualifying": "Made before qualifying, so the grid is still an estimate.",
};

/** Next-race forecast: the one thing the site exists to say. */
export default function ForecastHero() {
    const { data, loading, error } = useLatest();
    const { season, races } = useSeason();
    const [now] = useState(() => Date.now());

    if (loading) {
        return <section className="card p-6" aria-busy><Placeholder lines={5} /></section>;
    }
    if (error || !data) {
        return (
            <section className="card p-6" role="status">
                <h2 className="h-section mb-2">Forecast unavailable</h2>
                <p className="text-[14px] text-fg-muted max-w-prose">
                    The forecast file could not be loaded. Reload the page; if it keeps
                    failing, the data pipeline has not published this round yet.
                </p>
            </section>
        );
    }

    /* The newest published forecast belongs to an earlier season: show a
       pending state for the current one instead of the stale race. */
    if (season && data.season < season) {
        const r1 = races[0];
        const when = r1 && new Date(`${r1.date}T${r1.time || "00:00:00Z"}`).toLocaleDateString("en-GB", {
            timeZone: "UTC", day: "numeric", month: "long", year: "numeric",
        });
        return (
            <section aria-labelledby="forecast-title" className="card p-6" role="status">
                <div className="kerb mb-4" aria-hidden />
                <p className="label-xs mb-3">{season} season{r1 ? ` · Round 1, ${when}` : ""}</p>
                <h1 id="forecast-title" className="h-display">{r1 ? r1.raceName : `${season} forecast`}</h1>
                <p className="mt-4 text-[14px] text-fg-muted max-w-[56ch]">
                    Forecast pending. The first {season} podium forecast is published once the
                    model has the grid data for the opening round.
                </p>
            </section>
        );
    }

    const name = data.race.race_name.replace(/\s*\(R\d+\)\s*$/, "");
    const date = new Date(data.race.date).toLocaleDateString("en-GB", {
        timeZone: "UTC",
        day: "numeric", month: "long", year: "numeric",
    });
    const stale = new Date(`${data.race.date}T23:59:59Z`).getTime() < now;
    const rows = Object.entries(data.podium_probabilities)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8);

    return (
        <section aria-labelledby="forecast-title" className="grid grid-cols-1 lg:grid-cols-[1.1fr_1fr] gap-x-10 gap-y-6 [&>*]:min-w-0">
            <div className="flex flex-col justify-between gap-6">
                <div>
                    <p className="label-xs mb-3">Round {data.race.round}, {date}</p>
                    <h1 id="forecast-title" className="h-display">{name}</h1>
                    {stale && (
                        <p className="mt-4 inline-block border border-warn/50 text-warn text-[13px] px-3 py-1.5 rounded-[3px]" role="status">
                            This race has already been run. The next forecast has not been published yet.
                        </p>
                    )}
                </div>
                <div className="border-l-2 border-accent pl-4 max-w-[46ch]">
                    <p className="text-[15px] leading-relaxed">
                        Model podium:{" "}
                        <strong className="font-semibold">
                            {data.podium.map((d) => resolveDriver(d)?.name ?? prettyName(d)).join(", ")}
                        </strong>
                        .
                    </p>
                    <p className="text-[13px] text-fg-muted mt-2 leading-relaxed">
                        {REGIME[data.regime] ?? data.regime} Podium chances add up to three
                        across the grid, so a driver at 50% finishes top three in half of
                        simulated races.
                    </p>
                </div>
            </div>

            <div className="card overflow-x-auto">
                <div className="kerb" aria-hidden />
                <table className="timing w-full text-[14px] min-w-[420px]">
                    <caption className="sr-only">Podium and win probability by driver</caption>
                    <thead>
                        <tr>
                            <th className="w-10">Pos</th>
                            <th>Driver</th>
                            <th className="text-right">Win</th>
                            <th className="w-[38%]">Podium</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map(([id, p], i) => {
                            const d = resolveDriver(id);
                            const top = data.podium.includes(id);
                            return (
                                <tr key={id} className={top ? "bg-ink-3" : ""}>
                                    <td className="num font-display text-[20px] font-bold text-fg-muted">{i + 1}</td>
                                    <td>
                                        <span className="flex items-center gap-2.5">
                                            <DriverAvatar driverKey={id} size={28} ring />
                                            <span className="min-w-0">
                                                <span className="block font-medium truncate">{d?.name ?? prettyName(id)}</span>
                                            </span>
                                        </span>
                                    </td>
                                    <td className="text-right num text-fg-muted">
                                        {pct(data.win_probabilities[id] ?? 0)}
                                    </td>
                                    <td>
                                        <span className="flex items-center gap-2">
                                            <span className="flex-1 h-2 bg-ink-4 rounded-[1px]" aria-hidden>
                                                <span
                                                    className="block h-full rounded-[1px]"
                                                    style={{
                                                        width: `${Math.min(p, 1) * 100}%`,
                                                        background: top ? "var(--color-purple)" : "var(--color-fg-subtle)",
                                                    }}
                                                />
                                            </span>
                                            <span className="num w-12 text-right font-medium">{pct(p)}</span>
                                        </span>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </section>
    );
}
