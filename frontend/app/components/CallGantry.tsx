"use client";

import { useState } from "react";
import type { BacktestRound } from "../lib/useLatest";
import { prettyName, resolveDriver } from "../constants/drivers";

const nameOf = (id: string) => resolveDriver(id)?.name ?? prettyName(id);
const raceOf = (r: BacktestRound) => r.race_name.replace(/ \(R\d+\)$/, "");

/** Start-light gantry: three lamps per round, one for each podium pick, lit when that driver made the podium. */
export default function CallGantry({ rounds }: { rounds: BacktestRound[] }) {
    const [picked, setPicked] = useState<number | null>(null);
    if (!rounds.length) return null;
    const lit = rounds.reduce((n, r) => n + r.predicted.filter((d) => r.actual.includes(d)).length, 0);
    const shown = rounds.find((r) => r.round === picked) ?? rounds[rounds.length - 1];

    return (
        <div>
            <p className="text-[15px] text-fg-muted mb-5 max-w-[62ch]">
                <strong className="font-display text-[40px] leading-none font-extrabold text-fg num mr-2 align-[-4px]">
                    {lit}/{rounds.length * 3}
                </strong>
                podium picks were right. Each column is a race and each light is one pick. Choose a race to see the call.
            </p>
            <div className="gantry" role="group" aria-label="Races">
                {rounds.map((r, col) => (
                    <button
                        key={r.round}
                        type="button"
                        aria-pressed={r.round === shown.round}
                        aria-label={`Round ${r.round}, ${raceOf(r)}: ${r.correct} of 3 picks right`}
                        onClick={() => setPicked(r.round)}
                        onPointerEnter={(e) => e.pointerType === "mouse" && setPicked(r.round)}
                        className="gantry-col"
                    >
                        {r.predicted.map((d, i) => (
                            <span
                                key={d}
                                className="lamp"
                                data-lit={r.actual.includes(d)}
                                style={{ animationDelay: `${300 + col * 45 + i * 25}ms` }}
                            />
                        ))}
                        <span className="text-[11px] num text-fg-muted" aria-hidden>{r.round}</span>
                    </button>
                ))}
            </div>
            <div className="mt-5 grid gap-x-8 gap-y-3 sm:grid-cols-[minmax(150px,auto)_1fr_1fr] text-[14px]" aria-live="polite">
                <p className="h-card">R{shown.round} {raceOf(shown)}</p>
                <p><span className="block label-xs mb-1">Model&apos;s podium</span>
                    {shown.predicted.map((d, i) => (
                        <span key={d} className={shown.actual.includes(d) ? "text-fg font-semibold" : "text-fg-muted line-through decoration-1"}>
                            {i > 0 && ", "}{nameOf(d)}
                        </span>
                    ))}
                </p>
                <p><span className="block label-xs mb-1">Actual podium</span>{shown.actual.map(nameOf).join(", ")}</p>
            </div>
        </div>
    );
}
