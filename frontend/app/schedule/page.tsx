'use client';
import { ChevronDown, Info } from "lucide-react";
import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import PageHeader from "../components/PageHeader";
import DriverAvatar from "../components/ui/DriverAvatar";
import TrackOutline from "../components/ui/TrackOutline";
import { TEAM_COLORS } from "../constants/drivers";
import { useTrackShapes } from "../lib/useLatest";
import { registryTeam } from "../results/data";

interface BacktestRace {
    round: number;
    race_name: string;
    predicted: string[];
    actual: string[];
    correct: number;
    brier_score: number;
    probabilities: Record<string, number>;
    is_future?: boolean;
}

const DRIVER_DATA: Record<string, { name: string; team: string }> = {
    max_verstappen: { name: "Max Verstappen", team: "Red Bull Racing" },
    norris: { name: "Lando Norris", team: "McLaren" },
    piastri: { name: "Oscar Piastri", team: "McLaren" },
    leclerc: { name: "Charles Leclerc", team: "Ferrari" },
    hamilton: { name: "Lewis Hamilton", team: "Ferrari" },
    russell: { name: "George Russell", team: "Mercedes" },
    antonelli: { name: "Kimi Antonelli", team: "Mercedes" },
    alonso: { name: "Fernando Alonso", team: "Aston Martin" },
    stroll: { name: "Lance Stroll", team: "Aston Martin" },
    gasly: { name: "Pierre Gasly", team: "Alpine" },
    colapinto: { name: "Franco Colapinto", team: "Alpine" },
    doohan: { name: "Franco Colapinto", team: "Alpine" },
    albon: { name: "Alex Albon", team: "Williams" },
    sainz: { name: "Carlos Sainz", team: "Williams" },
    ocon: { name: "Esteban Ocon", team: "Haas" },
    bearman: { name: "Oliver Bearman", team: "Haas" },
    arvid_lindblad: { name: "Arvid Lindblad", team: "RB" },
    tsunoda: { name: "Arvid Lindblad", team: "RB" },
    hadjar: { name: "Isack Hadjar", team: "Red Bull Racing" },
    lawson: { name: "Liam Lawson", team: "RB" },
    hulkenberg: { name: "Nico Hulkenberg", team: "Audi" },
    bortoleto: { name: "Gabriel Bortoleto", team: "Audi" },
    perez: { name: "Sergio Pérez", team: "Cadillac" },
    bottas: { name: "Valtteri Bottas", team: "Cadillac" },
};

const getDriverInfo = (id: string) => DRIVER_DATA[id] || { name: id.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase()), team: "Unknown" };

