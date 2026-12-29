"use client";

import { useEffect, useState } from "react";
import { API_URL, useLatest } from "../lib/useLatest";
import { driverCode, prettyName } from "../constants/drivers";
import PageHeader from "../components/PageHeader";
import { EmptyState, Placeholder, SectionHeading } from "../components/ui/Primitives";

type MC = {
    results: { driver_id: string; podium_probability: number; p1_probability: number; p2_probability: number; p3_probability: number }[];
    most_likely_combo: string[];
    most_likely_combo_probability: number;
    n_simulations: number;
};
type SimDriver = { driver_id: string; baseline_prob: number; simulated_prob: number; delta_prob: number };
type Sim = { drivers: SimDriver[]; most_positively_affected: string | null; most_negatively_affected: string | null };

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 90000); // free-tier cold start can take ~1 min
    init?.signal?.addEventListener("abort", () => ctl.abort());
    try {
        const r = await fetch(url, { ...init, signal: ctl.signal });
        if (!r.ok) {
            const body = await r.json().catch(() => null);
            // FastAPI 422: detail is an array of { msg, loc, ... }
            const d = body?.detail;
            const msg = Array.isArray(d) ? d.map((x: { msg?: string }) => x.msg).filter(Boolean).join("; ") : d;
            throw new Error(msg || `Request failed (${r.status})`);
        }
        return r.json();
    } catch (e) {
        if (e instanceof TypeError || (e as Error).name === "AbortError")
            throw new Error("The model server did not respond");
        throw e;
    } finally {
        clearTimeout(t);
    }
}

const field = "min-h-11 w-full bg-ink-3 border border-line-strong rounded-[var(--radius-chip)] px-3 text-[16px] text-fg";
const split = "grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-10 items-start";

function ApiNote({ msg, onRetry }: { msg: string; onRetry?: () => void }) {
    return (
        <div className="border-y border-line-strong py-6" role="alert">
            <p className="h-card mb-2">Live model unavailable</p>
            <p className="text-[14px] leading-relaxed text-fg-muted max-w-[60ch]">
                {msg}. The free-tier backend sleeps when idle and can take about a minute to wake;
                try again shortly.
            </p>
            {onRetry && (
                <button type="button" onClick={onRetry} className="chip mt-4 min-h-11 px-5 text-[14px] font-semibold text-fg">
                    Try again
                </button>
            )}
        </div>
    );
}

function Waiting({ text }: { text: string }) {
    return (
        <div className="border-y border-line py-6" role="status">
            <p className="text-[14px] text-fg-muted mb-4">{text} If the server was asleep this can take about a minute.</p>
            <Placeholder lines={5} />
        </div>
    );
}

/** Driver code on a phone so the table fits; full name from sm up. */
function Name({ id }: { id: string }) {
    return (
        <>
            <abbr className="sm:hidden no-underline" title={prettyName(id)}>{driverCode(id)}</abbr>
            <span className="hidden sm:inline">{prettyName(id)}</span>
        </>
    );
}

