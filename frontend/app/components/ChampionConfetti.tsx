"use client";

import { useEffect, useRef } from "react";

/** One-time ticker-tape burst in the champion's colours. Canvas only, no library. */
export default function ChampionConfetti({ colors, storageKey }: { colors: string[]; storageKey: string }) {
    const ref = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = ref.current;
        if (!canvas) return;
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        try {
            if (sessionStorage.getItem(storageKey)) return;
            sessionStorage.setItem(storageKey, "1");
        } catch { /* storage blocked: just play it */ }

        const ctx = canvas.getContext("2d")!;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = (canvas.width = innerWidth * dpr);
        const h = (canvas.height = innerHeight * dpr);
        const palette = [...colors, "#d9b66a", "#f5f1e8"]; // champagne + white

        // Two cannons from the lower corners, strips fall under gravity.
        const bits = Array.from({ length: 110 }, (_, i) => {
            const left = i % 2 === 0;
            const angle = (left ? -60 : -120) * (Math.PI / 180) + (Math.random() - 0.5) * 0.7;
            const speed = (9 + Math.random() * 9) * dpr;
            return {
                x: left ? 0 : w, y: h * 0.85,
                vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
                len: (8 + Math.random() * 10) * dpr, wid: (3 + Math.random() * 2) * dpr,
                rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3,
                color: palette[i % palette.length],
            };
        });

        let raf = 0;
        const start = performance.now();
        const frame = (t: number) => {
            const life = (t - start) / 3600;
            ctx.clearRect(0, 0, w, h);
            ctx.globalAlpha = Math.min(1, (1 - life) * 3);
            for (const b of bits) {
                b.vx *= 0.985; b.vy = b.vy * 0.985 + 0.35 * dpr;
                b.x += b.vx; b.y += b.vy; b.rot += b.vr;
                ctx.save();
                ctx.translate(b.x, b.y); ctx.rotate(b.rot);
                ctx.fillStyle = b.color;
                ctx.fillRect(-b.len / 2, -b.wid / 2, b.len, b.wid);
                ctx.restore();
            }
            if (life < 1) raf = requestAnimationFrame(frame);
            else ctx.clearRect(0, 0, w, h);
        };
        raf = requestAnimationFrame(frame);
        return () => cancelAnimationFrame(raf);
    }, [colors, storageKey]);

    return <canvas ref={ref} aria-hidden className="fixed inset-0 w-full h-full pointer-events-none z-50" />;
}
