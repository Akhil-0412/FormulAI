"use client";

import { motion, AnimatePresence } from "framer-motion";

export type PipelineStage = "idle" | "ingesting" | "processing" | "calibrating" | "complete";

interface Props {
    stage: PipelineStage;
}

const STEPS = [
    { stage: "ingesting", title: "Gathering inputs" },
    { stage: "processing", title: "Ranking drivers (XGBoost LambdaMART)" },
    { stage: "calibrating", title: "Calibrating probabilities (Plackett-Luce)" },
];

const featuresGrouped = [
    { category: "Qualifying", items: ["Grid position", "Qualifying gap to pole", "Q3 reached"] },
    { category: "Driver form", items: ["Average position, last 5", "Average position, last 3", "Podium rate", "Recent DNF rate"] },
    { category: "Circuit history", items: ["Average position", "Best position", "Overtake difficulty", "Circuit type"] },
    { category: "Championship", items: ["Championship position", "Championship points", "Constructor reliability"] },
    { category: "Weather", items: ["Temperature", "Rain probability", "Wind speed", "Humidity"] },
];

/** A timed walkthrough of the model's steps. It computes nothing itself. */
export default function CinematicPipeline({ stage }: Props) {
    const current = STEPS.findIndex((s) => s.stage === stage);

    return (
        <AnimatePresence>
            {current >= 0 && (
                <motion.div
                    key="pipeline"
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                    className="border-t border-line-strong pt-5"
                >
                    <p className="h-card text-fg" role="status">{STEPS[current].title}</p>

                    <div className="mt-4 h-1 bg-ink-3 overflow-hidden" aria-hidden>
                        <motion.div
                            className="h-full w-full bg-accent origin-left"
                            initial={{ scaleX: 0 }}
                            animate={{ scaleX: (current + 1) / STEPS.length }}
                            transition={{ duration: 0.35, ease: "easeOut" }}
                        />
                    </div>

                    <ol className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2 text-[14px]">
                        {STEPS.map((step, i) => (
                            <li
                                key={step.stage}
                                aria-current={i === current ? "step" : undefined}
                                className={i <= current ? "text-fg" : "text-fg-subtle"}
                            >
                                {i + 1}. {step.title}
                            </li>
                        ))}
                    </ol>

                    <dl className="mt-6 grid grid-cols-2 lg:grid-cols-5 gap-x-4 gap-y-5">
                        {featuresGrouped.map((group) => (
                            <div key={group.category}>
                                <dt className="text-[14px] font-semibold text-fg">{group.category}</dt>
                                {group.items.map((item) => (
                                    <dd key={item} className="text-[13px] leading-relaxed text-fg-muted">{item}</dd>
                                ))}
                            </div>
                        ))}
                    </dl>

                    <p className="mt-5 text-[13px] text-fg-muted">
                        This is an animated walkthrough of the model&apos;s steps. Any pick shown afterwards
                        comes from stored backtest data.
                    </p>
                </motion.div>
            )}
        </AnimatePresence>
    );
}
