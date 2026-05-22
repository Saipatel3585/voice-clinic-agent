// src/app/demo/page.tsx
// Text-only demo page – test the full agent pipeline without mic
"use client";

import { useState } from "react";
import { v4 as uuidv4 } from "uuid";
import type { Language } from "@/types";

const SESSION_ID = uuidv4();

interface Turn {
  role: "user" | "assistant";
  text: string;
  intent?: string;
  latency?: number;
}

const QUICK_PHRASES = {
  en: [
    "Book appointment with cardiologist tomorrow at 10 AM",
    "Show me available doctors",
    "Cancel my appointment",
    "Reschedule to next Monday",
    "What appointments do I have?",
  ],
  hi: [
    "मुझे कल डॉक्टर से मिलना है",
    "कल 10 बजे अपॉइंटमेंट बुक करो",
    "मेरी अपॉइंटमेंट रद्द करो",
  ],
  ta: [
    "நாளை மருத்துவரை பார்க்க வேண்டும்",
    "என் அப்பாயிண்ட்மெண்ட் ரத்து செய்யுங்கள்",
  ],
};

export default function DemoPage() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [language, setLanguage] = useState<Language>("en");

  const send = async (text: string) => {
    if (!text.trim() || loading) return;
    setInput("");
    setLoading(true);

    const userTurn: Turn = { role: "user", text };
    setTurns((p) => [...p, userTurn]);

    const start = Date.now();
    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: SESSION_ID,
          patient_id: "demo_patient_001",
          patient_name: "Demo User",
          message: text,
          language,
        }),
      });
      const data = await res.json() as {
        response_text: string;
        intent: string;
        latency: { total_ms: number };
      };
      setTurns((p) => [
        ...p,
        {
          role: "assistant",
          text: data.response_text,
          intent: data.intent,
          latency: data.latency?.total_ms,
        },
      ]);
    } catch {
      setTurns((p) => [...p, { role: "assistant", text: "Error – please try again." }]);
    } finally {
      setLoading(false);
    }
  };

  const LANG_OPTIONS: Language[] = ["en", "hi", "ta"];

  return (
    <div style={s.page}>
      <div style={s.card}>
        <h1 style={s.title}>🏥 Agent Demo <span style={s.sub}>(text mode)</span></h1>

        {/* Language selector */}
        <div style={s.langRow}>
          {LANG_OPTIONS.map((l) => (
            <button
              key={l}
              onClick={() => setLanguage(l)}
              style={{ ...s.langBtn, ...(language === l ? s.langActive : {}) }}
            >
              {l.toUpperCase()}
            </button>
          ))}
        </div>

        {/* Quick phrases */}
        <div style={s.quickRow}>
          {(QUICK_PHRASES[language] ?? QUICK_PHRASES.en).map((p) => (
            <button key={p} onClick={() => send(p)} style={s.quickBtn}>{p}</button>
          ))}
        </div>

        {/* Conversation */}
        <div style={s.chat}>
          {turns.length === 0 && (
            <p style={s.hint}>Pick a quick phrase or type below to start.</p>
          )}
          {turns.map((t, i) => (
            <div key={i} style={{ ...s.turn, ...(t.role === "user" ? s.userTurn : s.aiTurn) }}>
              <div style={s.turnMeta}>
                <span style={{ fontWeight: 600, fontSize: "11px" }}>
                  {t.role === "user" ? "You" : "Agent"}
                </span>
                {t.intent && (
                  <span style={s.intentChip}>{t.intent.replace(/_/g, " ")}</span>
                )}
                {t.latency !== undefined && (
                  <span style={{ ...s.intentChip, color: t.latency < 450 ? "#22d3a0" : "#f75f5f" }}>
                    {t.latency}ms
                  </span>
                )}
              </div>
              <p style={s.turnText}>{t.text}</p>
            </div>
          ))}
          {loading && <p style={s.thinking}>Agent thinking…</p>}
        </div>

        {/* Input */}
        <div style={s.inputRow}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && send(input)}
            placeholder="Type a message…"
            style={s.input}
          />
          <button onClick={() => send(input)} disabled={loading || !input.trim()} style={s.sendBtn}>
            Send
          </button>
        </div>

        <a href="/" style={s.backLink}>← Back to Voice Agent</a>
      </div>
    </div>
  );
}

