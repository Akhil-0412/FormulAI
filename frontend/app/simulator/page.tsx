"use client";

import { useEffect, useState } from "react";
import { API_URL, useLatest } from "../lib/useLatest";
import { driverCode, prettyName } from "../constants/drivers";
import { EmptyState, Placeholder } from "../components/ui/Primitives";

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

function ApiNote({ msg }: { msg: string }) {
    return (
        <div className="card p-5" role="alert">
            <p className="text-[14px] font-medium mb-1">Live model unavailable</p>
            <p className="text-[13px] text-fg-muted max-w-[60ch]">
                {msg}. The free-tier backend sleeps when idle and can take about a minute to wake;
                try again shortly.
            </p>
        </div>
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
        <section aria-labelledby="mc" className="mb-10">
            <div className="flex flex-wrap items-end justify-between gap-3 mb-3">
                <h2 id="mc" className="h-section">Monte Carlo, round {round}</h2>
                <label className="text-[13px] text-fg-muted flex items-center gap-2">
                    Simulated races
                    <select value={n} onChange={(e) => setN(Number(e.target.value))}
                        className="bg-ink-3 border border-line-strong rounded-[var(--radius-chip)] px-2.5 py-1.5 text-fg">
                        {[1000, 10000, 50000].map((v) => <option key={v} value={v}>{v.toLocaleString("en-GB")}</option>)}
                    </select>
                </label>
            </div>
            {state.busy && <div className="card p-6"><Placeholder lines={6} /></div>}
            {state.err && (
                <>
                    <ApiNote msg={state.err} />
                    <button onClick={() => setTick((t) => t + 1)} className="chip mt-3 px-4 py-2 text-[14px] font-medium">Try again</button>
                </>
            )}
            {state.data && (
                <>
                    <p className="text-[15px] mb-3 max-w-[60ch]">
                        Most likely podium:{" "}
                        <strong className="font-semibold">{state.data.most_likely_combo.map(prettyName).join(", ")}</strong>
                        {" "}in {pct(state.data.most_likely_combo_probability)} of {state.data.n_simulations.toLocaleString("en-GB")} simulated races.
                    </p>
                    <div className="card overflow-x-auto">
                        <table className="timing w-full text-[14px] min-w-[520px]">
                            <thead>
                                <tr><th>Driver</th><th className="text-right">P1</th><th className="text-right">P2</th><th className="text-right">P3</th><th className="text-right">Podium</th></tr>
                            </thead>
                            <tbody>
                                {state.data.results.slice(0, 10).map((r) => (
                                    <tr key={r.driver_id}>
                                        <td className="font-medium">{prettyName(r.driver_id)}</td>
                                        <td className="text-right num">{pct(r.p1_probability)}</td>
                                        <td className="text-right num">{pct(r.p2_probability)}</td>
                                        <td className="text-right num">{pct(r.p3_probability)}</td>
                                        <td className="text-right num font-semibold">{pct(r.podium_probability)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </>
            )}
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
        <section aria-labelledby="wi">
            <h2 id="wi" className="h-section mb-1">What if</h2>
            <p className="text-[14px] text-fg-muted max-w-[60ch] mb-4">
                Change the race conditions and see who gains or loses podium chance. This needs live
                timing data for the chosen round, so it only works once a race session exists.
            </p>
            <div className="card p-5 grid sm:grid-cols-[1fr_1fr_auto] gap-5 items-end mb-4">
                <label className="text-[13px] text-fg-muted flex flex-col gap-2">
                    Safety car odds: <span className="num text-fg text-[15px]">{sc.toFixed(1)}x normal</span>
                    <input type="range" min={0} max={3} step={0.1} value={sc} onChange={(e) => setSc(Number(e.target.value))} className="accent-[var(--color-accent)]" />
                </label>
                <label className="text-[13px] text-fg-muted flex flex-col gap-2">
                    Rain starts on lap (optional)
                    <input type="number" min={1} max={80} value={rain} onChange={(e) => setRain(e.target.value)} placeholder="Dry race"
                        className="bg-ink-3 border border-line-strong rounded-[var(--radius-chip)] px-3 py-2 text-[15px] text-fg" />
                </label>
                <button onClick={run} disabled={state.busy}
                    className="bg-accent hover:bg-accent-hot disabled:opacity-50 text-white font-semibold px-5 py-2.5 rounded-[var(--radius-chip)]">
                    {state.busy ? "Running" : "Run scenario"}
                </button>
            </div>
            {state.err && <ApiNote msg={state.err} />}
            {moved && (
                <div className="card overflow-x-auto">
                    <table className="timing w-full text-[14px] min-w-[440px]">
                        <thead><tr><th>Driver</th><th className="text-right">Baseline</th><th className="text-right">Scenario</th><th className="text-right">Change</th></tr></thead>
                        <tbody>
                            {moved.map((d) => (
                                <tr key={d.driver_id}>
                                    <td className="font-medium">{prettyName(d.driver_id)} <span className="text-fg-subtle">{driverCode(d.driver_id)}</span></td>
                                    <td className="text-right num">{pct(d.baseline_prob)}</td>
                                    <td className="text-right num">{pct(d.simulated_prob)}</td>
                                    <td className={`text-right num font-semibold ${d.delta_prob >= 0 ? "text-good" : "text-accent-hot"}`}>
                                        {d.delta_prob >= 0 ? "+" : ""}{(d.delta_prob * 100).toFixed(1)} pts
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
}

export default function SimulatorPage() {
    const { data, error } = useLatest();
    return (
        <div className="max-w-[1400px] mx-auto [&>section]:max-w-[1000px]">
            <h1 className="h-display mb-2">Run the race again</h1>
            <p className="text-[15px] text-fg-muted max-w-[60ch] mb-8">
                Re-run the next race thousands of times and count how often each driver lands P1, P2 and P3.
            </p>
            {error && <div className="card p-6"><EmptyState message="The next round is unknown because the forecast file did not load." /></div>}
            {data && (
                <>
                    <MonteCarlo season={data.season} round={data.race.round} />
                    <WhatIf season={data.season} round={data.race.round} />
                </>
            )}
        </div>
    );
}
