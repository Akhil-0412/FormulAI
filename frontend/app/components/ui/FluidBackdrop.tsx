"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore, useState } from "react";
import { Pause, Play } from "lucide-react";

const LiquidEther = dynamic(() => import("./LiquidEther"), { ssr: false });

const media = (q: string) => (cb: () => void) => {
    const m = window.matchMedia(q);
    m.addEventListener("change", cb);
    return () => m.removeEventListener("change", cb);
};
const REDUCE = "(prefers-reduced-motion: reduce)";
const TOUCH = "(pointer: coarse)";
const onReduce = media(REDUCE);
const onTouch = media(TOUCH);

/**
 * Smoke in `color` behind its (position: relative) parent, stirred by the
 * pointer. One per page, never behind a chart or table. Reduced motion gets a
 * still wash; touch screens get the opening swirl only, to spare the battery.
 */
export default function FluidBackdrop({ color }: { color: string }) {
    const still = useSyncExternalStore(onReduce, () => matchMedia(REDUCE).matches, () => true);
    const touch = useSyncExternalStore(onTouch, () => matchMedia(TOUCH).matches, () => true);
    const [paused, setPaused] = useState(false);

    return (
        <>
            <div aria-hidden className="fluid-mask absolute inset-0 -z-10" style={{ ["--fluid" as string]: color }}>
                {!still && (
                    <LiquidEther
                        colors={["#09090a", color, "#f3f1ec"]}
                        intensity={0.8}
                        autoDemo={!touch && !paused}
                        autoSpeed={0.35}
                        cursorSize={touch ? 70 : 120}
                        resolution={touch ? 0.3 : 0.5}
                        maxDevicePixelRatio={touch ? 1 : 1.5}
                        clickBurst={false}
                    />
                )}
            </div>
            {!still && !touch && (
                <button
                    type="button"
                    onClick={() => setPaused((p) => !p)}
                    aria-label={paused ? "Play background motion" : "Pause background motion"}
                    className="chip absolute right-4 top-4 grid place-items-center w-11 h-11"
                >
                    {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                </button>
            )}
        </>
    );
}
