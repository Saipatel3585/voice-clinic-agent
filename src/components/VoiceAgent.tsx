"use client";
// src/components/VoiceAgent.tsx
// ─────────────────────────────────────────────────────────────────
// FREE voice pipeline — target <450ms speech-end → first audio byte:
//
//   STT  → Web Speech API          (browser-native, free)
//   LLM  → Groq LLaMA fast-path   (free tier via /api/agent)
//   TTS  → Groq Orpheus WAV       (MediaSource streaming — plays on first chunk)
//
// Latency strategy:
//   1. Agent POST fires immediately on STT result.
//   2. TTS POST fires the instant agent resolves — no blocking awaits.
//   3. WAV bytes are piped chunk-by-chunk into a MediaSource SourceBuffer.
//      Audio starts playing when the browser has decoded the first ~4KB chunk,
//      NOT when the full file has downloaded.
//   4. We resolve (and log) TTS latency at the moment audio.play() is called,
//      i.e. time-to-first-audio, not time-to-full-download.
// ─────────────────────────────────────────────────────────────────

import type { Language } from "@/types";
import { useCallback, useEffect, useRef, useState } from "react";
import { v4 as uuidv4 } from "uuid";
import ConversationLog from "./ConversationLog";
import DoctorPanel from "./DoctorPanel";
import LanguageSelector from "./LanguageSelector";
import LatencyBadge from "./LatencyBadge";

type RecordingState = "idle" | "recording" | "processing" | "speaking";

export interface Message {
  id: string;
  role: "user" | "assistant";
  text: string;
  language: Language;
  timestamp: Date;
  intent?: string;
  latency?: { stt_ms: number; agent_ms: number; tts_ms: number; total_ms: number };
}

const LANG_LOCALE: Record<Language, string> = {
  en: "en-IN",
  hi: "hi-IN",
  ta: "ta-IN",
};

const SESSION_ID = uuidv4();
const PATIENT_ID = "patient_demo_001";
const PATIENT_NAME = "Arjun Mehta";

declare global {
  interface SpeechRecognition extends EventTarget {
    lang: string; interimResults: boolean; maxAlternatives: number; continuous: boolean;
    start(): void; stop(): void;
    onresult: ((event: SpeechRecognitionEvent) => void) | null;
    onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
    onend: (() => void) | null;
  }
  interface SpeechRecognitionStatic { new(): SpeechRecognition; }
  interface Window {
    SpeechRecognition?: SpeechRecognitionStatic;
    webkitSpeechRecognition?: SpeechRecognitionStatic;
  }
}

