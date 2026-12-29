"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useMemo } from "react";
import { useBacktest } from "../lib/useLatest";
import CallGantry from "./CallGantry";
import ChampionConfetti from "./ChampionConfetti";
import FluidBackdrop from "./ui/FluidBackdrop";
import { Placeholder, SectionHeading } from "./ui/Primitives";
import { resolveDriver, prettyName } from "../constants/drivers";

type Props = {
    year: number;
    /** Champions from the final standings; null until results load. */
    driverChampion?: { driverId: string } | null;
    constructorChampion?: { name: string } | null;
    /** One line about what comes next, e.g. the opening date of the next season. */
    next: string;
};

/** Off-season hero: replaces the next-race forecast once the calendar is done. */
export default function SeasonReview({ year, driverChampion, constructorChampion, next }: Props) {
    const { data: rounds, loading } = useBacktest(year);

    // Season record comes straight from the backtest file's own fields.
    const n = rounds?.length ?? 0;
    const winners = rounds?.filter((r) => r.winner_correct).length ?? 0;

    // Names and colours come from the data, never hardcoded.
    const champ = driverChampion ? resolveDriver(driverChampion.driverId) : undefined;
    const champName = driverChampion ? champ?.name ?? prettyName(driverChampion.driverId) : null;
    const teamColor = champ?.color ?? "#e10600";
    const colors = useMemo(() => [teamColor], [teamColor]);

    return (
        <>
            {champName && <ChampionConfetti colors={colors} storageKey={`champions-${year}`} />}
            <section
                aria-labelledby="review-title"
                className="relative isolate -mx-4 -mt-4 lg:-mx-8 lg:-mt-8 px-4 lg:px-8 pt-14 lg:pt-20 pb-12 min-h-[min(620px,72dvh)] flex flex-col justify-end"
            >
                {champName && <FluidBackdrop color={teamColor} />}
                <p className="mb-4 text-[15px] font-semibold text-[#d9b66a]">{year} champion</p>
                <h1 id="review-title" className="h-hero">
                    <span className="sr-only">{year} season review: </span>
                    {champName ? (
                        <span className="champ-name" style={{ paddingBottom: "0.06em", boxShadow: `inset 0 -0.07em 0 ${teamColor}` }}>
                            <span className="champ-text">{champName}</span>
                            <span className="champ-flag" aria-hidden />
                        </span>
                    ) : (
                        <span aria-hidden>{year} season</span>
                    )}
                </h1>
                <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] items-end">
                    <p className="text-[17px] sm:text-[19px] leading-relaxed max-w-[52ch]">
                        FormulAI is a machine-learning model that gives every driver a podium chance,
                        using only data from before the race, and then keeps score.
                    </p>
                    <dl className="flex flex-wrap gap-x-10 gap-y-4 lg:justify-end">
                        <div>
                            <dt className="label-xs">Winners called</dt>
                            <dd className="font-display text-[44px] font-extrabold leading-none num mt-1">{n ? `${winners}/${n}` : "—"}</dd>
                        </div>
                        <div>
                            <dt className="label-xs">Constructors&apos; champion</dt>
                            <dd className="font-display text-[44px] font-extrabold leading-none uppercase mt-1">{constructorChampion?.name ?? "—"}</dd>
                        </div>
                    </dl>
                </div>
            </section>

            <section className="rise card p-5 sm:p-8 mt-4" aria-labelledby="gantry-title">
                <SectionHeading
                    id="gantry-title"
                    title="Every call, on the record"
                    right={
                        <Link href="/accuracy" className="inline-flex items-center gap-1 min-h-11 text-[14px] font-semibold text-accent-hot hover:underline">
                            Full record <ArrowRight className="w-4 h-4" aria-hidden />
                        </Link>
                    }
                />
                {rounds ? <CallGantry rounds={rounds} /> : loading ? <Placeholder lines={4} /> : (
                    <p className="text-[14px] text-fg-muted">The season record could not be loaded.</p>
                )}
                <p className="mt-6 pt-4 border-t border-line text-[14px] text-fg-muted">{next}</p>
            </section>
        </>
    );
}
