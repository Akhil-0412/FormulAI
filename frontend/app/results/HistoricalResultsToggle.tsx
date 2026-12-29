'use client';
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { motion } from "framer-motion";
import { SectionHeading } from '../components/ui/Primitives';
import { RaceResultBlock } from './RaceResultBlock';
import { RaceResult } from './data';

export default function HistoricalResultsToggle({
    historicalSeasons
}: {
    historicalSeasons: { year: number; results: RaceResult[] }[]
}) {
    const [openSeasons, setOpenSeasons] = useState<Record<number, boolean>>({});

    const toggleSeason = (year: number) => {
        setOpenSeasons(prev => ({
            ...prev,
            [year]: !prev[year]
        }));
    };

    return (
        <section className="mt-12" aria-labelledby="earlier-title">
            <SectionHeading id="earlier-title" title="Earlier seasons" />
            <p className="mb-4 text-[14px] text-fg-muted">Open a season to see its podiums.</p>

            {historicalSeasons.map((season) => {
                const isOpen = !!openSeasons[season.year];

                return (
                    <div key={season.year} className="border-t border-line">
                        <button
                            type="button"
                            onClick={() => toggleSeason(season.year)}
                            aria-expanded={isOpen}
                            className="flex items-center gap-4 w-full min-h-16 py-3 text-left transition-colors hover:bg-ink-2"
                        >
                            <span className="font-display text-[36px] font-extrabold leading-none num">{season.year}</span>
                            <span className="text-[14px] text-fg-muted">
                                {season.results.length} race{season.results.length !== 1 ? 's' : ''} listed
                            </span>
                            <ChevronDown className={`ml-auto w-6 h-6 shrink-0 text-fg-muted transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden />
                        </button>

                        {isOpen && (
                            <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
                                {season.results.map((result) => (
                                    <RaceResultBlock key={result.race} result={result} isHistorical />
                                ))}
                            </motion.div>
                        )}
                    </div>
                );
            })}
        </section>
    );
}
