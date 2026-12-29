"use client";

import { useState, useRef, useEffect } from "react";
import { Send } from "lucide-react";
import PageHeader from "../components/PageHeader";
import { Placeholder } from "../components/ui/Primitives";
import {
    Chart as ChartJS,
    CategoryScale,
    LinearScale,
    PointElement,
    LineElement,
    BarElement,
    Title,
    Tooltip,
    Legend
} from 'chart.js';
import { Line, Bar } from 'react-chartjs-2';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, Title, Tooltip, Legend);

/* ═══════════════════════════════════════════════════════════════════════
   TYPES
   ═══════════════════════════════════════════════════════════════════════ */
interface Visualization {
    type: "chart" | "map";
    component: string;
    chart_data?: any;
    geo_json?: any;
    options?: any;
}
interface TableData {
    title: string;
    headers: string[];
    rows: string[][];
}
interface ChatResponse {
    text_response: string;
    metadata: { timestamp: string; session: string; entities: string[] };
    visualizations?: Visualization[];
    tables?: TableData[];
}
interface Message {
    id: string;
    role: "user" | "assistant";
    content: string;
    data?: ChatResponse;
}

/* ═══════════════════════════════════════════════════════════════════════
   ENTITY LINKING (Asset Resolver)
   ═══════════════════════════════════════════════════════════════════════ */
const resolveEntityImage = (entityId: string): string => {
    const map: Record<string, string> = {
        "DRV_HAM": "/assets/Teams/Ferrari/2025ferrarilewham01right.avif",
        "DRV_RUS": "/assets/Teams/Mercedes/2025mercedesgeorus01right.avif",
        "DRV_VER": "/assets/Teams/Red Bull Racing/2025redbullracingmaxver01right.avif",
        "DRV_NOR": "/assets/Teams/McLaren/2025mclarenlannor01right.avif",
        "DRV_LEC": "/assets/Teams/Ferrari/2025ferrarichalec01right.avif",
        "DRV_SAI": "/assets/Teams/Williams/2025williamscarsai01right.avif",
        "DRV_PIA": "/assets/Teams/McLaren/2025mclarenoscpia01right.avif",
        "DRV_ALO": "/assets/Teams/Aston Martin/2025astonmartinferalo01right.avif"
    };
    return map[entityId] || "";
};

/* ═══════════════════════════════════════════════════════════════════════
   SUGGESTED PROMPTS
   ═══════════════════════════════════════════════════════════════════════ */
const SUGGESTIONS = [
    "Compare Verstappen vs Norris",
    "How does the model work?",
    "Who won the 2022 season?",
    "Show me the 2026 driver lineup",
    "What are the 2026 regulations?",
    "Tell me about Leclerc",
    "Who will win the title in 2028?",
    "What if Hamilton moved to Mercedes next season?",
];

/* ═══════════════════════════════════════════════════════════════════════
   PAGE COMPONENT
   ═══════════════════════════════════════════════════════════════════════ */
