"use client";

import { useEffect, useMemo, useState } from "react";
import TracksExplorer from "./TracksExplorer";
import {
    CIRCUITS,
    CIRCUIT_SLUG_BY_JOLPICA_ID,
    fetchSeasonSchedule,
    ScheduleEntry,
} from "../lib/circuits";
import { useSeason } from "../lib/useSeason";
import { SectionHeading, Placeholder, EmptyState } from "../components/ui/Primitives";
import PageHeader from "../components/PageHeader";
import TrackCanvas from "../components/ui/TrackCanvas";
import TrackOutline from "../components/ui/TrackOutline";
import { useTrackShapes } from "../lib/useLatest";


export default function TracksPage() {
    const [schedule, setSchedule] = useState<ScheduleEntry[]>([]);
    const { season } = useSeason();

    useEffect(() => {
        if (!season) return;
        (async () => {
            try {
                setSchedule(await fetchSeasonSchedule(season));
            } catch (err) {
                console.error("Failed to fetch season schedule:", err);
            }
        })();
    }, []);

    /** slug -> this year's round for that circuit, if any. */
    const scheduleBySlug = useMemo(() => {
        const map = new Map<string, ScheduleEntry>();
        for (const entry of schedule) {
            const slug = CIRCUIT_SLUG_BY_JOLPICA_ID[entry.circuitId];
            if (slug) map.set(slug, entry);
        }
        return map;
    }, [schedule]);

    const today = useMemo(() => new Date(), []);

    const tracks = useMemo(() => {
        const fromRegistry = CIRCUITS.map((c) => {
            const round = scheduleBySlug.get(c.slug);
            const onCalendar = !!round;
            const completed = round ? new Date(round.date) < today : false;
            return { ...c, round, onCalendar, completed, lat: round?.lat || 0, long: round?.long || 0 };
        });

        /* Rounds the registry has no artwork for (Sepang, round 16) are still
           rounds — on a page that *is* the season map, dropping one would
           leave a silent hole in the calendar. They get a marker and a panel
           that says the art is missing, rather than no marker at all. */
        const known = new Set(CIRCUITS.map((c) => c.slug));
        const unmapped = schedule
            .filter((entry) => {
                const slug = CIRCUIT_SLUG_BY_JOLPICA_ID[entry.circuitId];
                return (!slug || !known.has(slug)) && (entry.lat !== 0 || entry.long !== 0);
            })
            .map((entry) => ({
                slug: `round-${entry.round}`,
                /* Only strip the suffix when that's all it is: round 16 is the
                   "Bahrain Grand Prix in Malaysia", and cutting at "Grand Prix"
                   would label a race at Sepang as Bahrain. */
                locality: entry.raceName.replace(/ Grand Prix$/, ""),
                name: entry.circuitId
                    .split("_")
                    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
                    .join(" "),
                img: "",
                round: entry,
                onCalendar: true,
                completed: new Date(entry.date) < today,
                lat: entry.lat,
                long: entry.long,
            }));

        return [...fromRegistry, ...unmapped];
    }, [scheduleBySlug, schedule, today]);

    return (
        <div className="max-w-[1500px] mx-auto pb-10">
            <PageHeader title="Circuits" lead="Choose a circuit to see the shape of its lap." />

            <CircuitPicker />

            {schedule.length > 0 && (
                <section className="rise mt-14 lg:mt-20">
                    <SectionHeading title="Season map" meta={season ? `${season} calendar` : undefined} />
                    <TracksExplorer tracks={tracks} season={season ?? 0} />
                </section>
            )}
        </div>
    );
}

/** Needs only the local registry and outlines, so it never waits on the schedule. */
function CircuitPicker() {
    const { data: shapes, loading } = useTrackShapes();
    const [slug, setSlug] = useState(CIRCUITS[0].slug);
    const circuit = CIRCUITS.find((c) => c.slug === slug) ?? CIRCUITS[0];
    const shape = shapes?.[circuit.slug];

    return (
        <section
            aria-label="Circuit layouts"
            className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-10"
        >
            <div className="min-w-0 flex flex-col lg:h-[clamp(440px,60vh,640px)]">
                <div aria-live="polite">
                    <h2 className="h-section text-fg">{circuit.locality}</h2>
                    <p className="text-[14px] text-fg-muted mt-1">{circuit.name}</p>
                </div>
                <div className="h-[300px] sm:h-[460px] lg:h-auto lg:flex-1 lg:min-h-0 mt-3">
                    {shape ? (
                        <TrackCanvas shape={shape} label={`Layout of ${circuit.name}`} />
                    ) : loading ? (
                        <Placeholder lines={5} />
                    ) : (
                        <EmptyState message="The layout outline could not be loaded." />
                    )}
                </div>
            </div>

            <ul
                className="min-w-0 flex gap-2 overflow-x-auto p-1
                           lg:flex-col lg:gap-0 lg:overflow-x-hidden lg:overflow-y-auto
                           lg:h-[clamp(440px,60vh,640px)]"
            >
                {CIRCUITS.map((c) => {
                    const active = c.slug === circuit.slug;
                    return (
                        <li key={c.slug} className="shrink-0 lg:border-b lg:border-line">
                            <button
                                type="button"
                                onClick={() => setSlug(c.slug)}
                                aria-pressed={active}
                                className={`w-36 h-full flex flex-col items-center gap-2 p-3 text-center
                                            lg:w-full lg:flex-row lg:gap-4 lg:py-2.5 lg:text-left
                                            rounded-[var(--radius-chip)] transition-colors
                                            ${active ? "bg-ink-3" : "hover:bg-ink-2"}`}
                            >
                                <span className="h-12 w-16 shrink-0">
                                    <TrackOutline
                                        shape={shapes?.[c.slug]}
                                        className={`h-full w-full ${active ? "text-accent-hot" : "text-fg-subtle"}`}
                                    />
                                </span>
                                <span className="min-w-0">
                                    <span className="h-card block text-fg">{c.locality}</span>
                                    <span className="block text-[12px] leading-snug text-fg-muted mt-1">
                                        {c.name}
                                    </span>
                                </span>
                            </button>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}
