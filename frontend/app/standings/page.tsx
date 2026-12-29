"use client";

import { useSeason } from "../lib/useSeason";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import DriverAvatar from "../components/ui/DriverAvatar";
import { resolveDriver, prettyName, DRIVERS, TEAM_LOGOS } from "../constants/drivers";
import {
    fetchSeasonResults,
    computeStandings,
    computeConstructorStandings,
    RoundResult,
} from "../lib/season";
import { SectionHeading, Placeholder, EmptyState } from "../components/ui/Primitives";
import PageHeader from "../components/PageHeader";

/**
 * Standings — driver and constructor tables from the same season results the
 * dashboard's Season form chart uses, so the two pages can't disagree.
 *
 * The previous version of this page read mock arrays and matched portraits
 * against the filesystem at request time by fuzzy-matching first-name +
 * last-name substrings against actual filenames (`kim` + `ant` for "Kimi
 * Antonelli"). That's exactly why Antonelli's avatar was broken — the asset
 * is `2025mercedesandant01right.avif`, keyed to "Andrea" (his full legal
 * first name), not "Kimi". Routing through the shared driver registry here
 * fixes it, since resolution goes through explicit ids rather than
 * re-guessing a filename convention per render.
 */

type Row = { key: string; name: string; sub?: string; points: number; color?: string; mark: ReactNode; logo?: ReactNode };

function Table({ head, rows }: { head: string; rows: Row[] }) {
    const top = Math.max(1, ...rows.map((r) => r.points));
    return (
        <table className="timing w-full">
            <thead>
                <tr>
                    <th scope="col" className="w-10">Pos</th>
                    <th scope="col">{head}</th>
                    <th scope="col" className="w-16 !text-right">Points</th>
                </tr>
            </thead>
            <tbody>
                {rows.map((r, i) => (
                    <tr key={r.key}>
                        <td className="num text-[15px] text-fg-muted">{i + 1}</td>
                        <td>
                            <div className="flex items-center gap-3">
                                {r.mark}
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="text-[15px] leading-tight">
                                            <span className="font-semibold">{r.name}</span>
                                            {r.sub && <span className="block sm:inline sm:ml-2 text-[13px] text-fg-muted">{r.sub}</span>}
                                        </p>
                                        {r.logo}
                                    </div>
                                    <div className="mt-2 h-1.5 bg-ink-3" aria-hidden>
                                        <div
                                            className="h-full"
                                            style={{ width: `${(r.points / top) * 100}%`, background: r.color ?? "var(--color-fg-subtle)" }}
                                        />
                                    </div>
                                </div>
                            </div>
                        </td>
                        <td className="text-right font-display text-[26px] font-bold leading-none num">{r.points}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

export default function StandingsPage() {
    const [seasonRounds, setSeasonRounds] = useState<RoundResult[]>([]);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const { season, loading: seasonLoading } = useSeason();

    useEffect(() => {
        if (!season) return;
        (async () => {
            try {
                setSeasonRounds(await fetchSeasonResults(season));
            } catch (err) {
                console.error("Failed to fetch season results:", err);
                setFailed(true);
            } finally {
                setLoading(false);
            }
        })();
    }, [season]);

    const driverStandings = useMemo(
        () => computeStandings(seasonRounds),
        [seasonRounds]
    );
    const constructorStandings = useMemo(
        () => computeConstructorStandings(seasonRounds),
        [seasonRounds]
    );

    const lastRound = seasonRounds[seasonRounds.length - 1];

    const busy = loading && (seasonLoading || !!season);
    const problem = failed || (!seasonLoading && !season);
    const fallback = busy ? <Placeholder lines={6} /> : (
        <div role="status">
            <EmptyState message={problem ? "Results could not be loaded. Reload the page to try again." : "No results yet this season."} />
        </div>
    );

    const driverRows: Row[] = driverStandings.map((row) => {
        const d = resolveDriver(row.driverId);
        const logo = d ? TEAM_LOGOS[d.team] : undefined;
        return {
            key: row.driverId,
            name: d?.name ?? prettyName(row.driverId),
            sub: d?.nationality,
            points: row.points,
            color: d?.color,
            mark: <DriverAvatar driverKey={row.driverId} size={40} ring />,
            // eslint-disable-next-line @next/next/no-img-element
            logo: logo && <img src={logo} alt={d?.team} className="w-6 h-6 object-contain shrink-0" />,
        };
    });
    const teamRows: Row[] = constructorStandings.map((row) => {
        const logo = TEAM_LOGOS[row.name];
        return {
            key: row.constructorId,
            name: row.name,
            points: row.points,
            color: DRIVERS.find((d) => d.team === row.name)?.color,
            mark: (
                <span className="w-10 h-10 grid place-items-center shrink-0" aria-hidden>
                    {logo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={logo} alt="" className="w-7 h-7 object-contain" />
                    ) : (
                        <span className="text-[12px] font-bold text-fg-subtle">{row.name.slice(0, 2).toUpperCase()}</span>
                    )}
                </span>
            ),
        };
    });

    return (
        <div className="max-w-[1300px] mx-auto pb-10">
            <PageHeader
                title="Standings"
                lead={
                    <>
                        Points scored in Grand Prix results by each driver and team. Sprint points are not included.
                        <span className="block text-fg">
                            {lastRound
                                ? `After round ${lastRound.round}, ${lastRound.raceName}${lastRound.circuitName ? ` · ${lastRound.circuitName}` : ""}`
                                : season ? `${season} season` : ""}
                        </span>
                    </>
                }
            >
                <nav aria-label="Jump to table" className="flex gap-2 lg:hidden">
                    {["Drivers", "Constructors"].map((t) => (
                        <a key={t} href={`#${t.toLowerCase()}`} className="chip inline-flex items-center min-h-11 px-4 text-[15px] font-semibold">
                            {t}
                        </a>
                    ))}
                </nav>
            </PageHeader>

            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] items-start gap-x-14 gap-y-14">
                <section id="drivers" className="scroll-mt-4" aria-labelledby="drivers-title">
                    <SectionHeading id="drivers-title" title="Drivers" />
                    {driverRows.length ? <Table head="Driver" rows={driverRows} /> : fallback}
                </section>
                <section id="constructors" className="scroll-mt-4" aria-labelledby="constructors-title">
                    <SectionHeading id="constructors-title" title="Constructors" />
                    {teamRows.length ? <Table head="Team" rows={teamRows} /> : fallback}
                </section>
            </div>
        </div>
    );
}
