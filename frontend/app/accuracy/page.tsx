"use client";

import { useEffect, useMemo, useState } from "react";
import { useBacktest, BacktestRound } from "../lib/useLatest";
import { driverCode, resolveDriver } from "../constants/drivers";
import { useSeason } from "../lib/useSeason";
import { EmptyState, Placeholder, SectionHeading } from "../components/ui/Primitives";
import PageHeader from "../components/PageHeader";
import CallGantry from "../components/CallGantry";
import OutcomeField, { Calibration } from "../components/ui/OutcomeField";

function Pick({ id, hit, exact }: { id: string; hit: boolean; exact: boolean }) {
    return (
        <span
            title={resolveDriver(id)?.name ?? id}
            className={`num inline-block w-11 text-center text-[12px] font-semibold py-1 rounded-[3px]
                ${exact ? "bg-purple text-ink-0" : hit ? "bg-purple/25 text-fg" : "bg-ink-3 text-fg-muted"}`}
        >
            {driverCode(id)}
            {hit && <span className="sr-only">{exact ? ", right slot" : ", on the podium"}</span>}
        </span>
    );
}

function summarise(rows: BacktestRound[]) {
    const n = rows.length;
    const sum = (f: (r: BacktestRound) => number) => rows.reduce((a, r) => a + f(r), 0);
    return {
        n,
        avg: sum((r) => r.correct) / n,
        wins: sum((r) => (r.winner_correct ? 1 : 0)),
        brier: sum((r) => r.brier_score) / n,
    };
}

export default function AccuracyPage() {
    const { season, loading: seasonLoading } = useSeason();
    const [picked, setYear] = useState<number | null>(null);
    const [years, setYears] = useState<number[]>([]);
    // Tabs come from the data: probe every year from 2024 to the current season, keep what exists.
    useEffect(() => {
        if (!season) return;
        const all = Array.from({ length: season - 2024 + 1 }, (_, i) => season - i);
        Promise.all(all.map((y) =>
            fetch(`/data/rolling_backtest_${y}.json`, { method: "HEAD" }).then((r) => (r.ok ? y : null)).catch(() => null)
        )).then((r) => setYears(r.filter((y): y is number => y !== null)));
    }, [season]);
    const YEARS = years;
    const year = picked ?? years[0] ?? season ?? 0;
    const { data, loading: fileLoading, error } = useBacktest(year);
    // Until the season is known there is no file to ask for: show loading, not an error.
    const loading = seasonLoading || (year > 0 && fileLoading);
    // Skip rounds the pipeline has not scored yet (sentinel values < 0).
    const rows = useMemo(() => (data ?? []).filter((r) => r.correct >= 0 && r.actual.length > 0), [data]);
    const s = useMemo(() => (rows.length ? summarise(rows) : null), [rows]);

    return (
        <div className="max-w-[1200px] mx-auto">
            <PageHeader
                title="Scored in public"
                lead="Every race, the forecast made before the flag next to what happened. Each forecast was produced using only data available at the time (walk-forward), so the record is not flattered by hindsight."
            >
                <div role="group" aria-label="Season" className="flex flex-wrap gap-2">
                    {YEARS.map((y) => (
                        <button
                            key={y}
                            type="button"
                            aria-pressed={y === year}
                            data-active={y === year}
                            onClick={() => setYear(y)}
                            className="chip min-h-11 px-4 text-[15px] font-semibold num"
                        >
                            {y}
                        </button>
                    ))}
                </div>
            </PageHeader>

            {loading && <Placeholder lines={6} />}
            {!loading && !s && (
                <div className="border-y border-line" role="status">
                    <EmptyState
                        message={
                            !year ? "The season record could not be loaded."
                                : error ? `No accuracy record is published for ${year} yet.`
                                    : `No races have been scored for ${year} yet.`
                        }
                    />
                </div>
            )}

            {!loading && s && (
                <div key={year} className="space-y-16 lg:space-y-24">
                    <section aria-labelledby="record">
                        <h2 id="record" className="h-section mb-5">The {year} record</h2>
                        <dl className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-8 border-y border-line py-7">
                            {[
                                ["Winners called", String(s.wins), `of ${s.n}`],
                                ["Podium places right, per race", s.avg.toFixed(2), "of 3"],
                                ["Races scored", String(s.n), ""],
                                ["Brier score (lower is better)", s.brier.toFixed(3), ""],
                            ].map(([k, v, of]) => (
                                <div key={k} className="flex flex-col justify-between gap-2">
                                    <dt className="text-[14px] text-fg-muted">{k}</dt>
                                    <dd className="font-display text-[52px] sm:text-[72px] font-extrabold leading-none num">
                                        {v}
                                        {of && <span className="text-[24px] sm:text-[30px] text-fg-muted ml-2">{of}</span>}
                                    </dd>
                                </div>
                            ))}
                        </dl>
                        <p className="text-[14px] text-fg-muted mt-4 max-w-[70ch]">
                            For scale: after qualifying, simply guessing that the grid order repeats
                            also scores about 2 of 3. The model&apos;s edge is honest probabilities,
                            not a higher pick count.
                        </p>
                    </section>

                    <section className="rise" aria-labelledby="calls">
                        <SectionHeading id="calls" title="Every call, on the record" />
                        <CallGantry rounds={rows} />
                    </section>

                    <section className="rise" aria-labelledby="calibration">
                        <SectionHeading id="calibration" title="Do the percentages hold up?" />
                        <Calibration rounds={rows} />
                        <OutcomeField rounds={rows} />
                    </section>

                    <section aria-labelledby="ledger">
                        <SectionHeading id="ledger" title="Round by round" />
                        <p className="text-[14px] text-fg-muted mb-4">
                            Solid purple: right driver in the right slot. Tinted purple: on the podium, wrong slot.
                        </p>
                        <table className="timing w-full text-[14px] [&_th]:!px-1.5 [&_td]:!px-1.5 sm:[&_th]:!px-2.5 sm:[&_td]:!px-2.5">
                            <thead>
                                <tr>
                                    <th scope="col">Rd</th>
                                    <th scope="col">Grand Prix</th>
                                    <th scope="col">Forecast</th>
                                    <th scope="col">Result</th>
                                    <th scope="col" className="!text-right">Right</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((r) => (
                                    <tr key={r.round}>
                                        <td className="num text-fg-muted">{r.round}</td>
                                        <th scope="row" className="!text-[14px] !text-fg !font-medium !border-line">
                                            {r.race_name.replace(/\s*\(R\d+\)\s*$/, "")}
                                        </th>
                                        <td>
                                            <span className="flex flex-col items-start sm:flex-row gap-1">
                                                {r.predicted.map((d, i) => (
                                                    <Pick key={d} id={d} hit={r.actual.includes(d)} exact={r.actual[i] === d} />
                                                ))}
                                            </span>
                                        </td>
                                        <td>
                                            <span className="flex flex-col items-start sm:flex-row gap-1">
                                                {r.actual.map((d) => (
                                                    <Pick key={d} id={d} hit={false} exact={false} />
                                                ))}
                                            </span>
                                        </td>
                                        <td className="text-right num font-semibold">{r.correct}/3</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </section>
                </div>
            )}
        </div>
    );
}
