"use client";

import { useState } from "react";
import { useLatest } from "../lib/useLatest";
import { useSeason } from "../lib/useSeason";
import { resolveDriver, prettyName } from "../constants/drivers";
import DriverAvatar from "./ui/DriverAvatar";
import FluidBackdrop from "./ui/FluidBackdrop";
import { Placeholder } from "./ui/Primitives";

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

/* Full-bleed, matching the off-season hero. */
const HERO = "relative isolate -mx-4 -mt-4 lg:-mx-8 lg:-mt-8 px-4 lg:px-8 pt-14 lg:pt-20 pb-12 min-h-[min(620px,72dvh)] flex flex-col justify-end";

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
        return (
            <section className={HERO} aria-busy aria-label="Loading forecast">
                <Placeholder lines={5} />
            </section>
        );
    }
    if (error || !data) {
        return (
            <section className={HERO} role="status">
                <h1 className="h-display mb-4">Forecast unavailable</h1>
                <p className="text-[16px] leading-relaxed text-fg-muted max-w-[52ch]">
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
            <section aria-labelledby="forecast-title" className={HERO} role="status">
                <p className="mb-4 text-[15px] font-semibold text-fg-muted">{season} season{r1 ? `, round 1, ${when}` : ""}</p>
                <h1 id="forecast-title" className="h-hero">{r1 ? r1.raceName : `${season} forecast`}</h1>
                <p className="mt-8 text-[17px] sm:text-[19px] leading-relaxed max-w-[52ch]">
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
        <>
            <section aria-labelledby="forecast-title" className={HERO}>
                <FluidBackdrop color={resolveDriver(data.podium[0])?.color ?? "#e10600"} />
                <p className="mb-4 text-[15px] font-semibold text-fg-muted">Round {data.race.round}, {date}</p>
                <h1 id="forecast-title" className="h-hero">{name}</h1>
                {stale && (
                    <p className="mt-6 self-start border-l-2 border-warn pl-3 text-warn text-[14px]" role="status">
                        This race has already been run. The next forecast has not been published yet.
                    </p>
                )}
                <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] items-end">
                    <p className="text-[17px] sm:text-[19px] leading-relaxed max-w-[52ch]">
                        Model podium:{" "}
                        <strong className="font-semibold text-purple">
                            {data.podium.map((d) => resolveDriver(d)?.name ?? prettyName(d)).join(", ")}
                        </strong>
                        .
                    </p>
                    <p className="text-[14px] text-fg-muted leading-relaxed max-w-[52ch]">
                        {REGIME[data.regime] ?? data.regime} Podium chances add up to three
                        across the grid, so a driver at 50% finishes top three in half of
                        simulated races.
                    </p>
                </div>
            </section>

            <div className="rise overflow-x-auto">
                <table className="timing w-full text-[14px]">
                    <caption className="sr-only">Podium and win probability by driver</caption>
                    <thead>
                        <tr>
                            <th className="w-10">Pos</th>
                            <th>Driver</th>
                            <th className="!text-right">Win</th>
                            <th className="!text-right sm:!text-left sm:w-[42%]">Podium</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map(([id, p], i) => {
                            const d = resolveDriver(id);
                            const top = data.podium.includes(id);
                            return (
                                <tr key={id}>
                                    <td className="num font-display text-[24px] font-bold text-fg-muted">{i + 1}</td>
                                    <td>
                                        <span className="flex items-center gap-2.5">
                                            <DriverAvatar driverKey={id} size={28} ring className="hidden sm:block" />
                                            <span className={top ? "font-semibold" : "text-fg-muted"}>
                                                {d?.name ?? prettyName(id)}
                                            </span>
                                        </span>
                                    </td>
                                    <td className="text-right num text-fg-muted">
                                        {pct(data.win_probabilities[id] ?? 0)}
                                    </td>
                                    <td>
                                        <span className="flex items-center justify-end gap-3">
                                            <span className="hidden sm:block flex-1 h-1.5 bg-ink-3" aria-hidden>
                                                <span
                                                    className="block h-full"
                                                    style={{
                                                        width: `${Math.min(p, 1) * 100}%`,
                                                        background: top ? "var(--color-purple)" : "var(--color-fg-subtle)",
                                                    }}
                                                />
                                            </span>
                                            <span className="num w-14 text-right font-display text-[22px] font-bold">{pct(p)}</span>
                                        </span>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </>
    );
}
