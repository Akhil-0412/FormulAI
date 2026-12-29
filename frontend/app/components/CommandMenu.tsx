"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { RefObject, useEffect, useState } from "react";
import { X } from "lucide-react";
import { NAV } from "./nav";

/** Page search on Ctrl/Cmd+K, and the full menu on a phone. Native <dialog>: focus trap and Escape are built in. */
export default function CommandMenu({ dialogRef }: { dialogRef: RefObject<HTMLDialogElement | null> }) {
    const [query, setQuery] = useState("");
    const router = useRouter();

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key.toLowerCase() !== "k" || !(e.ctrlKey || e.metaKey)) return;
            e.preventDefault();
            const d = dialogRef.current;
            if (d?.open) d.close();
            else d?.showModal();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [dialogRef]);

    const q = query.trim().toLowerCase();
    const groups = NAV.map((g) => ({
        ...g,
        pages: g.pages.filter((p) => `${g.name} ${p.name} ${p.hint}`.toLowerCase().includes(q)),
    })).filter((g) => g.pages.length);
    const close = () => dialogRef.current?.close();

    return (
        <dialog
            ref={dialogRef}
            aria-label="Go to a page"
            className="command"
            onClose={() => setQuery("")}
            onClick={(e) => e.target === e.currentTarget && close()}
        >
            {/* First in the DOM on phones, so opening the menu focuses it and leaves the keyboard down. */}
            <button
                type="button"
                onClick={close}
                aria-label="Close menu"
                className="md:hidden absolute top-1.5 right-1.5 z-10 grid place-items-center w-11 h-11 text-fg-muted"
            >
                <X className="w-5 h-5" aria-hidden />
            </button>
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    const first = groups[0]?.pages[0];
                    if (first) { router.push(first.href); close(); }
                }}
            >
                <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Go to…"
                    aria-label="Search pages"
                    className="w-full h-14 pl-5 pr-14 md:pr-5 bg-transparent text-[17px] placeholder:text-fg-subtle border-b border-line-strong outline-offset-[-2px]"
                />
            </form>
            <div className="p-3">
                {groups.map((g) => (
                    <div key={g.name} className="mb-2">
                        <p className="label-xs px-2 py-1.5">{g.name}</p>
                        {g.pages.map((p) => (
                            <Link
                                key={p.href}
                                href={p.href}
                                onClick={close}
                                className="flex items-baseline justify-between gap-4 px-2 py-2.5 rounded-[var(--radius-chip)] hover:bg-ink-4"
                            >
                                <span className="text-[15px] font-semibold">{p.name}</span>
                                <span className="text-[13px] text-fg-muted text-right">{p.hint}</span>
                            </Link>
                        ))}
                    </div>
                ))}
                {!groups.length && <p className="px-2 py-6 text-[14px] text-fg-muted">No page matches “{query}”.</p>}
            </div>
        </dialog>
    );
}
