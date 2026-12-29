"use client";

import { useEffect, useRef } from "react";
import { useCanvasLoop } from "../../lib/useCanvasLoop";

const COUNT = 700;
const LAP_MS = 5000;

/**
 * A circuit drawn in particles. Changing `shape` makes them fly from one
 * layout to the next; a light then runs one lap and stops. The pointer pushes
 * particles aside and sends another lap. `shape` is a flat [x0, y0, x1, y1…]
 * list in a 1000×1000 box, from useTrackShapes().
 */
export default function TrackCanvas({
    shape,
    label,
    color = "#e10600",
    className = "",
}: {
    shape: number[];
    label: string;
    color?: string;
    className?: string;
}) {
    const ref = useRef<HTMLCanvasElement>(null);
    const dots = useRef<{ x: number; y: number; vx: number; vy: number; u: number; k: number }[]>([]);
    const lapStart = useRef(0);
    const pointer = useRef<{ x: number; y: number } | null>(null);

    const wake = useCanvasLoop(ref, (ctx, { w, h, now, dt, still }) => {
        const pad = 14;
        const s = (Math.min(w, h) - pad * 2) / 1000;
        const ox = (w - 1000 * s) / 2, oy = (h - 1000 * s) / 2;
        const n = shape.length / 2;
        const at = (u: number) => {
            const f = u * n, i = Math.floor(f) % n, j = (i + 1) % n, t = f - Math.floor(f);
            return [
                ox + (shape[i * 2] + (shape[j * 2] - shape[i * 2]) * t) * s,
                oy + (shape[i * 2 + 1] + (shape[j * 2 + 1] - shape[i * 2 + 1]) * t) * s,
            ];
        };

        if (!dots.current.length) {
            dots.current = Array.from({ length: COUNT }, (_, i) => ({
                x: w / 2 + (Math.random() - 0.5) * w,
                y: h / 2 + (Math.random() - 0.5) * h,
                vx: 0, vy: 0,
                u: i / COUNT,
                k: 25 + Math.random() * 55,
            }));
        }
        if (!lapStart.current) lapStart.current = now + 900; // let the shape form first

        ctx.beginPath();
        for (let i = 0; i <= n; i++) {
            const [x, y] = at((i % n) / n);
            if (i) ctx.lineTo(x, y);
            else ctx.moveTo(x, y);
        }
        ctx.strokeStyle = "rgba(243,241,236,0.10)";
        ctx.lineWidth = 7;
        ctx.lineJoin = "round";
        ctx.stroke();

        const lap = (now - lapStart.current) / LAP_MS;
        const racing = !still && lap >= 0 && lap < 1;
        let moving = false;
        for (const d of dots.current) {
            const [tx, ty] = at(d.u);
            if (still) {
                d.x = tx; d.y = ty; d.vx = d.vy = 0;
            } else {
                let ax = (tx - d.x) * d.k - d.vx * 9;
                let ay = (ty - d.y) * d.k - d.vy * 9;
                if (pointer.current) {
                    const px = d.x - pointer.current.x, py = d.y - pointer.current.y;
                    const r = Math.hypot(px, py) || 1;
                    if (r < 60) { ax += (px / r) * (60 - r) * 90; ay += (py / r) * (60 - r) * 90; }
                }
                d.vx += ax * dt; d.vy += ay * dt;
                d.x += d.vx * dt; d.y += d.vy * dt;
                if (Math.abs(tx - d.x) + Math.abs(ty - d.y) > 0.4) moving = true;
            }
            const behind = racing ? (lap - d.u + 1) % 1 : 1;
            const glow = racing && lap >= d.u ? Math.max(0, 1 - behind / 0.14) : 0;
            const size = 1.7 + glow * 2.2;
            ctx.globalAlpha = 0.7 + glow * 0.3;
            ctx.fillStyle = glow > 0.6 ? "#fff" : color;
            ctx.fillRect(d.x - size / 2, d.y - size / 2, size, size);
        }
        ctx.globalAlpha = 1;
        return moving || lap < 1 || !!pointer.current;
    });

    useEffect(() => {
        lapStart.current = 0;
        wake.current();
    }, [shape, wake]);

    return (
        <canvas
            ref={ref}
            role="img"
            aria-label={label}
            className={`block w-full h-full ${className}`}
            onPointerMove={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                pointer.current = { x: e.clientX - r.left, y: e.clientY - r.top };
                if (performance.now() - lapStart.current > LAP_MS) lapStart.current = performance.now();
                wake.current();
            }}
            onPointerLeave={() => { pointer.current = null; }}
        />
    );
}