export default function VoiceAgent() {
  const [state, setState] = useState<RecordingState>("idle");
  const [messages, setMessages] = useState<Message[]>([]);
  const [language, setLanguage] = useState<Language>("en");
  const [lastLatency, setLastLatency] = useState<Message["latency"] | null>(null);
  const [textInput, setTextInput] = useState("");
  const [showDoctors, setShowDoctors] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sttSupported, setSttSupported] = useState(true);

  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mediaSourceRef = useRef<MediaSource | null>(null);

  useEffect(() => {
    const SR = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!SR) setSttSupported(false);
  }, []);

  // ── STT ───────────────────────────────────────────────────────
  const startRecording = useCallback(() => {
    setError(null);
    const SR = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!SR) {
      setError("Your browser does not support voice input. Please use Chrome or Edge, or type below.");
      return;
    }
    const recognition = new SR();
    recognition.lang = LANG_LOCALE[language];
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.continuous = false;
    recognitionRef.current = recognition;

    const sttStart = Date.now();
    setState("recording");

    recognition.onresult = async (event: SpeechRecognitionEvent) => {
      const transcript = event.results[0][0].transcript;
      const sttMs = Date.now() - sttStart;
      console.log(`[LATENCY] stt=${sttMs}ms`);
      setState("processing");
      await runAgentPipeline(transcript, language, sttMs);
    };
    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      setState("idle");
      if (event.error === "not-allowed") setError("Microphone access denied.");
      else if (event.error === "no-speech") setError("No speech detected. Please try again.");
      else setError(`Speech recognition error: ${event.error}. Try typing instead.`);
    };
    recognition.onend = () => { if (state === "recording") setState("idle"); };
    recognition.start();
  }, [language, state]);

  const stopRecording = useCallback(() => {
    recognitionRef.current?.stop();
    setState("idle");
  }, []);

  // ── Browser TTS fallback (Hindi / Tamil) ─────────────────────
  const speakBrowser = useCallback((text: string, lang: Language): Promise<number> => {
    return new Promise((resolve) => {
      window.speechSynthesis.cancel();
      const ttsStart = Date.now();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = LANG_LOCALE[lang];
      const voices = window.speechSynthesis.getVoices();
      const match = voices.find((v) => v.lang.startsWith(LANG_LOCALE[lang].split("-")[0]));
      if (match) utterance.voice = match;
      setState("speaking");
      utterance.onend = () => { setState("idle"); resolve(Date.now() - ttsStart); };
      utterance.onerror = () => { setState("idle"); resolve(Date.now() - ttsStart); };
      window.speechSynthesis.speak(utterance);
    });
  }, []);

  // ── Stop any playing audio ────────────────────────────────────
  const stopAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = "";
      audioRef.current = null;
    }
    if (mediaSourceRef.current && mediaSourceRef.current.readyState === "open") {
      try { mediaSourceRef.current.endOfStream(); } catch {}
    }
    mediaSourceRef.current = null;
  }, []);

  // ── Groq TTS: MediaSource streaming — plays on first chunk ───
  // WAV PCM is a raw headerless format after the 44-byte header.
  // We feed chunks straight into a SourceBuffer so the browser
  // decodes and plays them as they arrive — no full-file wait.
  //
  // Fallback: if MediaSource isn't supported or errors, use blob URL.
  const playStreamingWav = useCallback(
    (ttsResponsePromise: Promise<Response>, ttsStart: number): Promise<number> => {
      return new Promise(async (resolve) => {
        let resolved = false;
        const done = (ms: number) => { if (!resolved) { resolved = true; resolve(ms); } };

        try {
          const ttsRes = await ttsResponsePromise;
          const contentType = ttsRes.headers.get("content-type") ?? "";

          // Server fallback signal
          if (!contentType.includes("audio/")) {
            done(0); return;
          }

          if (!ttsRes.body) { done(0); return; }

          stopAudio();

          // ── Try MediaSource streaming first ──────────────────
          // audio/wav is supported in Chrome/Edge; Firefox needs audio/webm
          const MS = window.MediaSource;
          const mimeType = "audio/mpeg"; // we'll re-encode... actually WAV:
          const wavMime = "audio/wav";
          const canStream = MS && MediaSource.isTypeSupported(wavMime);

          if (canStream) {
            const ms = new MediaSource();
            mediaSourceRef.current = ms;
            const audio = new Audio();
            audioRef.current = audio;
            audio.src = URL.createObjectURL(ms);

            ms.addEventListener("sourceopen", async () => {
              let sb: SourceBufferList extends never ? never : SourceBuffer;
              try {
                sb = ms.addSourceBuffer(wavMime);
              } catch {
                // MediaSource doesn't support WAV on this browser — fall through to blob
                ms.endOfStream();
                done(0); return;
              }

              sb.mode = "sequence";

              // Resolve (start playing) on first appended chunk
              let firstChunk = true;
              sb.addEventListener("updateend", () => {
                if (firstChunk && audio.readyState >= 2 /* HAVE_CURRENT_DATA */) {
                  firstChunk = false;
                  const ttfaMs = Date.now() - ttsStart;
                  console.log(`[LATENCY] tts_first_chunk=${ttfaMs}ms`);
                  audio.play().catch(() => {});
                  setState("speaking");
                  done(ttfaMs);
                }
              });

              audio.onended = () => { setState("idle"); URL.revokeObjectURL(audio.src); };
              audio.onerror = () => { setState("idle"); };

              // Pump stream into SourceBuffer chunk by chunk
              const reader = ttsRes.body!.getReader();
              const pump = async () => {
                while (true) {
                  const { done: streamDone, value } = await reader.read();
                  if (streamDone) {
                    // Wait for last append to finish before endOfStream
                    const waitEnd = () => {
                      if (!sb.updating) {
                        if (ms.readyState === "open") ms.endOfStream();
                      } else {
                        sb.addEventListener("updateend", waitEnd, { once: true });
                      }
                    };
                    waitEnd();
                    break;
                  }
                  // Wait for previous append before starting next
                  if (sb.updating) {
                    await new Promise<void>((r) => sb.addEventListener("updateend", () => r(), { once: true }));
                  }
                  try { sb.appendBuffer(value); } catch { break; }
                }
              };

              pump().catch(() => {
                if (ms.readyState === "open") try { ms.endOfStream("decode"); } catch {}
              });
            }, { once: true });

            // If MediaSource doesn't open within 2s, fall back to blob
            const msTimeout = setTimeout(() => { if (!resolved) done(0); }, 2000);
            ms.addEventListener("sourceopen", () => clearTimeout(msTimeout), { once: true });

          } else {
            // ── Blob fallback (Firefox / Safari) ────────────────
            // Still faster than before: we call done() on canplay, not onended
            const blob = await ttsRes.blob();
            const url = URL.createObjectURL(blob);
            const audio = new Audio();
            audioRef.current = audio;

            audio.oncanplay = () => {
              const ttfaMs = Date.now() - ttsStart;
              console.log(`[LATENCY] tts_canplay=${ttfaMs}ms`);
              audio.play().catch(() => {});
              setState("speaking");
              done(ttfaMs);
            };
            audio.onended = () => { URL.revokeObjectURL(url); setState("idle"); done(Date.now() - ttsStart); };
            audio.onerror = () => { URL.revokeObjectURL(url); setState("idle"); done(0); };
            audio.src = url;
            audio.load();
          }

        } catch (e) {
          console.error("[TTS] stream error:", e);
          done(0);
          setState("idle");
        }
      });
    },
    [stopAudio]
  );

  // ── Main pipeline ─────────────────────────────────────────────
  const runAgentPipeline = async (text: string, lang: Language, sttMs = 0) => {
    setState("processing");
    setMessages((prev) => [...prev, {
      id: uuidv4(), role: "user", text, language: lang, timestamp: new Date(),
    }]);

    const pipelineStart = Date.now();

    try {
      // Step 1: Agent
      const agentRes = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: SESSION_ID, patient_id: PATIENT_ID,
          patient_name: PATIENT_NAME, message: text, language: lang, stt_ms: sttMs,
        }),
      });

      const agentData = await agentRes.json() as {
        response_text: string; intent: string; language: Language;
        latency: { stt_ms: number; agent_ms: number; tts_ms: number; total_ms: number };
      };

      const agentMs = Date.now() - pipelineStart;
      console.log(`[LATENCY] agent_client=${agentMs}ms`);

      const responseLang: Language = agentData.language ?? lang;
      const responseText = agentData.response_text;

      // Step 2: Fire TTS fetch immediately — don't await yet
      const ttsStart = Date.now();
      const ttsFetchPromise = responseLang === "en"
        ? fetch("/api/tts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: responseText, language: responseLang }),
          })
        : Promise.resolve(new Response("{}", { headers: { "content-type": "application/json" } }));

      // Step 3: Stream audio — resolves on first playable chunk
      let ttsMs = 0;
      if (responseLang === "en") {
        ttsMs = await playStreamingWav(ttsFetchPromise, ttsStart);
        if (ttsMs === 0) {
          // Server fallback or streaming failed — use browser TTS
          ttsMs = await speakBrowser(responseText, responseLang);
        }
      } else {
        ttsMs = await speakBrowser(responseText, responseLang);
      }

      const totalMs = sttMs + agentMs + ttsMs;
      const latency = { stt_ms: sttMs, agent_ms: agentMs, tts_ms: ttsMs, total_ms: totalMs };

      console.log(
        `[LATENCY] SUMMARY stt=${sttMs}ms agent=${agentMs}ms tts_first_audio=${ttsMs}ms ` +
        `total=${totalMs}ms target=450ms within=${totalMs <= 450}`
      );

      setLastLatency(latency);
      setMessages((prev) => [...prev, {
        id: uuidv4(), role: "assistant", text: responseText,
        language: responseLang, timestamp: new Date(),
        intent: agentData.intent, latency,
      }]);
    } catch (err) {
      console.error(err);
      setState("idle");
      setError("Agent error. Please try again.");
    }
  };

  // ── Text input ────────────────────────────────────────────────
  const handleTextSubmit = async () => {
    if (!textInput.trim() || state === "processing") return;
    const text = textInput.trim();
    setTextInput("");
    await runAgentPipeline(text, language, 0);
  };

  // ── Space bar shortcut ────────────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space" && e.target === document.body) {
        e.preventDefault();
        if (state === "idle") startRecording();
        else if (state === "recording") stopRecording();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state, startRecording, stopRecording]);

  const stateConfig = {
    idle:       { label: "Tap to speak",  color: "var(--accent)",  pulse: false },
    recording:  { label: "Listening…",    color: "var(--red)",     pulse: true  },
    processing: { label: "Thinking…",     color: "var(--yellow)",  pulse: false },
    speaking:   { label: "Speaking…",     color: "var(--green)",   pulse: false },
  }[state];

  return (
    <div style={styles.root}>
      <div style={styles.bgMesh} />
      <header style={styles.header}>
        <div style={styles.logo}>
          <span style={{ color: "var(--accent)", fontFamily: "var(--font-display)" }}>2Care</span>
          <span style={{ color: "var(--text2)" }}>.ai</span>
        </div>
        <div style={styles.headerRight}>
          <span style={styles.freeBadge}>100% Free Stack</span>
          <LanguageSelector value={language} onChange={setLanguage} />
          <button
            onClick={() => setShowDoctors((p) => !p)}
            style={{ ...styles.ghostBtn, color: showDoctors ? "var(--accent)" : "var(--text2)" }}
          >Doctors</button>
        </div>
      </header>

      <main style={styles.main}>
        {showDoctors && <DoctorPanel />}
        <ConversationLog messages={messages} />

        <div style={styles.micArea}>
          {stateConfig.pulse && (
            <>
              <div style={{ ...styles.pulseRing, animationDelay: "0s" }} />
              <div style={{ ...styles.pulseRing, animationDelay: "0.3s" }} />
            </>
          )}
          <button
            onClick={state === "recording" ? stopRecording : state === "idle" && sttSupported ? startRecording : undefined}
            disabled={state === "processing" || state === "speaking" || !sttSupported}
            style={{
              ...styles.micBtn,
              background: `radial-gradient(circle, ${stateConfig.color}33, ${stateConfig.color}11)`,
              borderColor: stateConfig.color,
              boxShadow: `0 0 30px ${stateConfig.color}44`,
              cursor: (state === "processing" || state === "speaking" || !sttSupported) ? "default" : "pointer",
            }}
            aria-label={stateConfig.label}
          >
            {state === "processing" ? <span style={styles.spinner} />
              : state === "speaking" ? <WaveformIcon color={stateConfig.color} />
              : state === "recording" ? <StopIcon color={stateConfig.color} />
              : <MicIcon color={sttSupported ? stateConfig.color : "var(--text3)"} />}
          </button>
          <p style={{ ...styles.stateLabel, color: stateConfig.color }}>
            {sttSupported ? stateConfig.label : "Voice unavailable"}
          </p>
          {sttSupported
            ? <p style={styles.hint}>Uses browser Web Speech API · free · Space to toggle</p>
            : <p style={{ ...styles.hint, color: "var(--yellow)" }}>Use Chrome or Edge for voice · type below works fine</p>}
        </div>

        {lastLatency && <LatencyBadge latency={lastLatency} />}

        {error && (
          <div style={styles.errorBox}>
            {error}
            <button onClick={() => setError(null)} style={styles.errorClose}>✕</button>
          </div>
        )}

        <div style={styles.textInputRow}>
          <input
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleTextSubmit()}
            placeholder='Try: "Book appointment with cardiologist tomorrow"'
            style={styles.textInput}
            disabled={state === "processing"}
          />
          <button
            onClick={handleTextSubmit}
            disabled={!textInput.trim() || state === "processing"}
            style={styles.sendBtn}
          >Send</button>
        </div>

        <div style={styles.freeStrip}>
          <span style={styles.freeItem}>STT: Web Speech API (free)</span>
          <span style={styles.freeDot}>·</span>
          <span style={styles.freeItem}>LLM: Groq LLaMA-3 (free)</span>
          <span style={styles.freeDot}>·</span>
          <span style={styles.freeItem}>TTS: Groq Orpheus WAV (free)</span>
        </div>
      </main>
    </div>
  );
}

