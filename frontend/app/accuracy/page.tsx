"use client";

import { useEffect, useMemo, useState } from "react";
import { useBacktest, BacktestRound } from "../lib/useLatest";
import { driverCode, resolveDriver } from "../constants/drivers";
import { useSeason } from "../lib/useSeason";
import { EmptyState, Placeholder } from "../components/ui/Primitives";


function Pick({ id, hit, exact }: { id: string; hit: boolean; exact: boolean }) {
    return (
        <span
            title={resolveDriver(id)?.name ?? id}
            className={`num inline-block w-[46px] text-center text-[12px] font-semibold py-1 rounded-[3px]
                ${exact ? "bg-good text-ink-0" : hit ? "bg-good/20 text-good" : "bg-ink-3 text-fg-muted"}`}
        >
            {driverCode(id)}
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
    const { season } = useSeason();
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
    const { data, loading, error } = useBacktest(year);
    // Skip rounds the pipeline has not scored yet (sentinel values < 0).
    const rows = useMemo(() => (data ?? []).filter((r) => r.correct >= 0 && r.actual.length > 0), [data]);
    const s = useMemo(() => (rows.length ? summarise(rows) : null), [rows]);

    return (
        <div className="max-w-[1400px] mx-auto">
            <div className="flex flex-wrap items-end justify-between gap-4 mb-2">
                <h1 className="h-display">Scored in public</h1>
                <div role="group" aria-label="Season" className="flex gap-1">
                    {YEARS.map((y) => (
                        <button
                            key={y}
                            aria-pressed={y === year}
                            data-active={y === year}
                            onClick={() => setYear(y)}
                            className="chip px-4 py-2 text-[14px] font-medium num"
                        >
                            {y}
                        </button>
                    ))}
                </div>
            </div>
            <p className="text-[15px] text-fg-muted max-w-[60ch] mb-8">
                Every race, the forecast made before the flag next to what happened. Each
                forecast was produced using only data available at the time (walk-forward),
                so the record is not flattered by hindsight.
            </p>

            {loading && <div className="card p-6"><Placeholder lines={6} /></div>}
            {error && (
                <div className="card p-6" role="status">
                    <EmptyState message={`No accuracy record is published for ${year} yet.`} />
                </div>
            )}

            {!loading && !error && !s && (
                <div className="card p-6" role="status">
                    <EmptyState message={`No races have been scored for ${year} yet.`} />
                </div>
            )}

            {s && (
                <>
                    <dl className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-line border border-line rounded-[var(--radius-card)] overflow-hidden mb-8">
                        {[
                            ["Races scored", String(s.n)],
                            ["Podium places right, per race", `${s.avg.toFixed(2)} / 3`],
                            ["Winners called", `${s.wins} of ${s.n}`],
                            ["Brier score (lower is better)", s.brier.toFixed(3)],
                        ].map(([k, v]) => (
                            <div key={k} className="bg-ink-2 p-5">
                                <dt className="label-xs mb-1">{k}</dt>
                                <dd className="font-display text-[48px] font-bold leading-none num">{v}</dd>
                            </div>
                        ))}
                    </dl>

                    <section className="mb-8" aria-labelledby="by-round">
                        <h2 id="by-round" className="h-section mb-3">Places right by round</h2>
                        <ol
                            className="flex items-end gap-1.5 h-28 border-b border-line-strong"
                            aria-label="Podium places correct in each round"
                        >
                            {rows.map((r) => (
                                <li
                                    key={r.round}
                                    className="flex-1 min-w-0 flex flex-col justify-end items-center h-full"
                                    title={`${r.race_name}: ${r.correct} of 3`}
                                >
                                    <span className="num text-[11px] text-fg-muted mb-1">{r.correct}</span>
                                    <span
                                        className="w-full rounded-t-[2px]"
                                        style={{
                                            height: `${Math.max(r.correct, 0.08) / 3 * 70}%`,
                                            background: r.correct >= 2 ? "var(--color-good)" : r.correct === 1 ? "var(--color-warn)" : "var(--color-accent)",
                                        }}
                                    />
                                </li>
                            ))}
                        </ol>
                        <p className="text-[12px] text-fg-muted mt-2 max-w-[70ch]">
                            For scale: after qualifying, simply guessing that the grid order repeats
                            also scores about 2 of 3. The model&apos;s edge is honest probabilities,
                            not a higher pick count.
                        </p>
                    </section>

                    <section aria-labelledby="ledger">
                        <h2 id="ledger" className="h-section mb-3">Round by round</h2>
                        <div className="card overflow-x-auto">
                            <table className="timing w-full text-[14px] min-w-[640px]">
                                <thead>
                                    <tr>
                                        <th>Rd</th>
                                        <th>Grand Prix</th>
                                        <th>Forecast</th>
                                        <th>Result</th>
                                        <th className="text-right">Right</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.map((r) => (
                                        <tr key={r.round}>
                                            <td className="num text-fg-muted">{r.round}</td>
                                            <td className="font-medium">{r.race_name.replace(/\s*\(R\d+\)\s*$/, "")}</td>
                                            <td>
                                                <span className="flex gap-1">
                                                    {r.predicted.map((d, i) => (
                                                        <Pick key={d} id={d} hit={r.actual.includes(d)} exact={r.actual[i] === d} />
                                                    ))}
                                                </span>
                                            </td>
                                            <td>
                                                <span className="flex gap-1">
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
                        </div>
                        <p className="text-[12px] text-fg-muted mt-3">
                            Solid green: right driver in the right slot. Tinted green: on the podium, wrong slot.
                        </p>
                    </section>
                </>
            )}
        </div>
    );
}
