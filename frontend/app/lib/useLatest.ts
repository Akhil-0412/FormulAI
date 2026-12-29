"use client";

import { useEffect, useState } from "react";

/** Shape of public/data/latest_prediction.json (written by the pipeline). */
export type Latest = {
    season: number;
    data_through: string;
    model_version: string;
    regime: string;
    race: { round: number; race_name: string; grand_prix: string; date: string };
    podium: string[];
    podium_probabilities: Record<string, number>;
    win_probabilities: Record<string, number>;
    season_backtest?: { races: number; avg_correct_out_of_3: number };
};

export type BacktestRound = {
    round: number;
    race_name: string;
    predicted: string[];
    actual: string[];
    correct: number;
    winner_correct: boolean;
    brier_score: number;
    ndcg_at_3: number;
    probabilities: Record<string, number>;
    win_probabilities: Record<string, number>;
    regime?: string;
};

type State<T> = { data: T | null; loading: boolean; error: boolean };

function useStatic<T>(path: string): State<T> {
    const [s, setS] = useState<State<T>>({ data: null, loading: true, error: false });
    useEffect(() => {
        let live = true;
        setS({ data: null, loading: true, error: false });
        fetch(path)
            .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
            .then((data) => live && setS({ data, loading: false, error: false }))
            .catch(() => live && setS({ data: null, loading: false, error: true }));
        return () => {
            live = false;
        };
    }, [path]);
    return s;
}

export const useLatest = () => useStatic<Latest>("/data/latest_prediction.json");
export const useBacktest = (year: number) =>
    useStatic<BacktestRound[]>(`/data/rolling_backtest_${year}.json`);

/** Circuit outlines by slug (lib/circuits.ts), plus "sepang". Flat [x, y, …] in a 1000×1000 box. */
export const useTrackShapes = () => useStatic<Record<string, number[]>>("/data/track-shapes.json");

export const API_URL =
    process.env.NEXT_PUBLIC_API_URL || "https://akhil-008-formulai-backend-api.hf.space";
