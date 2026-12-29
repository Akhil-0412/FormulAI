"use client";

import { useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import type { RoundResult } from "../../lib/season";
import { driverCode, prettyName, resolveDriver } from "../../constants/drivers";
import ChartFrame from "./ChartFrame";

/**
 * The season in two graphs. Points only ever climb, so the title race can be
 * drawn as lines. Finishing positions jump about, so they are a grid of tiles:
 * joined up, 22 of them can only ever be a tangle.
 */

const TOP = 5;
const ROWS = 10;
const H = 400;
const PAD_T = 14, PAD_B = 30, PAD_L = 38;
const NEUTRAL = "#96958d";

const nameOf = (id: string) => resolveDriver(id)?.name ?? prettyName(id);
const colorOf = (id: string) => resolveDriver(id)?.color ?? NEUTRAL;

/** Black or white, whichever reads better on `hex`. */
function inkOn(hex: string) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return r * 0.299 + g * 0.587 + b * 0.114 > 140 ? "#09090a" : "#ffffff";
}

export default function SeasonForm({
    rounds,
    labels,
    projection = [],
}: {
    rounds: RoundResult[];
    labels: string[];
    /** The model's podium for the next race, first to third. Empty when it hasn't been scored. */
    projection?: string[];
}) {
    const [picked, setPicked] = useState<string | null>(null);
    const [at, setAt] = useState<number | null>(null);
    const [all, setAll] = useState(false);
    const reduce = useReducedMotion();

    const drivers = useMemo(() => {
        const ids = new Set(rounds.flatMap((r) => Object.keys(r.finishers)));
        const rows = [...ids].map((id) => {
            let sum = 0;
            return { id, totals: rounds.map((r) => (sum += r.points[id] ?? 0)) };
        });
        rows.sort((a, b) => b.totals[b.totals.length - 1] - a.totals[a.totals.length - 1]);
        // Team-mates share a colour, so the one behind gets a lighter tint of it.
        const used = new Set<string>();
        return rows.map((d) => {
            const base = colorOf(d.id);
            const color = used.has(base) ? `color-mix(in srgb, ${base} 45%, white)` : base;
            used.add(base);
            return { ...d, base, color };
        });
    }, [rounds]);

    const last = rounds.length - 1;
    const sel = Math.min(at ?? last, last);
    const front = drivers.filter((d, i) => i < TOP || d.id === picked);
    const standing = [...front].sort((a, b) => b.totals[sel] - a.totals[sel]);
    const top = Math.max(100, Math.ceil(drivers[0].totals[last] / 100) * 100);
    const y = (p: number) => PAD_T + (1 - p / top) * (H - PAD_T - PAD_B);

    return (
        <div>
            <p className="text-[14px] text-fg-muted mb-5 max-w-[68ch]">
                Points from Grands Prix, added up round by round. Sprint points are not included.
            </p>

            <ChartFrame
                height={H}
                count={rounds.length}
                index={sel}
                onIndex={setAt}
                label="Title race, round"
                valueText={`${rounds[sel].raceName}: ${standing.map((d) => `${nameOf(d.id)} ${d.totals[sel]}`).join(", ")}`}
                edges={(w) => [PAD_L, w - (w < 640 ? 64 : 168)]}
            >
                {(w) => {
                    const small = w < 640;
                    const right = w - (small ? 64 : 168);
                    const x = (i: number) => PAD_L + (last ? (i / last) * (right - PAD_L) : 0);
                    const path = (t: number[]) => t.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p).toFixed(1)}`).join("");
                    const every = Math.ceil(34 / Math.max(1, (right - PAD_L) / Math.max(1, last)));

                    // End labels keep 20px apart; a thin leader joins each to its line.
                    const ends = [...front]
                        .sort((a, b) => b.totals[last] - a.totals[last])
                        .map((d) => ({ d, line: y(d.totals[last]), text: 0 }));
                    ends.forEach((e, i) => { e.text = Math.max(e.line, i ? ends[i - 1].text + 20 : 0); });
                    for (let i = ends.length - 1, floor = H - PAD_B; i >= 0; i--, floor -= 20) {
                        ends[i].text = Math.min(ends[i].text, floor);
                    }

                    return (
                        <>
                            <svg width={w} height={H} className="block" aria-hidden>
                                <defs>
                                    <linearGradient id="lead-wash" x1="0" x2="0" y1="0" y2="1">
                                        <stop offset="0" stopColor={drivers[0].base} stopOpacity="0.2" />
                                        <stop offset="1" stopColor={drivers[0].base} stopOpacity="0" />
                                    </linearGradient>
                                </defs>
                                {Array.from({ length: top / 100 + 1 }, (_, i) => i * 100).map((p) => (
                                    <g key={p}>
                                        <line x1={PAD_L} x2={right} y1={y(p)} y2={y(p)} stroke="rgba(255,255,255,0.08)" />
                                        <text x={PAD_L - 10} y={y(p) + 4} textAnchor="end" fontSize="12" fill="#a5a49e">{p}</text>
                                    </g>
                                ))}
                                {labels.map((l, i) => i % every === 0 && (
                                    <text key={i} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="#a5a49e">{l}</text>
                                ))}
                                <motion.path
                                    d={`${path(drivers[0].totals)}L${x(last)} ${y(0)}L${x(0)} ${y(0)}Z`}
                                    fill="url(#lead-wash)"
                                    initial={reduce ? false : { opacity: 0 }}
                                    whileInView={{ opacity: 1 }}
                                    viewport={{ once: true }}
                                    transition={{ duration: 0.6, delay: 0.7 }}
                                />
                                <line x1={x(sel)} x2={x(sel)} y1={PAD_T} y2={H - PAD_B} stroke="rgba(255,255,255,0.35)" />
                                {[...front].reverse().map((d) => (
                                    <g key={d.id} opacity={picked && d.id !== picked ? 0.35 : 1}>
                                    <motion.path
                                        d={path(d.totals)}
                                        fill="none"
                                        stroke={d.color}
                                        strokeWidth={d.id === picked ? 3.5 : 2.5}
                                        strokeLinejoin="round"
                                        strokeLinecap="round"
                                        initial={reduce ? false : { pathLength: 0 }}
                                        whileInView={{ pathLength: 1 }}
                                        viewport={{ once: true }}
                                        transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
                                    />
                                    </g>
                                ))}
                                {front.map((d) => (
                                    <circle key={d.id} cx={x(sel)} cy={y(d.totals[sel])} r="5" fill={d.color} stroke="#0e0f10" strokeWidth="2" />
                                ))}
                                {ends.map(({ d, line, text }) => (
                                    <g key={d.id} opacity={picked && d.id !== picked ? 0.55 : 1}>
                                        <path d={`M${right + 7} ${line}L${right + 16} ${text}`} stroke={d.color} strokeWidth="1.5" fill="none" />
                                        <text x={right + 21} y={text + 4.5} fontSize="13" fontWeight="600" fill="#f3f1ec">
                                            {small ? driverCode(d.id) : nameOf(d.id)}
                                            {!small && <tspan fill="#a5a49e" fontWeight="500" dx="6">{d.totals[last]}</tspan>}
                                        </text>
                                    </g>
                                ))}
                            </svg>
                            {at !== null && (
                                <div
                                    aria-hidden
                                    className="card-raised pointer-events-none absolute top-3 w-[210px] p-3 text-[13px]"
                                    style={x(sel) > w / 2 ? { right: w - x(sel) + 14 } : { left: x(sel) + 14 }}
                                >
                                    <p className="font-semibold mb-1.5">{rounds[sel].raceName}</p>
                                    {standing.map((d) => (
                                        <p key={d.id} className="flex items-center gap-2 py-0.5">
                                            <span className="w-3 h-[3px] shrink-0" style={{ background: d.color }} />
                                            <span className="text-fg-muted truncate">{nameOf(d.id)}</span>
                                            <span className="num font-semibold ml-auto">{d.totals[sel]}</span>
                                        </p>
                                    ))}
                                </div>
                            )}
                        </>
                    );
                }}
            </ChartFrame>

            <h3 className="h-card mt-12 mb-2">Every finish</h3>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mb-4 text-[13px] text-fg-muted">
                {[["Win", 100], ["Podium", 50], ["Points", 18]].map(([l, pct]) => (
                    <span key={l} className="inline-flex items-center gap-2">
                        <span className="w-4 h-4 rounded-[3px]" style={{ background: `color-mix(in srgb, #f3f1ec ${pct}%, #0e0f10)` }} aria-hidden />
                        {l}
                    </span>
                ))}
                <span>Choose a driver to follow them in the chart.</span>
            </div>
            <div className="overflow-x-auto pb-2">
                <table className="finish-grid num">
                    <caption className="sr-only">Finishing position for each driver in each round</caption>
                    <thead>
                        <tr>
                            <th scope="col"><span className="sr-only">Driver</span></th>
                            {labels.map((l, i) => (
                                <th key={i} scope="col" className="text-[11px] font-medium text-fg-muted" title={rounds[i].raceName}>{l}</th>
                            ))}
                            {projection.length > 0 && <th scope="col" className="text-[11px] font-medium text-purple" title="The model's podium for the next race">Next</th>}
                        </tr>
                    </thead>
                    <tbody>
                        {(all ? drivers : drivers.slice(0, ROWS)).map((d) => (
                            <tr key={d.id}>
                                <th scope="row">
                                    <button
                                        type="button"
                                        aria-pressed={picked === d.id}
                                        onClick={() => setPicked((p) => (p === d.id ? null : d.id))}
                                        className={`flex items-center gap-2 w-full h-full pr-3 text-left text-[13px] font-semibold whitespace-nowrap
                                            ${picked === d.id ? "text-fg underline underline-offset-4" : "text-fg-muted hover:text-fg"}`}
                                    >
                                        <span className="w-1 h-4 shrink-0" style={{ background: d.base }} aria-hidden />
                                        <span className="sm:hidden">{driverCode(d.id)}</span>
                                        <span className="hidden sm:inline">{nameOf(d.id)}</span>
                                    </button>
                                </th>
                                {rounds.map((r) => {
                                    const p = r.finishers[d.id];
                                    const pct = !p || p > 10 ? 0 : p === 1 ? 100 : p <= 3 ? 50 : 18;
                                    return (
                                        <td
                                            key={r.round}
                                            style={pct ? {
                                                background: `color-mix(in srgb, ${d.base} ${pct}%, #0e0f10)`,
                                                color: pct === 100 ? inkOn(d.base) : "#f3f1ec",
                                            } : undefined}
                                        >
                                            {p ?? "–"}
                                        </td>
                                    );
                                })}
                                {projection.length > 0 && (
                                    <td className={projection.includes(d.id) ? "!text-purple shadow-[inset_0_0_0_1.5px_var(--color-purple)]" : ""}>
                                        {projection.includes(d.id) ? projection.indexOf(d.id) + 1 : ""}
                                    </td>
                                )}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {drivers.length > ROWS && (
                <button
                    type="button"
                    aria-expanded={all}
                    onClick={() => setAll((v) => !v)}
                    className="chip mt-3 min-h-11 px-4 text-[14px] font-semibold"
                >
                    {all ? "Show the top 10" : `Show all ${drivers.length} drivers`}
                </button>
            )}
        </div>
    );
}
