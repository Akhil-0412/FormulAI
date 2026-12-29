"use client";

/**
 * Previous, next and upcoming race, so the season reads as a sequence. The
 * next race gets the width and the countdown; on narrow screens it comes first.
 */

export type RaceCard = {
    round: number;
    name: string;
    circuit?: string;
    dateString: string;
    /** Winner or podium line for a completed race. */
    result?: string;
};

type Props = {
    previous?: RaceCard | null;
    next: RaceCard;
    upcoming?: RaceCard | null;
    countdown: { days: number; hours: number; minutes: number; seconds: number };
};

function Flank({ race, tone }: { race: RaceCard; tone: "past" | "future" }) {
    return (
        <div className="min-w-0">
            <p className="text-[14px] text-fg-muted mb-2">
                {tone === "past" ? "Previous" : "Upcoming"}
            </p>
            <h3 className="h-card">{race.name}</h3>
            <p className="text-[14px] text-fg-muted mt-1 num">
                Round {race.round}, {race.dateString}
            </p>
            <p className="text-[14px] text-fg-muted mt-3">
                {tone === "past" ? race.result ?? "Result pending" : "Scheduled"}
            </p>
        </div>
    );
}

export default function RaceFilmstrip({
    previous,
    next,
    upcoming,
    countdown,
}: Props) {
    const units = [
        { v: countdown.days, l: "Days" },
        { v: countdown.hours, l: "Hours" },
        { v: countdown.minutes, l: "Minutes" },
        { v: countdown.seconds, l: "Seconds" },
    ];

    return (
        <section
            className="rise grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)] border-y border-line py-8"
            aria-label="Race sequence"
        >
            {/* Centre — the next race */}
            <div className="min-w-0 lg:order-2 lg:border-x lg:border-line lg:px-8">
                <p className="text-[14px] font-semibold text-accent-hot mb-2">
                    Next race, round {next.round}
                </p>
                <h2 className="h-section text-balance">{next.name}</h2>
                <p className="text-[14px] text-fg-muted mt-2">
                    {next.dateString}
                    {next.circuit && `, ${next.circuit}`}
                </p>

                <p className="text-[14px] text-fg-muted mt-6 mb-2">Lights out in</p>
                <div className="grid grid-cols-4 gap-2 max-w-[420px]">
                    {units.map((u) => (
                        <div key={u.l}>
                            <div className="font-display text-[48px] sm:text-[64px] font-extrabold leading-none num">
                                {String(u.v).padStart(2, "0")}
                            </div>
                            <div className="text-[12px] text-fg-muted mt-1">{u.l}</div>
                        </div>
                    ))}
                </div>
            </div>

            <div className="min-w-0 lg:order-1">
                {previous && <Flank race={previous} tone="past" />}
            </div>
            <div className="min-w-0 lg:order-3">
                {upcoming && <Flank race={upcoming} tone="future" />}
            </div>
        </section>
    );
}
