"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Freshness from "./Freshness";

const links = [
    { name: "Forecast", href: "/" },
    { name: "Accuracy", href: "/accuracy" },
    { name: "Compare", href: "/compare" },
    { name: "Simulator", href: "/simulator" },
    { name: "Schedule", href: "/schedule" },
    { name: "Results", href: "/results" },
    { name: "Standings", href: "/standings" },
    { name: "Tracks", href: "/tracks" },
    { name: "Teams", href: "/teams" },
    { name: "Predictions", href: "/predictions" },
    { name: "ParcFermé AI", href: "/parcferme" },
];

/**
 * Masthead: wordmark left, data freshness right, section links below as a
 * scrollable strip (a masthead on desktop, a swipe row on a phone). The
 * kerb stripe is the only decoration.
 */
export default function SiteHeader() {
    const pathname = usePathname();

    return (
        <header className="shrink-0 bg-ink-0 border-b border-line">
            <div className="flex items-center justify-between gap-4 px-4 lg:px-8 pt-3 min-w-0">
                <Link
                    href="/"
                    className="shrink-0 font-display text-[34px] font-black leading-none uppercase tracking-tight"
                    aria-label="FormulAI home"
                >
                    Formul<span className="text-accent">AI</span>
                </Link>
                <Freshness />
            </div>
            <nav
                aria-label="Primary"
                className="flex gap-1 overflow-x-auto no-scrollbar px-4 lg:px-8 pt-2"
            >
                {links.map((l) => {
                    const active =
                        l.href === "/" ? pathname === "/" : pathname.startsWith(l.href);
                    return (
                        <Link
                            key={l.href}
                            href={l.href}
                            aria-current={active ? "page" : undefined}
                            className={`shrink-0 px-3 py-2.5 text-[14px] font-medium border-b-2 transition-colors
                                ${active
                                    ? "text-fg border-accent"
                                    : "text-fg-muted border-transparent hover:text-fg"}`}
                        >
                            {l.name}
                        </Link>
                    );
                })}
            </nav>
            <div className="kerb-thin" aria-hidden />
        </header>
    );
}
