"use client";
// src/components/ConversationLog.tsx

import { useEffect, useRef } from "react";
import type { Language } from "@/types";
import { format } from "date-fns";

interface Message {
  id: string;
  role: "user" | "assistant";
  text: string;
  language: Language;
  timestamp: Date;
  intent?: string;
  latency?: {
    stt_ms: number;
    agent_ms: number;
    tts_ms: number;
    total_ms: number;
  };
}

const LANG_FLAG: Record<Language, string> = { en: "🇬🇧", hi: "🇮🇳", ta: "🇮🇳" };
const LANG_LABEL: Record<Language, string> = { en: "EN", hi: "HI", ta: "TA" };

const INTENT_COLORS: Record<string, string> = {
  book_appointment: "var(--green)",
  cancel_appointment: "var(--red)",
  reschedule_appointment: "var(--yellow)",
  check_availability: "var(--accent)",
  general_query: "var(--text3)",
  unknown: "var(--text3)",
};

export default function ConversationLog({ messages }: { messages: Message[] }) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  if (messages.length === 0) {
    return (
      <div style={styles.empty}>
        <div style={styles.emptyIcon}>🏥</div>
        <p style={styles.emptyTitle}>Welcome to 2Care.ai</p>
        <p style={styles.emptySubtitle}>
          Speak or type to book, reschedule, or cancel appointments.
          <br />Supports English, Hindi &amp; Tamil.
        </p>
        <div style={styles.exampleChips}>
          {EXAMPLES.map((ex) => (
            <span key={ex} style={styles.chip}>{ex}</span>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div style={styles.log}>
      {messages.map((msg, i) => (
        <div
          key={msg.id}
          style={{
            ...styles.msgRow,
            justifyContent: msg.role === "user" ? "flex-end" : "flex-start",
            animation: "fade-up 0.3s ease forwards",
            animationDelay: `${i * 0.03}s`,
            opacity: 0,
          }}
        >
          {msg.role === "assistant" && (
            <div style={styles.avatar}>AI</div>
          )}

          <div style={{
            ...styles.bubble,
            ...(msg.role === "user" ? styles.userBubble : styles.aiBubble),
          }}>
            {/* Language tag */}
            <div style={styles.bubbleMeta}>
              <span style={styles.langTag}>
                {LANG_FLAG[msg.language]} {LANG_LABEL[msg.language]}
              </span>
              {msg.intent && msg.role === "assistant" && (
                <span style={{ ...styles.intentTag, color: INTENT_COLORS[msg.intent] ?? "var(--text3)" }}>
                  {msg.intent.replace(/_/g, " ")}
                </span>
              )}
              <span style={styles.timeTag}>
                {format(msg.timestamp, "HH:mm")}
              </span>
            </div>

            <p style={styles.bubbleText}>{msg.text}</p>

            {/* Latency row (assistant only) */}
            {msg.latency && msg.role === "assistant" && (
              <div style={styles.latencyRow}>
                <LatencyChip label="STT" ms={msg.latency.stt_ms} />
                <span style={styles.latencySep}>+</span>
                <LatencyChip label="LLM" ms={msg.latency.agent_ms} />
                <span style={styles.latencySep}>+</span>
                <LatencyChip label="TTS" ms={msg.latency.tts_ms} />
                <span style={styles.latencySep}>=</span>
                <LatencyChip
                  label="Total"
                  ms={msg.latency.total_ms}
                  highlight
                  good={msg.latency.total_ms < 450}
                />
              </div>
            )}
          </div>

          {msg.role === "user" && (
            <div style={{ ...styles.avatar, background: "var(--accent2)" + "33", color: "var(--accent2)" }}>
              U
            </div>
          )}
        </div>
      ))}
      <div ref={bottomRef} />
    </div>
  );
}

function LatencyChip({ label, ms, highlight, good }: {
  label: string; ms: number; highlight?: boolean; good?: boolean;
}) {
  const color = highlight
    ? good ? "var(--green)" : "var(--red)"
    : "var(--text3)";
  return (
    <span style={{ ...styles.latencyChip, color, borderColor: highlight ? color : "var(--border)" }}>
      {label} {ms}ms
    </span>
  );
}

const EXAMPLES = [
  '"Book appointment with cardiologist tomorrow"',
  '"मुझे कल डॉक्टर से मिलना है"',
  '"Cancel my appointment"',
];

const styles: Record<string, React.CSSProperties> = {
  log: {
    width: "100%",
    maxWidth: "680px",
    display: "flex",
    flexDirection: "column",
    gap: "14px",
    minHeight: "200px",
    maxHeight: "420px",
    overflowY: "auto",
    padding: "4px 2px",
  },
  empty: {
    width: "100%",
    maxWidth: "480px",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "10px",
    padding: "32px 20px",
    textAlign: "center",
  },
  emptyIcon: { fontSize: "40px", marginBottom: "4px" },
  emptyTitle: {
    fontFamily: "var(--font-display)",
    fontSize: "22px",
    color: "var(--text)",
  },
  emptySubtitle: {
    fontSize: "14px",
    color: "var(--text2)",
    lineHeight: 1.6,
  },
  exampleChips: {
    display: "flex",
    flexWrap: "wrap",
    gap: "8px",
    justifyContent: "center",
    marginTop: "8px",
  },
  chip: {
    background: "var(--surface)",
    border: "1px solid var(--border)",
    borderRadius: "20px",
    padding: "5px 12px",
    fontSize: "12px",
    color: "var(--text2)",
    fontStyle: "italic",
  },
  msgRow: {
    display: "flex",
    alignItems: "flex-end",
    gap: "8px",
    width: "100%",
  },
  avatar: {
    width: "30px",
    height: "30px",
    borderRadius: "50%",
    background: "var(--accent)" + "22",
    color: "var(--accent)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "11px",
    fontWeight: 600,
    flexShrink: 0,
  },
  bubble: {
    maxWidth: "78%",
    borderRadius: "var(--radius-lg)",
    padding: "12px 16px",
    display: "flex",
    flexDirection: "column",
    gap: "6px",
  },
  userBubble: {
    background: "var(--accent)" + "1a",
    border: "1px solid var(--accent)" + "44",
    borderBottomRightRadius: "4px",
  },
  aiBubble: {
    background: "var(--surface)",
    border: "1px solid var(--border)",
    borderBottomLeftRadius: "4px",
  },
  bubbleMeta: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    flexWrap: "wrap",
  },
  langTag: {
    fontSize: "11px",
    color: "var(--text3)",
  },
  intentTag: {
    fontSize: "10px",
    fontWeight: 600,
    textTransform: "uppercase",
    letterSpacing: "0.5px",
  },
  timeTag: {
    fontSize: "10px",
    color: "var(--text3)",
    marginLeft: "auto",
  },
  bubbleText: {
    fontSize: "14px",
    color: "var(--text)",
    lineHeight: 1.55,
    whiteSpace: "pre-wrap",
  },
  latencyRow: {
    display: "flex",
    alignItems: "center",
    gap: "4px",
    flexWrap: "wrap",
    marginTop: "4px",
  },
  latencySep: {
    fontSize: "10px",
    color: "var(--text3)",
  },
  latencyChip: {
    fontSize: "10px",
    border: "1px solid",
    borderRadius: "4px",
    padding: "1px 5px",
  },
};
