import type { ReactNode } from "react";

/** The top of every inner page: one display title, one plain sentence, optional controls. */
export default function PageHeader({ title, lead, children }: { title: string; lead?: ReactNode; children?: ReactNode }) {
    return (
        <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5 mb-8 lg:mb-10">
            <div className="min-w-0">
                <h1 className="h-display title-in">{title}</h1>
                {lead && <p className="mt-4 text-[16px] leading-relaxed text-fg-muted max-w-[60ch]">{lead}</p>}
            </div>
            {children}
        </header>
    );
}
