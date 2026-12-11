"use client";

import { useEffect, useState } from "react";

export type JolpicaRace = {
    round: string;
    raceName: string;
    date: string;
    time?: string;
    Circuit?: { circuitName?: string };
    [k: string]: unknown;
};

export type SeasonInfo = {
    /** Newest season with a published schedule (Jolpica `current`); null while loading. */
    season: number | null;
    races: JolpicaRace[];
    loading: boolean;
};

/* One shared request for the whole app. */
let cached: Promise<{ season: number; races: JolpicaRace[] }> | null = null;

function loadCurrent() {
    cached ??= fetch("https://api.jolpi.ca/ergast/f1/current.json?limit=40")
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((j) => ({
            season: Number(j.MRData.RaceTable.season),
            races: (j.MRData.RaceTable.Races ?? []) as JolpicaRace[],
        }))
        .catch((e) => {
            cached = null; // let the next mount retry
            throw e;
        });
    return cached;
}

/** The one place the current season comes from. Nothing else hardcodes a year. */
export function useSeason(): SeasonInfo {
    const [s, setS] = useState<SeasonInfo>({ season: null, races: [], loading: true });
    useEffect(() => {
        let live = true;
        loadCurrent()
            .then((d) => live && setS({ ...d, loading: false }))
            .catch(() => live && setS({ season: null, races: [], loading: false }));
        return () => {
            live = false;
        };
    }, []);
    return s;
}