export default function ParcFermePage() {
    const [messages, setMessages] = useState<Message[]>([{
        id: "sys_1",
        role: "assistant",
        content: "Ask about drivers, races, circuits or the rules, and you can follow up on an earlier answer. Pick a question below or type your own."
    }]);
    const [input, setInput] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const messagesEndRef = useRef<HTMLDivElement>(null);
    // One conversation per visit, so follow-ups work and visitors never share one.
    const threadId = useRef("");

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    };
    useEffect(() => { scrollToBottom(); }, [messages, isLoading]);

    const sendMessage = async (text: string) => {
        if (!text.trim() || isLoading) return;
        threadId.current ||= Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16)).join("");
        setInput("");
        setMessages(prev => [...prev, { id: Date.now().toString(), role: "user", content: text.trim() }]);
        setIsLoading(true);

        try {
            const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
            const res = await fetch(`${baseUrl}/api/v1/chat`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ message: text.trim(), thread_id: threadId.current })
            });

            if (!res.ok) {
                const text = await res.text();
                throw new Error(`HTTP error! status: ${res.status}, body: ${text.substring(0, 100)}`);
            }

            const data: ChatResponse = await res.json();
            setMessages(prev => [...prev, {
                id: (Date.now() + 1).toString(),
                role: "assistant",
                content: data.text_response,
                data: data
            }]);
        } catch (error: any) {
            console.error("Chat error:", error);
            setMessages(prev => [...prev, {
                id: (Date.now() + 1).toString(),
                role: "assistant",
                content: "The assistant could not be reached. Try again in a minute."
            }]);
        } finally {
            setIsLoading(false);
        }
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        sendMessage(input);
    };

    /* ── Render: Visualizations ────────────────────────────────────────── */
    const renderVisualizations = (visList: Visualization[]) => {
        return visList.map((vis, idx) => {
            if (vis.type === "chart" && vis.chart_data) {
                const chartOptions = {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { labels: { color: '#a5a49e', font: { size: 11 } } },
                        title: { display: true, text: vis.options?.title || "", color: '#f3f1ec', font: { size: 14 } }
                    },
                    scales: {
                        y: { grid: { color: 'rgba(255,255,255,0.08)' }, ticks: { color: '#a5a49e', font: { size: 11 } } },
                        x: { grid: { color: 'rgba(255,255,255,0.08)' }, ticks: { color: '#a5a49e', font: { size: 11 } } }
                    }
                };

                return (
                    <div key={idx} className="mt-5 w-full" style={{ height: 280 }}>
                        {vis.component === "LineChart" ? (
                            <Line data={vis.chart_data} options={chartOptions} />
                        ) : (
                            <Bar data={vis.chart_data} options={chartOptions} />
                        )}
                    </div>
                );
            }

            if (vis.type === "map" && vis.geo_json) {
                return (
                    <figure key={idx} className="mt-5 w-full border-y border-line py-4">
                        <figcaption className="text-[13px] text-fg-muted mb-4">Speed and aero mode</figcaption>
                        <div className="flex flex-wrap items-start justify-center gap-x-10 gap-y-5">
                            {vis.geo_json.features.map((feat: any, nodeIdx: number) => {
                                const driverImg = resolveEntityImage(feat.properties.id);
                                return (
                                    <div key={nodeIdx} className="flex flex-col items-center gap-2">
                                        <div className={`w-14 h-14 rounded-full overflow-hidden bg-ink-3 border-2 ${nodeIdx === 0 ? "border-accent" : "border-line-strong"}`}>
                                            {driverImg ? <img src={driverImg} alt={feat.properties.label} className="w-full h-full object-cover object-top" /> : null}
                                        </div>
                                        <span className="text-[14px] font-semibold text-fg">{feat.properties.label}</span>
                                        <span className="text-[13px] num text-fg-muted">{feat.properties.speed} kph</span>
                                        <span className={`text-[12px] font-semibold ${feat.properties.active_aero === "X-Mode" ? "text-accent-hot" : "text-fg-muted"}`}>
                                            {feat.properties.active_aero}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    </figure>
                );
            }
            return null;
        });
    };

    /* ── Render: Tables ────────────────────────────────────────────────── */
    const renderTables = (tables: TableData[]) => {
        return tables.map((tb, idx) => (
            <div key={idx} className="mt-5 w-full overflow-x-auto" tabIndex={0} role="region" aria-label={tb.title}>
                <p className="h-card mb-2">{tb.title}</p>
                <table className="timing w-full text-[14px] text-left">
                    <thead>
                        <tr>
                            {tb.headers.map((h, i) => <th key={i} scope="col">{h}</th>)}
                        </tr>
                    </thead>
                    <tbody>
                        {tb.rows.map((row, i) => (
                            <tr key={i}>
                                {row.map((cell, j) => (
                                    <td key={j} className={j === 0 ? "font-semibold text-fg" : "text-fg-muted"}>
                                        {cell}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        ));
    };

    /* ── Render: Entity Badges ─────────────────────────────────────────── */
    const renderEntities = (entities: string[]) => {
        if (!entities || entities.length === 0) return null;
        return (
            <div className="flex flex-wrap items-center gap-2 mt-4 pt-3 border-t border-line">
                <span className="text-[12px] text-fg-muted mr-1">Mentioned:</span>
                {entities.map(id => {
                    const img = resolveEntityImage(id);
                    return (
                        <div key={id} className="flex items-center gap-1.5 bg-ink-3 rounded-[var(--radius-chip)] py-1 px-2">
                            {img && <img src={img} alt={id} className="w-5 h-5 rounded-full object-cover object-top" />}
                            <span className="text-[12px] font-mono text-fg-muted">{id.replace(/(DRV_|TRK_)/g, '')}</span>
                        </div>
                    );
                })}
            </div>
        );
    };

    /* ═══════════════════════════════════════════════════════════════════════
       RENDER
       ═══════════════════════════════════════════════════════════════════════ */
    return (
        <div className="flex flex-col max-w-[760px] mx-auto w-full min-h-[calc(100dvh-10rem)]">
            <PageHeader title="ParcFermé AI" lead="Ask about drivers, races and rules." />

            {/* Messages */}
            <div role="log" aria-live="polite" aria-label="Conversation" className="flex flex-col gap-8">
                {messages.map((msg) => (
                    <div key={msg.id} className={`flex flex-col min-w-0 ${msg.role === "user" ? "items-end" : "items-start"}`}>
                        <p className={msg.role === "user" ? "sr-only" : "text-[13px] font-semibold text-fg-muted mb-2"}>
                            {msg.role === "user" ? "You" : "ParcFermé AI"}
                            {msg.data?.metadata && <span className="font-normal font-mono text-[12px] ml-2">{msg.data.metadata.session}</span>}
                        </p>
                        <div className={`text-[15px] leading-relaxed break-words min-w-0 ${msg.role === "user"
                            ? "max-w-[85%] bg-ink-3 rounded-[var(--radius-card)] px-4 py-3"
                            : "w-full"
                            }`}>
                            {/* Text */}
                            <div className="whitespace-pre-wrap">
                                {msg.content.split(/\*\*(.+?)\*\*/g).map((part, i) =>
                                    i % 2 ? <strong key={i} className="text-white">{part}</strong> : part)}
                            </div>

                            {/* Dynamic JSON Renderers */}
                            {msg.data?.visualizations && msg.data.visualizations.length > 0 && renderVisualizations(msg.data.visualizations)}
                            {msg.data?.tables && msg.data.tables.length > 0 && renderTables(msg.data.tables)}
                            {msg.data?.metadata?.entities && msg.data.metadata.entities.length > 0 && renderEntities(msg.data.metadata.entities)}
                        </div>
                    </div>
                ))}

                {/* Loading */}
                {isLoading && (
                    <div>
                        <p className="text-[14px] text-fg-muted mb-3">ParcFermé AI is working on an answer…</p>
                        <Placeholder lines={3} />
                    </div>
                )}
            </div>

            {/* Suggestions */}
            {messages.length <= 1 && (
                <div role="group" aria-label="Suggested questions" className="grid grid-cols-2 gap-2 mt-6">
                    {SUGGESTIONS.map((s) => (
                        <button key={s} type="button" onClick={() => sendMessage(s)}
                            className="chip min-h-11 px-3 py-2 text-left text-[14px] leading-snug">
                            {s}
                        </button>
                    ))}
                </div>
            )}
            <div ref={messagesEndRef} className="scroll-mb-40" />

            {/* Composer: stays at the bottom of the scrolling page area */}
            <form onSubmit={handleSubmit} className="sticky -bottom-4 lg:-bottom-8 z-30 mt-auto bg-ink-1 pt-4 pb-4">
                <div className="flex gap-2 border-t border-line-strong pt-4">
                    <label htmlFor="parcferme-input" className="sr-only">Your question</label>
                    <input
                        id="parcferme-input"
                        type="text"
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        placeholder="Ask a question"
                        autoComplete="off"
                        className="flex-1 min-w-0 min-h-12 bg-ink-2 border border-line-strong rounded-[var(--radius-chip)] px-3 text-[16px] text-fg placeholder:text-fg-subtle"
                    />
                    <button
                        type="submit"
                        aria-label="Send question"
                        disabled={isLoading || !input.trim()}
                        className="min-h-12 min-w-12 px-4 flex items-center justify-center gap-2 bg-accent hover:bg-accent-hot text-white text-[15px] font-semibold rounded-[var(--radius-chip)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                    >
                        <Send className="w-4 h-4" aria-hidden />
                        <span className="hidden sm:inline">Send</span>
                    </button>
                </div>
            </form>
        </div>
    );
}
