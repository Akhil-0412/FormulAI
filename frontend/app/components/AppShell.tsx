/// <reference types="react/canary" />
"use client";

import { useEffect, useRef, ViewTransition } from "react";
import { usePathname } from "next/navigation";
import { MotionConfig } from "framer-motion";
import { ScrollContainerProvider } from "../lib/scrollContainer";

/**
 * Owns the ref to the real scrolling element (`<main>`) and exposes it via
 * context — see lib/scrollContainer.tsx for why this exists. Split out of
 * layout.tsx because that file exports `metadata`, which requires staying
 * a Server Component; refs need a Client Component.
 */
export default function AppShell({ children }: { children: React.ReactNode }) {
    const mainRef = useRef<HTMLElement>(null);
    const pathname = usePathname();

    /* The router scrolls the window, which never moves here. */
    useEffect(() => {
        mainRef.current?.scrollTo(0, 0);
    }, [pathname]);

    return (
        <ScrollContainerProvider containerRef={mainRef}>
            <MotionConfig reducedMotion="user">
                <main
                    id="main"
                    ref={mainRef}
                    className="relative flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-4 lg:p-8"
                >
                    <ViewTransition default="page">
                        <div>{children}</div>
                    </ViewTransition>
                    <div className="h-10" aria-hidden />
                </main>
            </MotionConfig>
        </ScrollContainerProvider>
    );
}
