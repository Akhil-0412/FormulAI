"use client";

import { useMemo, useState } from "react";
import { useBacktest, useLatest, BacktestRound } from "../lib/useLatest";
import { DRIVERS, resolveDriver } from "../constants/drivers";
import DriverAvatar from "../components/ui/DriverAvatar";
import { EmptyState, Placeholder, SectionHeading } from "../components/ui/Primitives";
import PageHeader from "../components/PageHeader";
import ChartFrame from "../components/ui/ChartFrame";

const H = 340, PAD = { l: 44, r: 4, t: 12, b: 32 };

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

/** One pair of dots per race. The bar between them is the gap; nothing is joined across races. */
function Chart({ rows, a, b }: { rows: BacktestRound[]; a: string; b: string }) {
    const [picked, setPicked] = useState<number | null>(null);
    const sel = Math.min(picked ?? rows.length - 1, rows.length - 1);
    const shown = rows[sel];
    const y = (p: number) => PAD.t + (1 - p) * (H - PAD.t - PAD.b);
    const ca = resolveDriver(a)?.color ?? "#f3f1ec";
    const cb0 = resolveDriver(b)?.color ?? "#f3f1ec";
    // Team-mates share a colour, so the second driver turns white.
    const series = [
        { id: a, color: ca },
        { id: b, color: cb0 === ca ? "#f3f1ec" : cb0 },
    ].map((s) => ({ ...s, name: resolveDriver(s.id)?.name ?? s.id }));
    const said = (id: string) => {
        const p = shown.probabilities[id];
        return p != null ? `${(p * 100).toFixed(1)}%` : "not in forecast";
    };
    const race = shown.race_name.replace(/\s*\(R\d+\)\s*$/, "");
    const edges = (w: number): [number, number] => [PAD.l + 10, w - PAD.r - 10];

    return (
        <div>
            <ul className="flex flex-wrap gap-x-6 gap-y-2 text-[14px] mb-4" aria-label="Legend">
                {series.map((s, i) => (
                    <li key={i} className="flex items-center gap-2">
                        <span className="w-3 h-3 rounded-full" style={{ background: s.color }} aria-hidden />
                        {s.name}
                    </li>
                ))}
                <li className="text-fg-muted">Solid: finished on the podium. Ring: did not.</li>
            </ul>
            <ChartFrame
                height={H}
                count={rows.length}
                index={sel}
                onIndex={setPicked}
                label="Round shown"
                valueText={`Round ${shown.round}, ${race}: ${series.map((s) => `${s.name} ${said(s.id)}`).join(", ")}`}
                edges={edges}
            >
                {(w) => {
                    const [from, to] = edges(w);
                    const x = (i: number) => from + (rows.length < 2 ? 0 : (i / (rows.length - 1)) * (to - from));
                    const every = Math.max(1, Math.ceil((22 * rows.length) / (to - from)));
                    const r0 = w < 640 ? 4.5 : 7;
                    return (
                        <svg width={w} height={H} className="block" aria-hidden>
                            {[0, 0.25, 0.5, 0.75, 1].map((g) => (
                                <g key={g}>
                                    <line x1={PAD.l} x2={w - PAD.r} y1={y(g)} y2={y(g)} stroke="rgba(255,255,255,0.08)" />
                                    <text x={PAD.l - 8} y={y(g) + 4} textAnchor="end" fontSize="12" fill="#a5a49e">{g * 100}%</text>
                                </g>
                            ))}
                            {rows.map((r, i) => {
                                const pts = series.filter((s) => r.probabilities[s.id] != null);
                                const ys = pts.map((s) => y(r.probabilities[s.id]));
                                const on = i === sel;
                                return (
                                    <g key={r.round}>
                                        {on && <rect x={x(i) - r0 - 4} width={r0 * 2 + 8} y={PAD.t} height={H - PAD.t - PAD.b} rx="4" fill="rgba(255,255,255,0.07)" />}
                                        {ys.length === 2 && (
                                            <line x1={x(i)} x2={x(i)} y1={ys[0]} y2={ys[1]} stroke={on ? "#96958d" : "#3a3d42"} strokeWidth="3" />
                                        )}
                                        {pts.map((s, k) => (
                                            <circle key={k} cx={x(i)} cy={ys[k]} r={r0 - 1}
                                                fill={r.actual.includes(s.id) ? s.color : "#0e0f10"} stroke={s.color} strokeWidth="2" />
                                        ))}
                                        {(i % every === 0 || on) && (
                                            <text x={x(i)} y={H - 6} textAnchor="middle" fontSize="12" fontWeight={on ? 700 : 400}
                                                fill={on ? "#f3f1ec" : "#a5a49e"}
                                                opacity={!on && Math.abs(i - sel) < every ? 0 : 1}>{r.round}</text>
                                        )}
                                    </g>
                                );
                            })}
                        </svg>
                    );
                }}
            </ChartFrame>
            <div className="border-t border-line mt-4 pt-4 text-[15px]">
                <p className="h-card mb-2">R{shown.round} {race}</p>
                {series.map((s, si) => (
                    <p key={si} className="flex justify-between gap-4 py-1 max-w-[520px]">
                        <span className="text-fg-muted">{s.name}</span>
                        <span className="num font-semibold text-right">
                            {said(s.id)}{shown.actual.includes(s.id) && ", on the podium"}
                        </span>
                    </p>
                ))}
            </div>
        </div>
    );
}