const CALENDAR = [
    { round: 1, name: "FORMULA 1 QATAR AIRWAYS AUSTRALIAN GRAND PRIX 2026", date: "06 - 08 Mar", location: "Australia", status: "Completed" },
    { round: 2, name: "FORMULA 1 HEINEKEN CHINESE GRAND PRIX 2026", date: "13 - 15 Mar", location: "China", status: "Completed" },
    { round: 3, name: "FORMULA 1 ARAMCO JAPANESE GRAND PRIX 2026", date: "27 - 29 Mar", location: "Japan", status: "Completed" },
    { round: 4, name: "FORMULA 1 CRYPTO.COM MIAMI GRAND PRIX 2026", date: "01 - 03 May", location: "Miami", status: "Upcoming" },
    { round: 5, name: "FORMULA 1 LENOVO GRAND PRIX DU CANADA 2026", date: "22 - 24 May", location: "Canada", status: "Upcoming" },
    { round: 6, name: "FORMULA 1 LOUIS VUITTON GRAND PRIX DE MONACO 2026", date: "05 - 07 Jun", location: "Monaco", status: "Upcoming" },
    { round: 7, name: "FORMULA 1 MSC CRUISES GRAN PREMIO DE BARCELONA-CATALUNYA 2026", date: "12 - 14 Jun", location: "Barcelona-Catalunya", status: "Upcoming" },
    { round: 8, name: "FORMULA 1 LENOVO AUSTRIAN GRAND PRIX 2026", date: "26 - 28 Jun", location: "Austria", status: "Upcoming" },
    { round: 9, name: "FORMULA 1 PIRELLI BRITISH GRAND PRIX 2026", date: "03 - 05 Jul", location: "Great Britain", status: "Upcoming" },
    { round: 10, name: "FORMULA 1 MOËT & CHANDON BELGIAN GRAND PRIX 2026", date: "17 - 19 Jul", location: "Belgium", status: "Upcoming" },
    { round: 11, name: "FORMULA 1 AWS HUNGARIAN GRAND PRIX 2026", date: "24 - 26 Jul", location: "Hungary", status: "Upcoming" },
    { round: 12, name: "FORMULA 1 HEINEKEN DUTCH GRAND PRIX 2026", date: "21 - 23 Aug", location: "Netherlands", status: "Upcoming" },
    { round: 13, name: "FORMULA 1 PIRELLI GRAN PREMIO D'ITALIA 2026", date: "04 - 06 Sep", location: "Italy", status: "Upcoming" },
    { round: 14, name: "FORMULA 1 TAG HEUER GRAN PREMIO DE ESPAÑA 2026", date: "11 - 13 Sep", location: "Spain", status: "Upcoming" },
    { round: 15, name: "FORMULA 1 QATAR AIRWAYS AZERBAIJAN GRAND PRIX 2026", date: "24 - 26 Sep", location: "Azerbaijan", status: "Upcoming" },
    { round: 16, name: "FORMULA 1 SINGAPORE AIRLINES SINGAPORE GRAND PRIX 2026", date: "09 - 11 Oct", location: "Singapore", status: "Upcoming" },
    { round: 17, name: "FORMULA 1 MSC CRUISES UNITED STATES GRAND PRIX 2026", date: "23 - 25 Oct", location: "United States", status: "Upcoming" },
    { round: 18, name: "FORMULA 1 GRAN PREMIO DE LA CIUDAD DE MÉXICO 2026", date: "30 Oct - 01 Nov", location: "Mexico", status: "Upcoming" },
    { round: 19, name: "FORMULA 1 MSC CRUISES GRANDE PRÊMIO DE SÃO PAULO 2026", date: "06 - 08 Nov", location: "Brazil", status: "Upcoming" },
    { round: 20, name: "FORMULA 1 HEINEKEN LAS VEGAS GRAND PRIX 2026", date: "19 - 21 Nov", location: "Las Vegas", status: "Upcoming" },
    { round: 21, name: "FORMULA 1 QATAR AIRWAYS QATAR GRAND PRIX 2026", date: "27 - 29 Nov", location: "Qatar", status: "Upcoming" },
    { round: 22, name: "FORMULA 1 ETIHAD AIRWAYS ABU DHABI GRAND PRIX 2026", date: "04 - 06 Dec", location: "Abu Dhabi", status: "Upcoming" },
];

/** CALENDAR location -> circuit outline slug (lib/circuits.ts). */
const TRACK_SLUG: Record<string, string> = {
    "Australia": "melbourne", "China": "shanghai", "Japan": "suzuka", "Miami": "miami",
    "Canada": "montreal", "Monaco": "montecarlo", "Barcelona-Catalunya": "catalunya",
    "Austria": "spielberg", "Great Britain": "silverstone", "Belgium": "spafrancorchamps",
    "Hungary": "hungaroring", "Netherlands": "zandvoort", "Italy": "monza", "Spain": "madring",
    "Azerbaijan": "baku", "Singapore": "singapore", "United States": "austin",
    "Mexico": "mexicocity", "Brazil": "interlagos", "Las Vegas": "lasvegas",
    "Qatar": "lusail", "Abu Dhabi": "yasmarina",
};

function Podium({ title, ids, marker = "" }: { title: string; ids: string[]; marker?: string }) {
    return (
        <div>
            <h3 className="h-card flex items-center gap-2 mb-2">
                {marker && <span className={`w-2.5 h-2.5 ${marker}`} aria-hidden />}
                {title}
            </h3>
            <ol className="divide-y divide-line">
                {ids.slice(0, 3).map((id, i) => {
                    const d = getDriverInfo(id);
                    return (
                        <li key={id} className="flex items-center gap-3 py-2.5">
                            <span className="w-5 font-display text-[26px] font-extrabold leading-none num text-fg-muted">
                                <span className="sr-only">Position </span>{i + 1}
                            </span>
                            <DriverAvatar driverKey={d.name} size={44} />
                            <div className="min-w-0">
                                <p className="text-[15px] font-semibold">{d.name}</p>
                                <p className="flex items-center gap-2 text-[13px] text-fg-muted">
                                    <span className="w-1 h-3" style={{ backgroundColor: TEAM_COLORS[registryTeam(d.team)] }} aria-hidden />
                                    {d.team}
                                </p>
                            </div>
                        </li>
                    );
                })}
            </ol>
        </div>
    );
}