const s: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "center",
    padding: "40px 16px",
    background: "var(--bg)",
  },
  card: {
    width: "100%",
    maxWidth: "640px",
    background: "var(--surface)",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius-lg)",
    padding: "24px",
    display: "flex",
    flexDirection: "column",
    gap: "16px",
  },
  title: {
    fontFamily: "var(--font-display)",
    fontSize: "22px",
    color: "var(--text)",
  },
  sub: { fontSize: "14px", color: "var(--text3)", fontFamily: "var(--font-body)", fontStyle: "italic" },
  langRow: { display: "flex", gap: "8px" },
  langBtn: {
    padding: "5px 14px",
    border: "1px solid var(--border)",
    borderRadius: "8px",
    background: "none",
    color: "var(--text2)",
    cursor: "pointer",
    fontSize: "12px",
    fontWeight: 600,
    fontFamily: "var(--font-body)",
  },
  langActive: {
    background: "var(--accent)" + "22",
    color: "var(--accent)",
    borderColor: "var(--accent)" + "66",
  },
  quickRow: { display: "flex", flexWrap: "wrap", gap: "6px" },
  quickBtn: {
    background: "var(--surface2)",
    border: "1px solid var(--border)",
    borderRadius: "20px",
    padding: "5px 12px",
    color: "var(--text2)",
    cursor: "pointer",
    fontSize: "12px",
    fontFamily: "var(--font-body)",
    transition: "all 0.15s",
  },
  chat: {
    background: "var(--bg)",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius)",
    padding: "14px",
    minHeight: "200px",
    maxHeight: "360px",
    overflowY: "auto",
    display: "flex",
    flexDirection: "column",
    gap: "10px",
  },
  hint: { color: "var(--text3)", fontSize: "13px", textAlign: "center", marginTop: "60px" },
  turn: {
    padding: "10px 14px",
    borderRadius: "var(--radius)",
    display: "flex",
    flexDirection: "column",
    gap: "4px",
  },
  userTurn: {
    background: "var(--accent)" + "1a",
    border: "1px solid var(--accent)" + "33",
    alignSelf: "flex-end",
    maxWidth: "85%",
  },
  aiTurn: {
    background: "var(--surface)",
    border: "1px solid var(--border)",
    alignSelf: "flex-start",
    maxWidth: "85%",
  },
  turnMeta: { display: "flex", gap: "8px", alignItems: "center" },
  intentChip: {
    fontSize: "10px",
    color: "var(--accent)",
    background: "var(--accent)" + "15",
    border: "1px solid var(--accent)" + "33",
    borderRadius: "4px",
    padding: "1px 6px",
  },
  turnText: { fontSize: "13px", color: "var(--text)", lineHeight: 1.5 },
  thinking: { color: "var(--yellow)", fontSize: "13px", fontStyle: "italic" },
  inputRow: { display: "flex", gap: "8px" },
  input: {
    flex: 1,
    background: "var(--bg)",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius)",
    color: "var(--text)",
    padding: "10px 14px",
    fontSize: "14px",
    outline: "none",
    fontFamily: "var(--font-body)",
  },
  sendBtn: {
    background: "var(--accent)",
    border: "none",
    borderRadius: "var(--radius)",
    color: "#fff",
    padding: "10px 18px",
    cursor: "pointer",
    fontWeight: 500,
    fontFamily: "var(--font-body)",
    fontSize: "14px",
  },
  backLink: {
    color: "var(--text3)",
    fontSize: "12px",
    textDecoration: "none",
    textAlign: "center",
  },
};