export default function ComparePage() {
    const { data: latest, loading: latestLoading } = useLatest();
    const { data, loading: fileLoading, error: fileError } = useBacktest(latest?.season ?? 0);
    // Without the season there is no file to ask for yet: that is loading, not an error.
    const loading = latestLoading || (!!latest && fileLoading);
    const error = !loading && fileError;
    const rows = useMemo(() => (data ?? []).filter((r) => r.correct >= 0 && r.actual.length > 0), [data]);
    const [a, setA] = useState("max_verstappen");
    const [b, setB] = useState("antonelli");

    const sa = useMemo(() => stats(a, rows), [a, rows]);
    const sb = useMemo(() => stats(b, rows), [b, rows]);

    const renderSide = ({ id, onChange, label, right }: { id: string; onChange: (v: string) => void; label: string; right?: boolean }) => {
        const d = resolveDriver(id);
        return (
            <div className={`min-w-0 flex flex-col gap-3 ${right ? "items-end text-right" : "items-start"}`}>
                <label className="w-full max-w-[260px] flex flex-col gap-1.5 text-[13px] text-fg-muted">
                    {label}
                    <select value={id} onChange={(e) => onChange(e.target.value)}
                        className="w-full min-h-11 bg-ink-3 border border-line-strong rounded-[var(--radius-chip)] px-2 text-[15px] text-fg">
                        {DRIVERS.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                    </select>
                </label>
                <DriverAvatar driverKey={id} size={148} ring />
                <h2 className="font-display uppercase font-extrabold leading-[0.9] text-[clamp(32px,7vw,88px)] break-words max-w-full">
                    {d?.name ?? id}
                </h2>
                <p className="text-[15px] text-fg-muted">{d?.team}</p>
                <span className="block h-1.5 w-full" style={{ background: d?.color }} aria-hidden />
            </div>
        );
    };

    const chance = (id: string) => {
        const p = latest?.podium_probabilities[id];
        return p != null ? `${(p * 100).toFixed(1)}%` : "n/a";
    };
    const lines = [
        [latest ? `Podium chance, round ${latest.race.round} forecast` : "Podium chance", chance(a), chance(b)],
        ["Average podium chance", `${(sa.avg * 100).toFixed(1)}%`, `${(sb.avg * 100).toFixed(1)}%`],
        ["Podiums", String(sa.podiums), String(sb.podiums)],
        ["Wins", String(sa.wins), String(sb.wins)],
        ["Races picked for the podium", String(sa.called), String(sb.called)],
    ];
    const big = "font-display font-extrabold leading-none num text-[36px] sm:text-[64px] py-4";

    return (
        <div className="max-w-[1100px] mx-auto">
            <PageHeader
                title="Head to head"
                lead="Pick two drivers and see how the model rated them and how their races went this season."
            />

            <div className="grid grid-cols-2 gap-4 sm:gap-12">
                {renderSide({ label: "Driver A", id: a, onChange: setA })}
                {renderSide({ label: "Driver B", id: b, onChange: setB, right: true })}
            </div>
            {a === b && (
                <p className="text-[14px] text-warn mt-3" role="status">Choose two different drivers to compare.</p>
            )}

            {loading && <div className="mt-8"><Placeholder lines={5} /></div>}
            {(error || (!loading && !latest)) && (
                <div role="status"><EmptyState message="Season record could not be loaded." /></div>
            )}
            {!loading && !error && latest && !rows.length && (
                <div role="status"><EmptyState message={`No races have been scored for ${latest.season} yet.`} /></div>
            )}

            {!loading && !error && latest && rows.length > 0 && (
                <>
                    <table className="w-full table-fixed mt-2 mb-16">
                        <caption className="sr-only">{latest.season} season, driver A on the left and driver B on the right</caption>
                        <thead className="sr-only">
                            <tr>
                                <th scope="col">{resolveDriver(a)?.name ?? a}</th>
                                <th scope="col">Measure</th>
                                <th scope="col">{resolveDriver(b)?.name ?? b}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {lines.map(([k, va, vb]) => (
                                <tr key={k} className="border-b border-line">
                                    <td className={`${big} text-left`}>{va}</td>
                                    <th scope="row" className="w-[34%] px-1 text-[14px] font-medium text-fg-muted">{k}</th>
                                    <td className={`${big} text-right`}>{vb}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <section className="rise" aria-labelledby="trace">
                        <SectionHeading id="trace" title={`Podium chance by round, ${latest.season}`} />
                        <p className="text-[14px] text-fg-muted mb-4">
                            The model&apos;s podium chance before each race. Tap, hover or use the arrow keys to read a race.
                        </p>
                        <Chart rows={rows} a={a} b={b} />
                    </section>
                </>
            )}
        </div>
    );
}
