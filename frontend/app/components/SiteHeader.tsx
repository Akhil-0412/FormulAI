"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef } from "react";
import { Bot, CalendarDays, Flag, Gauge, Search } from "lucide-react";
import CommandMenu from "./CommandMenu";
import Freshness from "./Freshness";
import { NAV, isActive } from "./nav";

const ICONS = [Flag, Gauge, CalendarDays, Bot];

/**
 * Masthead: wordmark, the four sections, search. The pages of the current
 * section sit in a second row. On a phone the sections move to a bottom bar
 * in thumb reach. The kerb stripe is the only decoration.
 */
export default function SiteHeader() {
    const pathname = usePathname();
    const menu = useRef<HTMLDialogElement>(null);
    const current = NAV.find((g) => g.pages.some((p) => isActive(p.href, pathname))) ?? NAV[0];
    const openMenu = () => menu.current?.showModal();

    return (
        <>
            <header className="shrink-0 bg-ink-0">
                <div className="flex items-center gap-6 px-4 lg:px-8 h-14 min-w-0">
                    <Link
                        href="/"
                        className="shrink-0 font-display text-[32px] font-black leading-none uppercase tracking-tight py-1.5"
                        aria-label="FormulAI home"
                    >
                        Formul<span className="text-accent">AI</span>
                    </Link>
                    <nav aria-label="Sections" className="hidden md:flex self-stretch">
                        {NAV.map((g) => (
                            <Link
                                key={g.name}
                                href={g.pages[0].href}
                                aria-current={g === current ? "true" : undefined}
                                className={`grid place-items-center px-3.5 text-[15px] font-semibold transition-colors
                                    ${g === current ? "text-fg" : "text-fg-muted hover:text-fg"}`}
                            >
                                {g.name}
                            </Link>
                        ))}
                    </nav>
                    <div className="ml-auto flex items-center gap-4 min-w-0">
                        <Freshness />
                        <button
                            type="button"
                            onClick={openMenu}
                            aria-haspopup="dialog"
                            aria-label="Search pages"
                            className="chip hidden md:inline-flex shrink-0 items-center gap-2 h-9 px-3 text-[13px]"
                        >
                            <Search className="w-4 h-4" aria-hidden />
                            <kbd className="font-mono text-[12px]">Ctrl K</kbd>
                        </button>
                    </div>
                </div>
                {current.pages.length > 1 && (
                    <nav aria-label={current.name} className="flex gap-1 overflow-x-auto no-scrollbar px-2 lg:px-6">
                        {current.pages.map((p) => {
                            const active = isActive(p.href, pathname);
                            return (
                                <Link
                                    key={p.href}
                                    href={p.href}
                                    aria-current={active ? "page" : undefined}
                                    className={`shrink-0 grid place-items-center h-11 px-2.5 text-[14px] font-medium border-b-2 transition-colors
                                        ${active ? "text-fg border-accent" : "text-fg-muted border-transparent hover:text-fg"}`}
                                >
                                    {p.name}
                                </Link>
                            );
                        })}
                    </nav>
                )}
                <div className="kerb-thin" aria-hidden />
            </header>

            <nav
                aria-label="Sections"
                className="md:hidden order-last shrink-0 grid grid-cols-5 bg-ink-0 border-t border-line-strong pb-[env(safe-area-inset-bottom)]"
            >
                {NAV.map((g, i) => {
                    const Icon = ICONS[i];
                    return (
                        <Link
                            key={g.name}
                            href={g.pages[0].href}
                            aria-current={g === current ? "true" : undefined}
                            className={`grid justify-items-center gap-1 pt-2.5 pb-2 text-[11px] font-medium
                                ${g === current ? "text-fg" : "text-fg-muted"}`}
                        >
                            <Icon className={`w-5 h-5 ${g === current ? "text-accent-hot" : ""}`} aria-hidden />
                            {g.name}
                        </Link>
                    );
                })}
                <button
                    type="button"
                    onClick={openMenu}
                    aria-haspopup="dialog"
                    className="grid justify-items-center gap-1 pt-2.5 pb-2 text-[11px] font-medium text-fg-muted"
                >
                    <Search className="w-5 h-5" aria-hidden />
                    All pages
                </button>
            </nav>
            <CommandMenu dialogRef={menu} />
        </>
    );
}
