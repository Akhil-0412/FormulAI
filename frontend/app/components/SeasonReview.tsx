"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useBacktest } from "../lib/useLatest";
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

    return (
        <section aria-labelledby="review-title" className="grid grid-cols-1 lg:grid-cols-[1.1fr_1fr] gap-x-10 gap-y-6 [&>*]:min-w-0">
            <div>
                <p className="label-xs mb-3">{year} season complete</p>
                <h1 id="review-title" className="h-display">{year} Season Review</h1>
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
