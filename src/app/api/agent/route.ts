// src/app/api/agent/route.ts
import { NextRequest, NextResponse } from "next/server";
import { runAgent } from "@/lib/agent";
import { getSession, setSession, upsertPersistentMemory } from "@/lib/db";
import { detectLanguage } from "@/lib/langDetect";
import type { AgentMessage, Language } from "@/types";
import { v4 as uuidv4 } from "uuid";

export async function POST(req: NextRequest) {
  const overallStart = Date.now();

  try {
    const body = await req.json() as {
      session_id?: string;
      patient_id?: string;
      patient_name?: string;
      message: string;
      language?: Language;
      stt_ms?: number;
    };

    const { message, stt_ms = 0, patient_name = "Patient" } = body;
    const session_id = body.session_id ?? uuidv4();
    const patient_id = body.patient_id ?? "guest_" + session_id.slice(0, 8);

    if (!message) {
      return NextResponse.json({ error: "message is required" }, { status: 400 });
    }

    // Load or create session memory
    const session = await getSession(session_id);
    const detectedLang = detectLanguage(message);
    const language: Language =
      body.language ?? (detectedLang !== "en" ? detectedLang : session?.language ?? "en");

    const rawHistory = session?.conversation_history ?? [];
    const conversationHistory: AgentMessage[] = rawHistory
      .filter((m) => ["user", "assistant", "system"].includes(m.role))
      .map((m) => ({
        role: m.role as AgentMessage["role"],
        content: m.content,
      }));

    // ── Run agent ───────────────────────────────────────────────
    const agentStart = Date.now();
    const result = await runAgent({
      sessionId: session_id,
      patientId: patient_id,
      patientName: patient_name,
      message,
      language,
      conversationHistory,
    });
    const agentMs = Date.now() - agentStart;

    // ── Update session memory ───────────────────────────────────
    const userMsg: AgentMessage = { role: "user", content: message };
    const assistantMsg: AgentMessage = { role: "assistant", content: result.text };
    const updatedHistory: AgentMessage[] = [
      ...conversationHistory,
      userMsg,
      assistantMsg,
    ].slice(-20);

    await setSession(session_id, {
      patient_id,
      language,
      pending_intent: result.intent,
      conversation_history: updatedHistory,
    });

    // ── Update persistent memory ────────────────────────────────
    await upsertPersistentMemory(patient_id, { last_language: language });

    const totalMs = Date.now() - overallStart;
    const latency = {
      stt_ms,
      agent_ms: agentMs,
      tts_ms: 0,
      total_ms: totalMs,
      target_ms: 450,
      within_target: totalMs <= 450,
    };

    console.log(`[LATENCY] session=${session_id} stt=${stt_ms}ms agent=${agentMs}ms total=${totalMs}ms within=${latency.within_target}`);

    return NextResponse.json({
      session_id,
      patient_id,
      response_text: result.text,
      intent: result.intent,
      action_taken: result.action_taken,
      appointment: result.appointment ?? null,
      language,
      latency,
    });
  } catch (err) {
    console.error("[Agent API] Error:", err);
    return NextResponse.json({ error: "Agent failed", details: String(err) }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const session_id = req.nextUrl.searchParams.get("session_id");
  if (!session_id) {
    return NextResponse.json({ error: "session_id required" }, { status: 400 });
  }
  const session = await getSession(session_id);
  return NextResponse.json(session ?? { error: "Session not found" });
}
