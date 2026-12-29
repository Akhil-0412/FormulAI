"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, ChevronRight } from "lucide-react";
import DriverAvatar from "../../components/ui/DriverAvatar";
import { resolveDriver, prettyName } from "../../constants/drivers";

/* ═══════════════════════════════════════════════════════════════════════
   PREDICTION LOG

   The raw record: every round the model has scored, and for each one the
   full probability ranking it gave every driver against who actually stood
   on the podium. The dossier (on the map) tells the story of one race;
   this is the underlying log across the whole season, browsable the way a
   file tree is — year, then round, then the comparison itself.
   ═══════════════════════════════════════════════════════════════════════ */

export type LogRound = {
    round: number;
    raceName: string;
    correct: number;
    brierScore: number;
    predicted: string[];
    actual: string[];
    probabilities: Record<string, number>;
    isFuture?: boolean;
};

export type LogSeason = {
    season: number;
    rounds: LogRound[];
};

const pct = (p: number) => `${(p * 100).toFixed(1)}%`;

export default function PredictionLog({ seasons }: { seasons: LogSeason[] }) {
    // Only the most recent season starts open — the tree is meant to be
    // browsed one year at a time, not dumped onto the page all expanded.
    const [openYear, setOpenYear] = useState<number | null>(
        seasons[0]?.season ?? null
    );
    // Keyed "season-round" — round numbers repeat across years, so a bare
    // round number would open R1 in every season at once.
    const [openRoundKey, setOpenRoundKey] = useState<string | null>(null);

    return (
        <div className="border-t border-line-strong">
            {seasons.map((yearData) => (
                <YearNode
                    key={yearData.season}
                    data={yearData}
                    open={openYear === yearData.season}
                    onToggleYear={() =>
                        setOpenYear((cur) =>
                            cur === yearData.season ? null : yearData.season
                        )
                    }
                    openRound={
                        openRoundKey?.startsWith(`${yearData.season}-`)
                            ? Number(openRoundKey.split("-")[1])
                            : null
                    }
                    onToggleRound={(round) => {
                        const key = `${yearData.season}-${round}`;
                        setOpenRoundKey((cur) => (cur === key ? null : key));
                    }}
                />
            ))}
        </div>
    );
}

/* ═══════════════════════════════════════════════════════════════════════
   ONE YEAR
   ═══════════════════════════════════════════════════════════════════════ */

function YearNode({
    data,
    open,
    onToggleYear,
    openRound,
    onToggleRound,
}: {
    data: LogSeason;
    open: boolean;
    onToggleYear: () => void;
    openRound: number | null;
    onToggleRound: (round: number) => void;
}) {
    const scoredCount = data.rounds.filter((r) => !r.isFuture).length;

    return (
        <div className="border-b border-line last:border-b-0">
            <button
                type="button"
                onClick={onToggleYear}
                aria-expanded={open}
                className="w-full min-h-14 flex items-center gap-2.5 px-1 sm:px-3
                           hover:bg-ink-2 transition-colors text-left"
            >
                {open ? (
                    <ChevronDown className="w-4 h-4 text-fg-muted shrink-0" />
                ) : (
                    <ChevronRight className="w-4 h-4 text-fg-muted shrink-0" />
                )}
                <span className="h-card text-fg">{data.season} season</span>
                <span className="text-[13px] text-fg-muted ml-auto num">
                    {scoredCount} round{scoredCount === 1 ? "" : "s"} scored
                </span>
            </button>

            {open && (
                <div className="flex flex-col border-t border-line">
                    {data.rounds.length === 0 ? (
                        <p className="px-9 py-3 text-[14px] text-fg-subtle">
                            No scored rounds recorded for {data.season}.
                        </p>
                    ) : (
                        data.rounds.map((round) => (
                            <RoundNode
                                key={round.round}
                                round={round}
                                open={openRound === round.round}
                                onToggle={() => onToggleRound(round.round)}
                            />
                        ))
                    )}
                </div>
            )}
        </div>
    );
}

/* ═══════════════════════════════════════════════════════════════════════
   ONE ROUND
   ═══════════════════════════════════════════════════════════════════════ */

