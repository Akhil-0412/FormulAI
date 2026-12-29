/** Static outline of a circuit, for rows and cards. Decorative: name the circuit in text. */
export default function TrackOutline({ shape, className = "" }: { shape?: number[]; className?: string }) {
    if (!shape) return null;
    let d = "";
    for (let i = 0; i < shape.length; i += 2) d += `${i ? "L" : "M"}${shape[i]} ${shape[i + 1]}`;
    return (
        <svg viewBox="-40 -40 1080 1080" className={className} aria-hidden>
            <path d={`${d}Z`} fill="none" stroke="currentColor" strokeWidth="26" strokeLinejoin="round" />
        </svg>
    );
}
