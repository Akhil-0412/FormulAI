"use client";

import { useMemo, useRef, useState } from "react";
import type { BacktestRound } from "../../lib/useLatest";
import { useCanvasLoop } from "../../lib/useCanvasLoop";

const BINS = 10;
/* Most drivers are given under 10%, so that column gets twice the width. */
const WIDE = 2;
const SHARES = BINS - 1 + WIDE;

function binUp(rounds: BacktestRound[]) {
    const bins = Array.from({ length: BINS }, () => ({ total: 0, hits: 0 }));
    for (const r of rounds) {
        for (const [id, p] of Object.entries(r.probabilities)) {
            const b = bins[Math.min(BINS - 1, Math.floor(p * BINS))];
            b.total++;
            if (r.actual.includes(id)) b.hits++;
        }
    }
    return bins;
}

/** Said versus happened: a dot inside its purple step means the percentages were honest. */
export function Calibration({ rounds }: { rounds: BacktestRound[] }) {
    const bins = useMemo(() => binUp(rounds), [rounds]);
    return (
        <figure className="mb-14">
            <figcaption className="text-[15px] text-fg-muted mb-6 max-w-[68ch]">
                When the model gives a 40–50% chance, it should come true 40–50% of the time. Each purple step
                is what the model said, and each white dot is how often it happened. Columns with few drivers can miss by luck.
            </figcaption>
            <div className="grid grid-cols-[38px_1fr] text-[12px] text-fg-muted num">
                <div className="relative h-[300px]" aria-hidden>
                    {[0, 25, 50, 75, 100].map((g) => (
                        <span key={g} className="absolute right-2.5 translate-y-1/2" style={{ bottom: `${g}%` }}>{g}%</span>
                    ))}
                </div>
                <ol className="relative grid grid-cols-10 h-[300px]">
                    {[0, 25, 50, 75, 100].map((g) => (
                        <li key={g} aria-hidden className="absolute inset-x-0 h-px bg-line" style={{ bottom: `${g}%` }} />
                    ))}
                    {bins.map((b, i) => {
                        const share = b.total ? Math.round((b.hits / b.total) * 100) : null;
                        return (
                            <li key={i} className="relative">
                                <span className="absolute inset-x-px h-[10%] rounded-[3px] bg-purple/35" style={{ bottom: `${i * 10}%` }} aria-hidden />
                                {share !== null && (
                                    <>
                                        <span className="absolute left-1/2 w-3.5 h-3.5 -translate-x-1/2 translate-y-1/2 rounded-full bg-fg ring-2 ring-ink-0" style={{ bottom: `${share}%` }} aria-hidden />
                                        <span className={`absolute inset-x-0 text-center text-[13px] font-semibold text-fg ${share > 90 ? "translate-y-full" : ""}`}
                                            style={{ bottom: share > 90 ? `calc(${share}% - 12px)` : `calc(${share}% + 11px)` }}>
                                            <span className="sr-only">Given {i * 10} to {(i + 1) * 10}%, happened </span>{share}%
                                        </span>
                                    </>
                                )}
                            </li>
                        );
                    })}
                </ol>
                <span />
                <div className="grid grid-cols-10 text-center pt-2" aria-hidden>
                    {bins.map((_, i) => (
                        <span key={i} className="text-[11px] sm:text-[12px]">{i * 10}<span className="hidden sm:inline">–{(i + 1) * 10}</span>%</span>
                    ))}
                </div>
            </div>
        </figure>
    );
}

type Dot = { bin: number; hit: boolean; said: number; done: number; x: number; y: number; vx: number; vy: number; k: number };

/**
 * One dot per driver per race, stacked by the podium chance the model gave.
 * "What happened" lifts the ones that reached the podium above the line, so a
 * well-calibrated model shows more of each column rising to the right. The
 * counts underneath are real text and carry the same information.
 */
