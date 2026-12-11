"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useBacktest } from "../lib/useLatest";
import { useMemo } from "react";
import ChampionConfetti from "./ChampionConfetti";
import { resolveDriver, prettyName } from "../constants/drivers";

type Props = {
    year: number;
    /** Champions from the final standings; null until results load. */
    driverChampion?: { driverId: string; points: number } | null;
    constructorChampion?: { name: string; points: number } | null;
};

/** Off-season hero: replaces the next-race forecast once the calendar is done. */
export default function SeasonReview({ year, driverChampion, constructorChampion }: Props) {
    const { data: rounds } = useBacktest(year);

    // Season record comes straight from the backtest file's own fields.
    const n = rounds?.length ?? 0;
    const winners = rounds?.filter((r) => r.winner_correct).length ?? 0;
    const avgPodium = n ? rounds!.reduce((s, r) => s + r.correct, 0) / n : 0;

    // Names and colours come from the data, never hardcoded.
    const champ = driverChampion ? resolveDriver(driverChampion.driverId) : undefined;
    const champName = driverChampion ? champ?.name ?? prettyName(driverChampion.driverId) : null;
    const teamColor = champ?.color ?? "var(--color-accent)";
    const colors = useMemo(() => (champ?.color ? [champ.color] : ["#e10600"]), [champ?.color]);

    return (
        <section aria-labelledby="review-title" className="grid grid-cols-1 lg:grid-cols-[1.1fr_1fr] gap-x-10 gap-y-6 [&>*]:min-w-0">
            {champName && <ChampionConfetti colors={colors} storageKey={`champions-${year}`} />}
            <div>
                <p className="inline-flex items-center gap-2 mb-3 label-xs !text-[#d9b66a]">
                    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
                        <path d="M8 20C4 17 3 12 5 7M5 7c3 0 4 2 3 4M5 11c3-1 4 1 3 3M6 15c3-1 4 1 3 3" />
                        <path d="M16 20c4-3 5-8 3-13M19 7c-3 0-4 2-3 4M19 11c-3-1-4 1-3 3M18 15c-3-1-4 1-3 3" />
                    </svg>
                    Champions {year}
                </p>
                <h1 id="review-title" className="h-display">
                    <span className="sr-only">{year} Season Review: </span>
                    {champName ? (
                        <span className="champ-name" style={{ paddingBottom: "0.06em", boxShadow: `inset 0 -0.07em 0 ${teamColor}` }}>
                            <span className="champ-text">{champName}</span>
                            <span className="champ-flag" aria-hidden />
                        </span>
                    ) : (
                        <span aria-hidden>{year} Season Review</span>
                    )}
                </h1>
                <p className="label-xs mt-3">{year} season review · season complete</p>
                <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="border-l-2 border-accent pl-4">
                        <p className="label-xs">Drivers&apos; champion</p>
                        <p className="text-[20px] font-semibold mt-1">
                            {driverChampion
                                ? resolveDriver(driverChampion.driverId)?.name ?? prettyName(driverChampion.driverId)
                                : "—"}
                        </p>
                        {driverChampion && <p className="text-[13px] text-fg-muted num">{driverChampion.points} pts</p>}
                    </div>
                    <div className="border-l-2 border-accent pl-4">
                        <p className="label-xs">Constructors&apos; champion</p>
                        <p className="text-[20px] font-semibold mt-1">{constructorChampion?.name ?? "—"}</p>
                        {constructorChampion && <p className="text-[13px] text-fg-muted num">{constructorChampion.points} pts</p>}
                    </div>
                </div>
            </div>

            <div className="card p-6">
                <div className="kerb mb-4" aria-hidden />
                <p className="label-xs mb-3">Model record</p>
                {n > 0 ? (
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <p className="font-display text-[32px] font-bold num">{winners}/{n}</p>
                            <p className="text-[13px] text-fg-muted">winners called correctly</p>
                        </div>
                        <div>
                            <p className="font-display text-[32px] font-bold num">{avgPodium.toFixed(2)}/3</p>
                            <p className="text-[13px] text-fg-muted">podium picks right per race</p>
                        </div>
                    </div>
                ) : (
                    <p className="text-[13px] text-fg-muted">Season record unavailable.</p>
                )}
                <Link href="/accuracy" className="mt-5 inline-flex items-center gap-1 text-[13px] font-semibold text-accent hover:underline">
                    Full accuracy breakdown <ArrowRight className="w-3.5 h-3.5" />
                </Link>
            </div>
        </section>
    );
}