export default function SchedulePage() {
    const [notification, setNotification] = useState<string | null>(null);
    const [backtestData, setBacktestData] = useState<BacktestRace[]>([]);
    const [expandedRound, setExpandedRound] = useState<number | string | null>(null);
    const [loadFailed, setLoadFailed] = useState(false);
    const { data: shapes } = useTrackShapes();

    useEffect(() => {
        fetch("/data/rolling_backtest_2026.json")
            .then(res => res.json())
            .then(data => setBacktestData(data))
            .catch(err => {
                console.error("Could not load backtest data in schedule view", err);
                setLoadFailed(true);
            });
    }, []);

    const handleRaceClick = (race: (typeof CALENDAR)[number]) => {
        const raceData = backtestData.find(r => r.round === race.round);
        if (raceData) {
            setExpandedRound(expandedRound === race.round ? null : race.round);
        } else {
            setNotification(`No prediction for ${race.name} yet. The races before it need to finish first.`);
            setTimeout(() => setNotification(null), 3000);
        }
    };

    return (
        <div className="max-w-5xl mx-auto">
            <PageHeader title="2026 schedule" lead="Every race weekend. Open a race to compare the model's predicted podium with the result." />

            {/* Notification toast */}
            <div role="status" className="fixed top-24 inset-x-4 z-50 flex justify-center pointer-events-none">
                <AnimatePresence>
                    {notification && (
                        <motion.p
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 12 }}
                            className="card-raised flex items-start gap-3 max-w-xl px-4 py-3 text-[14px]"
                        >
                            <Info className="w-5 h-5 shrink-0 text-fg-muted" aria-hidden />
                            {notification}
                        </motion.p>
                    )}
                </AnimatePresence>
            </div>

            {loadFailed && (
                <p role="alert" className="mb-4 text-[14px] text-accent-hot">
                    Predictions couldn&apos;t be loaded. Reload the page to try again.
                </p>
            )}

            <ol className="border-b border-line">
                {CALENDAR.map((race, idx) => {
                    const raceData = typeof race.round === 'number' ? backtestData.find(r => r.round === race.round) : null;
                    const isExpanded = expandedRound === race.round;
                    const panelId = `round-${race.round}`;

                    return (
                        <li key={`${race.round}-${idx}`} className="rise border-t border-line">
                            <h2>
                                <button
                                    type="button"
                                    onClick={() => handleRaceClick(race)}
                                    aria-expanded={raceData ? isExpanded : undefined}
                                    aria-controls={raceData && isExpanded ? panelId : undefined}
                                    className="flex items-center gap-2 sm:gap-6 w-full py-5 text-left transition-colors hover:bg-ink-2"
                                >
                                    <span className="w-9 sm:w-20 shrink-0 text-center font-display text-[36px] sm:text-[60px] font-extrabold leading-none num">
                                        <span className="sr-only">Round </span>{race.round}
                                    </span>
                                    <span className="flex-1 min-w-0">
                                        <span className="block text-[14px] text-fg-muted num">{race.date} · {race.location}</span>
                                        <span className="block h-card sm:!text-[24px] my-1.5">{race.name}</span>
                                        <span className={`block text-[13px] ${raceData?.is_future ? 'text-purple' : 'text-fg-subtle'}`}>
                                            {raceData ? (raceData.is_future ? 'Upcoming prediction' : 'Completed') : race.status}
                                        </span>
                                    </span>
                                    <TrackOutline shape={shapes?.[TRACK_SLUG[race.location]]} className="w-12 h-12 sm:w-24 sm:h-24 shrink-0 text-fg-muted" />
                                    <span className="w-5 shrink-0">
                                        {raceData && <ChevronDown className={`w-5 h-5 text-fg-muted transition-transform ${isExpanded ? 'rotate-180' : ''}`} aria-hidden />}
                                    </span>
                                </button>
                            </h2>

                            {isExpanded && raceData && (
                                <motion.div
                                    id={panelId}
                                    initial={{ opacity: 0, y: -8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{ duration: 0.25 }}
                                    className="grid gap-8 md:grid-cols-2 pb-8 sm:pl-26"
                                >
                                    <Podium title="Model's predicted podium" ids={raceData.predicted} marker="bg-purple" />
                                    {raceData.is_future ? (
                                        <div>
                                            <h3 className="h-card mb-2">Actual podium</h3>
                                            <p className="text-[14px] text-fg-muted">To be announced after the race.</p>
                                        </div>
                                    ) : (
                                        <Podium title="Actual podium" ids={raceData.actual} />
                                    )}
                                </motion.div>
                            )}
                        </li>
                    );
                })}
            </ol>
        </div>
    );
}