function RoundNode({
    round,
    open,
    onToggle,
}: {
    round: LogRound;
    open: boolean;
    onToggle: () => void;
}) {
    const disabled = round.isFuture;

    return (
        <div className="border-b border-line last:border-b-0">
            <button
                type="button"
                onClick={disabled ? undefined : onToggle}
                disabled={disabled}
                aria-expanded={disabled ? undefined : open}
                className={`w-full min-h-12 flex items-center gap-2.5 pl-1 sm:pl-9 pr-1 sm:pr-3 py-2 text-left
                            transition-colors
                            ${disabled ? "cursor-default" : "hover:bg-ink-2"}`}
            >
                {disabled ? (
                    <span className="w-4 h-4 shrink-0" />
                ) : open ? (
                    <ChevronDown className="w-4 h-4 text-fg-muted shrink-0" />
                ) : (
                    <ChevronRight className="w-4 h-4 text-fg-muted shrink-0" />
                )}
                <span className="text-[13px] text-fg-muted num w-8 shrink-0">R{round.round}</span>
                <span className="text-[14px] font-semibold text-fg flex-1 min-w-0">
                    {round.raceName}
                </span>
                {disabled ? (
                    <span className="text-[13px] text-fg-muted shrink-0">Not raced yet</span>
                ) : (
                    <span className="shrink-0 flex flex-col items-end sm:flex-row sm:items-baseline sm:gap-6 num">
                        <span
                            className={`text-[14px] font-bold ${
                                round.correct === 3
                                    ? "text-good"
                                    : round.correct === 2
                                    ? "text-warn"
                                    : round.correct === 1
                                    ? "text-fg"
                                    : "text-accent-hot"
                            }`}
                        >
                            {round.correct}/3<span className="sr-only"> called</span>
                        </span>
                        <span className="text-[13px] text-fg-muted sm:w-24 sm:text-right">
                            Brier {round.brierScore.toFixed(3)}
                        </span>
                    </span>
                )}
            </button>

            <AnimatePresence initial={false}>
                {open && !disabled && (
                    <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                        className="overflow-hidden"
                    >
                        <RoundComparison round={round} />
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}

/* ═══════════════════════════════════════════════════════════════════════
   THE COMPARISON — full field, ranked by the model's own probability,
   actual podium finish laid alongside.
   ═══════════════════════════════════════════════════════════════════════ */

function RoundComparison({ round }: { round: LogRound }) {
    const ranked = Object.entries(round.probabilities).sort((a, b) => b[1] - a[1]);
    const peak = ranked.length ? ranked[0][1] : 0.01;

    const cols = "grid grid-cols-[1.5rem_1fr_3.25rem_2.75rem] sm:grid-cols-[2rem_1fr_5rem_3.5rem] gap-2 px-2 sm:px-3";

    return (
        <div className="sm:pl-9 pb-4 pt-1">
            <div className="rounded-[var(--radius-card)] bg-ink-2 overflow-hidden">
                <div className={`${cols} py-2 border-b border-line-strong text-[13px] text-fg-muted`}>
                    <span>Rank</span>
                    <span>Driver</span>
                    <span className="text-right">Prob.</span>
                    <span className="text-right">Finish</span>
                </div>
                <div
                    className="max-h-[360px] overflow-y-auto"
                    tabIndex={0}
                    role="group"
                    aria-label={`${round.raceName}: drivers by podium probability`}
                >
                    {ranked.map(([driverId, prob], i) => {
                        const finishIndex = round.actual.indexOf(driverId);
                        const onPodium = finishIndex >= 0;
                        const picked = round.predicted.slice(0, 3).includes(driverId);
                        const driver = resolveDriver(driverId);

                        return (
                            <div
                                key={driverId}
                                className={`${cols} py-2 items-center border-b border-line last:border-b-0`}
                            >
                                <span className="text-[13px] text-fg-subtle num">
                                    {i + 1}
                                </span>
                                <span className="flex items-center gap-2 min-w-0">
                                    <DriverAvatar driverKey={driverId} size={20} />
                                    <span className={`text-[14px] font-semibold truncate sm:w-48 ${picked ? "text-purple" : "text-fg"}`}>
                                        {driver?.name ?? prettyName(driverId)}
                                        {picked && <span className="sr-only"> (model&apos;s pick)</span>}
                                    </span>
                                    <span className="hidden sm:block flex-1 h-1 rounded-full bg-ink-4 overflow-hidden min-w-[24px]">
                                        <span
                                            className={`block h-full rounded-full ${picked ? "bg-purple" : "bg-neutral"}`}
                                            style={{ width: `${Math.min(100, (prob / peak) * 100)}%` }}
                                        />
                                    </span>
                                </span>
                                <span className="text-[13px] text-fg-muted num text-right">
                                    {pct(prob)}
                                </span>
                                <span
                                    className={`text-[13px] font-bold num text-right ${
                                        onPodium ? "text-good" : "text-fg-subtle"
                                    }`}
                                >
                                    {onPodium ? `P${finishIndex + 1}` : "—"}
                                </span>
                            </div>
                        );
                    })}
                </div>
            </div>
            <p className="mt-2 text-[13px] text-fg-muted">
                <span className="text-purple font-semibold">Purple</span> marks the model&apos;s three picks.
            </p>
        </div>
    );
}
