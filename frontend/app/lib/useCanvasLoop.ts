"use client";

import { RefObject, useEffect, useRef } from "react";

export type Frame = { w: number; h: number; now: number; dt: number; still: boolean };

/**
 * Drives a 2D canvas. `step` draws one frame and returns true while it still
 * has something to animate. The loop sleeps when it returns false, when the
 * canvas is off screen, and after one frame under reduced motion (`still`:
 * draw the finished state). Every render, resize or `wake()` starts it again.
 */
export function useCanvasLoop(
    ref: RefObject<HTMLCanvasElement | null>,
    step: (ctx: CanvasRenderingContext2D, f: Frame) => boolean
) {
    const stepRef = useRef(step);
    const wake = useRef<() => void>(() => {});

    useEffect(() => {
        stepRef.current = step;
        wake.current();
    });

    useEffect(() => {
        const canvas = ref.current;
        const ctx = canvas?.getContext("2d");
        if (!canvas || !ctx) return;
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
        let raf = 0, last = 0, w = 0, h = 0, visible = true;

        const frame = (now: number) => {
            raf = 0;
            const dt = Math.min(Math.max(now - last, 0) / 1000, 1 / 30);
            last = now;
            ctx.clearRect(0, 0, w, h);
            const more = stepRef.current(ctx, { w, h, now, dt, still: reduce.matches });
            if (more && visible && !reduce.matches) raf = requestAnimationFrame(frame);
        };
        wake.current = () => {
            if (raf || !visible || !w) return;
            last = performance.now();
            raf = requestAnimationFrame(frame);
        };

        const ro = new ResizeObserver(() => {
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            w = canvas.clientWidth;
            h = canvas.clientHeight;
            canvas.width = w * dpr;
            canvas.height = h * dpr;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            wake.current();
        });
        ro.observe(canvas);
        const io = new IntersectionObserver(([e]) => {
            visible = e.isIntersecting;
            wake.current();
        });
        io.observe(canvas);

        return () => {
            cancelAnimationFrame(raf);
            ro.disconnect();
            io.disconnect();
            wake.current = () => {};
        };
    }, [ref]);

    return wake;
}
