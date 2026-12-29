"use client";

import { motion } from "framer-motion";

import { resolveDriver, prettyName } from "../../constants/drivers";

type PodiumEntry = {
    driverId: string;
    probability: number | null;
};

type Props = {
    raceName: string;
    podium: [PodiumEntry, PodiumEntry, PodiumEntry] | PodiumEntry[];
};

/* DOM order is P1, P2, P3; from sm up P1 moves to the middle and stands taller. */
const PLACE: Record<number, { order: string; photo: string }> = {
    1: { order: "sm:order-2", photo: "sm:h-[300px]" },
    2: { order: "sm:order-1", photo: "sm:h-[250px]" },
    3: { order: "sm:order-3", photo: "sm:h-[220px]" },
};

function DriverColumn({ entry, position }: { entry: PodiumEntry; position: number }) {
    const d = resolveDriver(entry.driverId);
    const place = PLACE[position];

    return (
        <motion.li
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: position === 1 ? 0.1 : position === 2 ? 0 : 0.2, duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className={`flex sm:flex-col gap-4 sm:gap-0 min-w-0 ${place.order}`}
        >
            <div className={`w-24 h-28 shrink-0 sm:w-full overflow-hidden bg-ink-2 ${place.photo}`}>
                {d?.img && (
                    <img src={d.img} alt="" className="w-full h-full object-cover object-top" />
                )}
            </div>
            <div
                className="min-w-0 sm:border-t-4 sm:pt-3 border-l-4 sm:border-l-0 pl-3 sm:pl-0"
                style={{ borderColor: d?.color ?? "var(--color-neutral)" }}
            >
                <p className="font-display text-[40px] font-bold leading-none text-purple num">P{position}</p>
                <p className="h-card text-fg mt-2">{d?.name ?? prettyName(entry.driverId)}</p>
                <p className="text-[14px] text-fg-muted">{d?.team ?? "—"}</p>
                {entry.probability != null && (
                    <p className="mt-2 text-[14px] text-fg-muted">
                        <span className="font-bold text-fg num">{(entry.probability * 100).toFixed(1)}%</span>{" "}
                        podium probability
                    </p>
                )}
            </div>
        </motion.li>
    );
}

export default function PodiumStage({ raceName, podium }: Props) {
    const [p1, p2, p3] = podium;
    if (!p1 || !p2 || !p3) return null;

    return (
        <section aria-live="polite" className="py-4">
            <h3 className="h-section text-fg">{raceName}</h3>
            <p className="mt-2 mb-6 text-[14px] text-fg-muted">The model&apos;s predicted podium.</p>
            <ol className="grid grid-cols-1 sm:grid-cols-3 gap-5 sm:items-end max-w-[900px]">
                <DriverColumn entry={p1} position={1} />
                <DriverColumn entry={p2} position={2} />
                <DriverColumn entry={p3} position={3} />
            </ol>
        </section>
    );
}