function MonteCarlo({ season, round }: { season: number; round: number }) {
    const [n, setN] = useState(10000);
    const [state, setState] = useState<{ data?: MC; err?: string; busy: boolean }>({ busy: true });
    const [tick, setTick] = useState(0);

    useEffect(() => {
        let live = true;
        const ctl = new AbortController();
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setState({ busy: true });
        getJson<MC>(`${API_URL}/api/v1/predict/${season}/${round}/monte-carlo?n_simulations=${n}`, { signal: ctl.signal })
            .then((data) => live && setState({ data, busy: false }))
            .catch((e: Error) => live && setState({ err: e.message, busy: false }));
        return () => { live = false; ctl.abort(); };
    }, [season, round, n, tick]);

    return (
        <section aria-labelledby="mc" className="rise mb-14">
            <SectionHeading id="mc" title={`Monte Carlo, round ${round}`} />
            <div className={split}>
                <label className="flex flex-col gap-2 text-[14px] text-fg-muted">
                    Number of simulated races
                    <select value={n} onChange={(e) => setN(Number(e.target.value))} className={field}>
                        {[1000, 10000, 50000].map((v) => <option key={v} value={v}>{v.toLocaleString("en-GB")}</option>)}
                    </select>
                </label>
                <div className="min-w-0">
                    {state.busy && <Waiting text="Running the simulation." />}
                    {state.err && <ApiNote msg={state.err} onRetry={() => setTick((t) => t + 1)} />}
                    {state.data && (
                        <>
                            <div className="mb-6" role="status">
                                <p className="font-display text-[72px] sm:text-[96px] font-extrabold leading-none num">
                                    {pct(state.data.most_likely_combo_probability)}
                                </p>
                                <p className="mt-2 text-[14px] text-fg-muted">
                                    of {state.data.n_simulations.toLocaleString("en-GB")} simulated races ended with the most likely podium
                                </p>
                                <p className="mt-2 text-[18px] font-semibold text-purple">
                                    {state.data.most_likely_combo.map(prettyName).join(", ")}
                                </p>
                            </div>
                            <table className="timing w-full text-[14px]">
                                <caption className="sr-only">Chance of each finishing position, first ten drivers</caption>
                                <thead>
                                    <tr><th>Driver</th><th className="!text-right">P1</th><th className="!text-right">P2</th><th className="!text-right">P3</th><th className="!text-right">Podium</th></tr>
                                </thead>
                                <tbody>
                                    {state.data.results.slice(0, 10).map((r) => (
                                        <tr key={r.driver_id}>
                                            <td className="font-medium"><Name id={r.driver_id} /></td>
                                            <td className="text-right">{pct(r.p1_probability)}</td>
                                            <td className="text-right">{pct(r.p2_probability)}</td>
                                            <td className="text-right">{pct(r.p3_probability)}</td>
                                            <td className="text-right font-semibold">{pct(r.podium_probability)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </>
                    )}
                </div>
            </div>
        </section>
    );
}

function WhatIf({ season, round }: { season: number; round: number }) {
    const [sc, setSc] = useState(1);
    const [rain, setRain] = useState("");
    const [state, setState] = useState<{ data?: Sim; err?: string; busy: boolean }>({ busy: false });

    const run = async () => {
        setState({ busy: true });
        try {
            const data = await getJson<Sim>(`${API_URL}/api/v1/predict/${season}/${round}/simulate`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ sc_prob_multiplier: sc, rain_onset_lap: rain ? Number(rain) : null, n_runs: 1000 }),
            });
            setState({ data, busy: false });
        } catch (e) {
            setState({ err: (e as Error).message, busy: false });
        }
    };

    const moved = state.data?.drivers.slice().sort((x, y) => Math.abs(y.delta_prob) - Math.abs(x.delta_prob)).slice(0, 8);

    return (
        <section aria-labelledby="wi" className="rise">
            <SectionHeading id="wi" title="What if" />
            <p className="text-[14px] leading-relaxed text-fg-muted max-w-[60ch] mb-6">
                Change the race conditions and see who gains or loses podium chance. This needs live
                timing data for the chosen round, so it only works once a race session exists.
            </p>
            <div className={split}>
                <div className="flex flex-col gap-5">
                    <label className="flex flex-col gap-1 text-[14px] text-fg-muted">
                        Safety car odds
                        <span className="num font-display text-[44px] font-extrabold leading-none text-fg">{sc.toFixed(1)}x normal</span>
                        <input type="range" min={0} max={3} step={0.1} value={sc} onChange={(e) => setSc(Number(e.target.value))}
                            aria-valuetext={`${sc.toFixed(1)} times normal`} className="h-11 w-full accent-[var(--color-accent)]" />
                    </label>
                    <label className="flex flex-col gap-2 text-[14px] text-fg-muted">
                        Rain starts on lap (optional)
                        <input type="number" min={1} max={80} value={rain} onChange={(e) => setRain(e.target.value)} placeholder="Dry race" className={field} />
                    </label>
                    <button type="button" onClick={run} disabled={state.busy}
                        className="min-h-11 bg-accent hover:bg-accent-hot disabled:opacity-50 text-white text-[15px] font-semibold px-5 rounded-[var(--radius-chip)] transition-colors">
                        {state.busy ? "Running" : "Run scenario"}
                    </button>
                </div>
                <div className="min-w-0">
                    {!state.busy && !state.err && !moved && (
                        <p className="border-y border-line py-6 text-[14px] text-fg-muted">
                            Set the conditions, then run the scenario. The drivers whose chance changes most will appear here.
                        </p>
                    )}
                    {state.busy && <Waiting text="Running your scenario." />}
                    {state.err && <ApiNote msg={state.err} />}
                    {moved && (
                        <table className="timing w-full text-[14px]">
                            <caption className="sr-only">Podium chance before and after the scenario</caption>
                            <thead><tr><th>Driver</th><th className="!text-right">Baseline</th><th className="!text-right">Scenario</th><th className="!text-right">Change</th></tr></thead>
                            <tbody>
                                {moved.map((d) => (
                                    <tr key={d.driver_id}>
                                        <td className="font-medium"><Name id={d.driver_id} /> <span className="hidden sm:inline text-fg-subtle">{driverCode(d.driver_id)}</span></td>
                                        <td className="text-right">{pct(d.baseline_prob)}</td>
                                        <td className="text-right">{pct(d.simulated_prob)}</td>
                                        <td className={`text-right font-semibold ${d.delta_prob >= 0 ? "text-good" : "text-accent-hot"}`}>
                                            {d.delta_prob >= 0 ? "+" : ""}{(d.delta_prob * 100).toFixed(1)} pts
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            </div>
        </section>
    );
}

export default function SimulatorPage() {
    const { data, error } = useLatest();
    return (
        <div className="max-w-[1100px] mx-auto">
            <PageHeader title="Run the race again" lead="Re-run the latest forecast race thousands of times and count how often each driver lands P1, P2 and P3." />
            {error && <EmptyState message="The latest forecast file did not load, so there is no race to re-run." />}
            {!data && !error && <Placeholder lines={5} />}
            {data && (
                <>
                    <MonteCarlo season={data.season} round={data.race.round} />
                    <WhatIf season={data.season} round={data.race.round} />
                </>
            )}
        </div>
    );
}
