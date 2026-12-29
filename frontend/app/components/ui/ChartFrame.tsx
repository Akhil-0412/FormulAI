"use client";

import { ReactNode, useEffect, useRef, useState } from "react";

/**
 * The interactive box around a round-by-round chart. Draws at real pixel width
 * so text stays sharp on a phone, and lets pointer, touch and arrow keys pick a
 * round. `edges` gives the x of the first and last round for a given width.
 */
export default function ChartFrame({
    height,
    count,
    index,
    onIndex,
    label,
    valueText,
    edges,
    children,
}: {
    /** Reserved up front, so the page doesn't jump when the chart draws. */
    height: number;
    count: number;
    index: number;
    onIndex: (i: number | null) => void;
    label: string;
    valueText: string;
    edges: (width: number) => [number, number];
    children: (width: number) => ReactNode;
}) {
    const box = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(0);

    useEffect(() => {
        const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
        if (box.current) ro.observe(box.current);
        return () => ro.disconnect();
    }, []);

    const pick = (e: React.PointerEvent<HTMLDivElement>) => {
        const [from, to] = edges(width);
        const at = e.clientX - e.currentTarget.getBoundingClientRect().left;
        const i = Math.round(((at - from) / (to - from)) * (count - 1));
        onIndex(Math.max(0, Math.min(count - 1, i)));
    };
    const onKeyDown = (e: React.KeyboardEvent) => {
        const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: count - 1 }[e.key];
        if (next === undefined) return;
        e.preventDefault();
        onIndex(Math.max(0, Math.min(count - 1, next)));
    };

    return (
        <div
            ref={box}
            role="slider"
            tabIndex={0}
            aria-label={label}
            style={{ minHeight: height }}
            aria-valuemin={1}
            aria-valuemax={count}
            aria-valuenow={index + 1}
            aria-valuetext={valueText}
            onKeyDown={onKeyDown}
            onPointerMove={pick}
            onPointerDown={pick}
            onPointerLeave={(e) => e.pointerType === "mouse" && onIndex(null)}
            className="relative touch-pan-y cursor-crosshair focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent-hot"
        >
            {width > 0 && children(width)}
        </div>
    );
}
