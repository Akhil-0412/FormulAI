"use client";

import { useMemo, useState } from "react";
import { useBacktest, useLatest, BacktestRound } from "../lib/useLatest";
import { DRIVERS, resolveDriver } from "../constants/drivers";
import DriverAvatar from "../components/ui/DriverAvatar";
import { EmptyState, Placeholder } from "../components/ui/Primitives";

const W = 760, H = 240, PAD = { l: 36, r: 12, t: 12, b: 28 };

function stats(id: string, all: BacktestRound[]) {
    // Rounds where the driver was not in the forecast are skipped, not counted as 0%.
    const rows = all.filter((r) => r.probabilities[id] != null);
    const probs = rows.map((r) => r.probabilities[id]);
    const podiums = rows.filter((r) => r.actual.includes(id)).length;
    const wins = rows.filter((r) => r.actual[0] === id).length;
    const called = rows.filter((r) => r.predicted.includes(id)).length;
    const avg = probs.length ? probs.reduce((a, b) => a + b, 0) / probs.length : 0;
    return { probs, podiums, wins, called, avg };
}

function Chart({ rows, a, b }: { rows: BacktestRound[]; a: string; b: string }) {
    const x = (i: number) => PAD.l + (rows.length < 2 ? 0 : (i / (rows.length - 1)) * (W - PAD.l - PAD.r));
    const y = (p: number) => PAD.t + (1 - p) * (H - PAD.t - PAD.b);
    const ca = resolveDriver(a)?.color ?? "#fff";
    const cb0 = resolveDriver(b)?.color ?? "#fff";
    const cb = cb0 === ca ? "#b56cff" : cb0;
    const series = [
        { id: a, color: ca, dash: undefined as string | undefined },
        { id: b, color: cb, dash: cb0 === ca ? "5 4" : undefined },
    ].map((s) => ({
        ...s,
        pts: rows.flatMap((r, i) => (r.probabilities[s.id] != null ? [{ r, i, p: r.probabilities[s.id] }] : [])),
    }));
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img"
            aria-label={`Forecast podium probability by round for ${resolveDriver(a)?.name} and ${resolveDriver(b)?.name}`}>
            {[0, 0.25, 0.5, 0.75, 1].map((g) => (
                <g key={g}>
                    <line x1={PAD.l} x2={W - PAD.r} y1={y(g)} y2={y(g)} stroke="rgba(255,255,255,0.08)" />
                    <text x={PAD.l - 6} y={y(g) + 4} textAnchor="end" fontSize="11" fill="#a5a49e">{g * 100}%</text>
                </g>
            ))}
            {rows.map((r, i) => (
                <text key={r.round} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="#a5a49e">{r.round}</text>
            ))}
            {series.map((s, si) => (
                <g key={`${si}-${s.id}`}>
                    <polyline fill="none" stroke={s.color} strokeWidth="2.5" strokeDasharray={s.dash}
                        points={s.pts.map(({ i, p }) => `${x(i)},${y(p)}`).join(" ")} />
                    {s.pts.map(({ r, i, p }) => {
                        const on = r.actual.includes(s.id);
                        return (
                            <circle key={r.round} cx={x(i)} cy={y(p)} r={on ? 5 : 3}
                                fill={on ? s.color : "#0e0f10"} stroke={s.color} strokeWidth="2" />
                        );
                    })}
                </g>
            ))}
        </svg>
    );
}

export default function ComparePage() {
    const { data: latest } = useLatest();
    const { data, loading, error } = useBacktest(latest?.season ?? 0);
    const rows = useMemo(() => (data ?? []).filter((r) => r.correct >= 0 && r.actual.length > 0), [data]);
    const [a, setA] = useState("max_verstappen");
    const [b, setB] = useState("antonelli");

    const sa = useMemo(() => stats(a, rows), [a, rows]);
    const sb = useMemo(() => stats(b, rows), [b, rows]);

    const renderPicker = ({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) => (
        <label className="flex flex-col gap-1.5 text-[13px] text-fg-muted">
            {label}
            <select value={value} onChange={(e) => onChange(e.target.value)}
                className="bg-ink-3 border border-line-strong rounded-[var(--radius-chip)] px-3 py-2.5 text-[15px] text-fg">
                {DRIVERS.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
        </label>
    );

    const renderColumn = ({ id, s }: { id: string; s: ReturnType<typeof stats> }) => {
        const d = resolveDriver(id);
        const next = latest?.podium_probabilities[id];
        return (
            <div className="card p-5">
                <div className="flex items-center gap-3 mb-5">
                    <DriverAvatar driverKey={id} size={56} ring />
                    <div>
                        <h2 className="h-card">{d?.name ?? id}</h2>
                        <p className="text-[13px]" style={{ color: d?.color }}>{d?.team}</p>
                    </div>
                </div>
                <dl className="grid grid-cols-2 gap-y-4 gap-x-3">
                    {[
                        ["Next race podium chance", next != null ? `${(next * 100).toFixed(1)}%` : "n/a"],
                        ["Average forecast", `${(s.avg * 100).toFixed(1)}%`],
                        ["Podiums", String(s.podiums)],
                        ["Wins", String(s.wins)],
                        ["Forecast on podium", `${s.called} races`],
                    ].map(([k, v]) => (
                        <div key={k}>
                            <dt className="label-xs">{k}</dt>
                            <dd className="font-display text-[34px] font-bold leading-none num">{v}</dd>
                        </div>
                    ))}
                </dl>
            </div>
        );
    };

    return (
        <div className="max-w-[1400px] mx-auto">
            <h1 className="h-display mb-2">Head to head</h1>
            <p className="text-[15px] text-fg-muted max-w-[60ch] mb-6">
                Two drivers, one season. The lines are the model&apos;s podium chance before each race;
                a filled dot means the driver did finish on the podium.
            </p>

            <div className="grid sm:grid-cols-2 gap-4 mb-6 max-w-[640px]">
                {renderPicker({ label: "Driver A", value: a, onChange: setA })}
                {renderPicker({ label: "Driver B", value: b, onChange: setB })}
            </div>

            {loading && <div className="card p-6"><Placeholder lines={5} /></div>}
            {error && <div className="card p-6"><EmptyState message="Season record could not be loaded." /></div>}

            {!loading && !error && (
                <>
                    {a === b && (
                        <p className="text-[13px] text-warn mb-3" role="status">Choose two different drivers to compare.</p>
                    )}
                    <div className="grid lg:grid-cols-2 gap-4 mb-4">
                        {renderColumn({ id: a, s: sa })}
                        {renderColumn({ id: b, s: sb })}
                    </div>
                    <section className="card p-5" aria-labelledby="trace">
                        <h2 id="trace" className="h-section mb-3">Podium chance by round{latest ? `, ${latest.season}` : ""}</h2>
                        <Chart rows={rows} a={a} b={b} />
                    </section>
                </>
            )}
        </div>
    );
}