function MicIcon({ color }: { color: string }) {
  return (
    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
      <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
      <line x1="12" y1="19" x2="12" y2="23"/>
      <line x1="8" y1="23" x2="16" y2="23"/>
    </svg>
  );
}
function StopIcon({ color }: { color: string }) {
  return (
    <svg width="32" height="32" viewBox="0 0 24 24" fill={color}>
      <rect x="6" y="6" width="12" height="12" rx="2"/>
    </svg>
  );
}
function WaveformIcon({ color }: { color: string }) {
  return (
    <svg width="40" height="32" viewBox="0 0 40 32" fill="none">
      {[0,1,2,3,4].map((i) => (
        <rect key={i} x={i*9+2} y="4" width="5" height="24" rx="2.5" fill={color}
          style={{ animation:"waveform 0.8s ease-in-out infinite", animationDelay:`${i*0.1}s`, transformOrigin:"center" }}
        />
      ))}
    </svg>
  );
}

const styles: Record<string, React.CSSProperties> = {
  root: { minHeight: "100vh", display: "flex", flexDirection: "column", position: "relative", overflow: "hidden" },
  bgMesh: {
    position: "fixed", inset: 0, pointerEvents: "none",
    background: "radial-gradient(ellipse 80% 60% at 20% 0%, rgba(79,142,247,0.08) 0%, transparent 60%)," +
                "radial-gradient(ellipse 60% 50% at 80% 100%, rgba(124,77,255,0.06) 0%, transparent 60%)",
  },
  header: {
    display: "flex", alignItems: "center", justifyContent: "space-between",
    padding: "18px 28px", borderBottom: "1px solid var(--border)",
    background: "rgba(10,15,30,0.8)", backdropFilter: "blur(12px)",
    position: "sticky", top: 0, zIndex: 10,
  },
  logo: { fontFamily: "var(--font-display)", fontSize: "22px", fontWeight: 400, letterSpacing: "-0.5px" },
  headerRight: { display: "flex", alignItems: "center", gap: "10px" },
  freeBadge: {
    fontSize: "11px", fontWeight: 600, padding: "3px 10px",
    background: "rgba(34,211,160,0.12)", color: "var(--green)",
    border: "1px solid rgba(34,211,160,0.3)", borderRadius: "20px", letterSpacing: "0.3px",
  },
  ghostBtn: { background: "none", border: "1px solid var(--border)", borderRadius: "8px", padding: "6px 14px", cursor: "pointer", fontSize: "13px" },
  main: { flex: 1, display: "flex", flexDirection: "column", alignItems: "center", padding: "24px 16px 32px", maxWidth: "720px", margin: "0 auto", width: "100%", gap: "20px" },
  micArea: { position: "relative", display: "flex", flexDirection: "column", alignItems: "center", gap: "12px", padding: "20px" },
  pulseRing: {
    position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)",
    width: "88px", height: "88px", borderRadius: "50%",
    border: "2px solid var(--red)", animation: "pulse-ring 1.2s ease-out infinite",
  },
  micBtn: {
    width: "88px", height: "88px", borderRadius: "50%", border: "2px solid",
    display: "flex", alignItems: "center", justifyContent: "center",
    transition: "all 0.2s", position: "relative", zIndex: 1,
  },
  spinner: {
    width: "28px", height: "28px", borderRadius: "50%",
    border: "3px solid var(--border)", borderTopColor: "var(--yellow)",
    animation: "spin-slow 0.8s linear infinite", display: "inline-block",
  },
  stateLabel: { fontFamily: "var(--font-display)", fontSize: "18px", letterSpacing: "0.5px" },
  hint: { fontSize: "12px", color: "var(--text3)", textAlign: "center" },
  errorBox: {
    background: "rgba(247,95,95,0.1)", border: "1px solid rgba(247,95,95,0.3)",
    borderRadius: "var(--radius)", padding: "12px 16px", color: "var(--red)",
    fontSize: "13px", display: "flex", alignItems: "center", gap: "10px",
    width: "100%", maxWidth: "500px",
  },
  errorClose: { background: "none", border: "none", color: "var(--red)", cursor: "pointer", marginLeft: "auto" },
  textInputRow: { display: "flex", gap: "10px", width: "100%", maxWidth: "500px" },
  textInput: {
    flex: 1, background: "var(--surface)", border: "1px solid var(--border)",
    borderRadius: "var(--radius)", color: "var(--text)", padding: "10px 14px",
    fontSize: "14px", outline: "none", fontFamily: "var(--font-body)",
  },
  sendBtn: {
    background: "var(--accent)", border: "none", borderRadius: "var(--radius)",
    color: "#fff", padding: "10px 18px", cursor: "pointer",
    fontFamily: "var(--font-body)", fontWeight: 500, fontSize: "14px",
  },
  freeStrip: { display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", justifyContent: "center" },
  freeItem: { fontSize: "11px", color: "var(--green)", background: "rgba(34,211,160,0.08)", border: "1px solid rgba(34,211,160,0.2)", borderRadius: "20px", padding: "3px 10px" },
  freeDot: { color: "var(--text3)", fontSize: "11px" },
};