export default function OutcomeField({ rounds }: { rounds: BacktestRound[] }) {
    const [happened, setHappened] = useState(false);
    const ref = useRef<HTMLCanvasElement>(null);
    const pointer = useRef<{ x: number; y: number } | null>(null);

    const { dots, bins } = useMemo(() => {
        const seen = Array.from({ length: BINS }, () => ({ total: 0, hits: 0 }));
        const dots: Dot[] = [];
        for (const r of rounds) {
            for (const [id, p] of Object.entries(r.probabilities)) {
                const bin = Math.min(BINS - 1, Math.floor(p * BINS));
                const hit = r.actual.includes(id);
                const b = seen[bin];
                dots.push({
                    bin, hit,
                    said: b.total,
                    done: hit ? b.hits : b.total - b.hits,
                    x: NaN, y: NaN, vx: 0, vy: 0,
                    k: 30 + ((dots.length * 37) % 50),
                });
                b.total++;
                if (hit) b.hits++;
            }
        }
        return { dots, bins: binUp(rounds) };
    }, [rounds]);

    const wake = useCanvasLoop(ref, (ctx, { w, h, dt, still }) => {
        const unit = w / SHARES;
        const left = (bin: number) => (bin ? (bin - 1 + WIDE) * unit : 0);
        const wide = (bin: number) => (bin ? unit : unit * WIDE);
        const maxHits = Math.max(1, ...bins.map((b) => b.hits));
        // Largest dot pitch at which both layouts fit the canvas.
        let pitch = 9;
        const perCol = (bin: number) => Math.max(1, Math.floor((wide(bin) - 6) / pitch));
        const rows = (n: number, bin: number) => Math.ceil(n / perCol(bin));
        for (; pitch > 2; pitch -= 0.25) {
            if (Math.max(...bins.map((b, i) => rows(b.total, i) + rows(maxHits, 1))) * pitch + pitch < h) break;
        }
        const line = happened ? rows(maxHits, 1) * pitch + pitch / 2 : h - 1;
        ctx.fillStyle = "rgba(243,241,236,0.22)";
        ctx.fillRect(0, Math.round(line), w, 1);

        let moving = false;
        for (const d of dots) {
            const i = happened ? d.done : d.said;
            const up = !happened || d.hit;
            const per = perCol(d.bin);
            const tx = left(d.bin) + (wide(d.bin) - per * pitch) / 2 + (i % per) * pitch + pitch / 2;
            const row = Math.floor(i / per) * pitch + pitch / 2 + 2;
            const ty = up ? line - row : line + row;
            if (Number.isNaN(d.x)) { d.x = tx; d.y = -20 - row; }
            if (still) {
                d.x = tx; d.y = ty;
            } else {
                let ax = (tx - d.x) * d.k - d.vx * 9;
                let ay = (ty - d.y) * d.k - d.vy * 9;
                if (pointer.current) {
                    const px = d.x - pointer.current.x, py = d.y - pointer.current.y;
                    const r = Math.hypot(px, py) || 1;
                    if (r < 44) { ax += (px / r) * (44 - r) * 110; ay += (py / r) * (44 - r) * 110; }
                }
                d.vx += ax * dt; d.vy += ay * dt;
                d.x += d.vx * dt; d.y += d.vy * dt;
                if (Math.abs(tx - d.x) + Math.abs(ty - d.y) > 0.3) moving = true;
            }
            ctx.fillStyle = happened && d.hit ? "#f3f1ec" : "#5c5b56";
            ctx.beginPath();
            ctx.arc(d.x, d.y, pitch * 0.38, 0, 7);
            ctx.fill();
        }
        return moving || !!pointer.current;
    });

    return (
        <div>
            <div className="flex flex-wrap gap-2 mb-4" role="group" aria-label="Show">
                {[false, true].map((v) => (
                    <button
                        key={String(v)}
                        type="button"
                        aria-pressed={happened === v}
                        data-active={happened === v}
                        onClick={() => setHappened(v)}
                        className="chip min-h-11 px-4 text-[14px] font-semibold"
                    >
                        {v ? "What happened" : "What the model said"}
                    </button>
                ))}
            </div>
            <canvas
                ref={ref}
                aria-hidden
                className="block w-full h-[260px] sm:h-[300px]"
                onPointerMove={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    pointer.current = { x: e.clientX - r.left, y: e.clientY - r.top };
                    wake.current();
                }}
                onPointerLeave={() => { pointer.current = null; }}
            />
            <table className="w-full table-fixed text-center num mt-2">
                <caption className="sr-only">Podium chance given by the model, and how many of those drivers reached the podium</caption>
                <colgroup>
                    <col style={{ width: `${(WIDE / SHARES) * 100}%` }} />
                    <col span={BINS - 1} />
                </colgroup>
                <thead>
                    <tr>
                        {bins.map((_, i) => (
                            <th key={i} scope="col" className="text-[11px] sm:text-[12px] font-medium text-fg-muted">
                                {i * 10}<span className="hidden sm:inline">–{(i + 1) * 10}</span>%
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        {bins.map((b, i) => (
                            <td key={i} className="text-[11px] sm:text-[13px] font-semibold text-fg pt-1">
                                {b.hits}<span className="text-fg-muted font-normal">/{b.total}</span>
                            </td>
                        ))}
                    </tr>
                </tbody>
            </table>
            <p className="text-[13px] text-fg-muted mt-3 max-w-[68ch]">
                Each dot is one driver in one race, placed by the podium chance the model gave before it.
                The numbers show how many of them finished on the podium.
            </p>
        </div>
    );
}
