"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import DriverAvatar from "../components/ui/DriverAvatar";
import { resolveDriver, prettyName } from "../constants/drivers";

type Team = {
    name: string;
    chassis: string;
    drivers: string[];
    logoPath: string | null;
    carPath: string | null;
    color: string;
    stats: {
        wins: number;
        championships: number;
        trackRecord: string;
        recentWins: string[];
    };
};

export default function TeamCard({ team }: { team: Team }) {
    const [isExpanded, setIsExpanded] = useState(false);
    const detailsId = useId();

    return (
        <article className="rise min-w-0">
            <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                    <h2 className="h-section text-fg">{team.name}</h2>
                    <p className="text-[14px] text-fg-muted mt-1">{team.chassis}</p>
                </div>
                {team.logoPath && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={team.logoPath} alt="" aria-hidden className="w-12 h-12 shrink-0 object-contain" />
                )}
            </div>

            {/* The line under the car carries the team colour. */}
            <div className="h-[130px] sm:h-[210px] mt-3 border-b-[3px]" style={{ borderColor: team.color }}>
                {team.carPath ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={team.carPath} alt={`${team.name} car`} className="w-full h-full object-contain" />
                ) : (
                    <p className="h-full grid place-items-center text-[14px] text-fg-subtle">No car image yet</p>
                )}
            </div>

            <ul className="flex flex-wrap gap-x-8 gap-y-3 mt-4">
                {team.drivers.map((code) => (
                    <li key={code} className="flex items-center gap-3">
                        <span aria-hidden>
                            <DriverAvatar driverKey={code} size={48} ring />
                        </span>
                        <span className="text-[15px] font-semibold text-fg">
                            {resolveDriver(code)?.name ?? prettyName(code)}
                        </span>
                    </li>
                ))}
            </ul>

            <button
                type="button"
                onClick={() => setIsExpanded((v) => !v)}
                aria-expanded={isExpanded}
                aria-controls={detailsId}
                className="mt-3 min-h-11 inline-flex items-center gap-2 text-[14px] font-semibold
                           text-fg-muted hover:text-fg transition-colors"
            >
                {isExpanded ? "Hide details" : "Show details"}
                <span className="sr-only"> for {team.name}</span>
                <ChevronDown
                    className={`w-4 h-4 transition-transform duration-300 ${isExpanded ? "rotate-180" : ""}`}
                    aria-hidden
                />
            </button>

            {/* Rows 0fr → 1fr clips rather than scales, so text never stretches;
                `invisible` keeps closed details away from screen readers. */}
            <div
                id={detailsId}
                className={`grid transition-[grid-template-rows,visibility] duration-300 ease-[var(--ease-out)]
                            ${isExpanded ? "grid-rows-[1fr] visible" : "grid-rows-[0fr] invisible"}`}
            >
                <div className="min-h-0 overflow-hidden">
                    <div className="border-t border-line pt-4 flex flex-col gap-5">
                        <dl className="flex gap-12">
                            {[
                                ["Total wins", team.stats.wins],
                                ["Championships", team.stats.championships],
                            ].map(([label, value]) => (
                                <div key={label} className="flex flex-col-reverse">
                                    <dt className="text-[14px] text-fg-muted mt-1">{label}</dt>
                                    <dd className="font-display text-[48px] font-bold leading-none text-fg num">
                                        {value}
                                    </dd>
                                </div>
                            ))}
                        </dl>

                        <p className="text-[14px] leading-relaxed text-fg-muted max-w-[60ch]">
                            {team.stats.trackRecord}
                        </p>

                        <div>
                            <h3 className="h-card text-fg mb-2">Notable wins</h3>
                            <ul className="text-[14px] text-fg-muted flex flex-col gap-1">
                                {team.stats.recentWins.map((win) => (
                                    <li key={win}>{win}</li>
                                ))}
                            </ul>
                        </div>
                    </div>
                </div>
            </div>
        </article>
    );
}
