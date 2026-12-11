"use client";

import { useRef } from "react";
import { ScrollContainerProvider } from "../lib/scrollContainer";

/**
 * Owns the ref to the real scrolling element (`<main>`) and exposes it via
 * context — see lib/scrollContainer.tsx for why this exists. Split out of
 * layout.tsx because that file exports `metadata`, which requires staying
 * a Server Component; refs need a Client Component.
 */
export default function AppShell({ children }: { children: React.ReactNode }) {
    const mainRef = useRef<HTMLElement>(null);

    return (
        <ScrollContainerProvider containerRef={mainRef}>
            <main
                id="main"
                ref={mainRef}
                className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-4 lg:p-8"
            >
                {children}
                <div className="h-10" aria-hidden />
            </main>
        </ScrollContainerProvider>
    );
}
