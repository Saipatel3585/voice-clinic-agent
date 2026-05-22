// src/lib/agent.ts
// Optimised pipeline:
//   Fast path  — local intent → direct tool → llama-3.1-8b-instant for phrasing (~200-300ms)
//   Slow path  — llama-3.3-70b-versatile for tool calling (reliable) → 8b for phrasing (~400-600ms)
//
// Key: NEVER use 8b-instant for tool/function calling — it produces malformed XML.
//      Use it ONLY for the cheap final-phrasing step where no tool schema is involved.

import type { AgentMessage, AgentResponse, IntentType, Language, LatencyBreakdown } from "@/types";
import { format } from "date-fns";
import Groq from "groq-sdk";
import {
  cancelAppointment,
  checkDoctorAvailability,
  createAppointment,
  DOCTORS,
  findDoctorBySpecialization,
  getAppointmentsByPatient,
  isSlotAvailable,
  rescheduleAppointment,
} from "./db";
import { detectLocalIntent } from "./intentRouter";
import { detectLanguage, SYSTEM_PROMPTS } from "./langDetect";
import { AGENT_TOOLS } from "./tools";

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type GroqMessage = any;

// Model constants — change here only
const MODEL_TOOL_CALL = "llama-3.3-70b-versatile";  // reliable tool/function calling
const MODEL_PHRASE    = "llama-3.1-8b-instant";      // cheap phrasing — NO tools, just text

function buildResponsePrompt(language: Language): string {
  return `You are a concise voice assistant for a medical clinic. Respond in 1 short sentence only. Be warm and natural.
${SYSTEM_PROMPTS[language]}
Today: ${format(new Date(), "EEE MMM d yyyy")}
Rules: voice-friendly; never mention IDs; use natural date/time phrasing.`;
}

// ── Tool executor ────────────────────────────────────────────────
async function executeTool(
  name: string, args: Record<string, unknown>,
  patientId: string, patientName: string, language: Language
): Promise<{ result: unknown; intent: IntentType }> {
  switch (name) {
    case "checkAvailability": {
      const { doctor_id, specialization, date } = args as { doctor_id?: string; specialization?: string; date?: string };
      let doctors = DOCTORS;
      if (specialization) doctors = await findDoctorBySpecialization(specialization);
      if (doctor_id && doctor_id !== "any") doctors = doctors.filter((d) => d.id === doctor_id);
      const results = await Promise.all(doctors.map(async (d) => {
        const avail = await checkDoctorAvailability(d.id, date);
        return { doctor: d.name, specialization: d.specialization, id: d.id, slots: avail?.slots.slice(0, 3) ?? [] };
      }));
      return { result: results, intent: "check_availability" };
    }
    case "bookAppointment": {
      const { doctor_id, appointment_time } = args as { doctor_id: string; appointment_time: string };
      const available = await isSlotAvailable(doctor_id, appointment_time);
      if (!available) {
        const avail = await checkDoctorAvailability(doctor_id);
        return { result: { error: "slot_unavailable", alternatives: avail?.slots.slice(0, 3) ?? [] }, intent: "book_appointment" };
      }
      const doctor = DOCTORS.find((d) => d.id === doctor_id);
      const appt = await createAppointment({
        patient_id: patientId, patient_name: patientName, doctor_id,
        doctor_name: doctor?.name ?? "Unknown", specialization: doctor?.specialization ?? "",
        appointment_time, status: "scheduled", language,
      });
      return { result: appt, intent: "book_appointment" };
    }
    case "cancelAppointment": {
      const { appointment_id } = args as { appointment_id: string };
      return { result: await cancelAppointment(appointment_id) ?? { error: "not_found" }, intent: "cancel_appointment" };
    }
    case "rescheduleAppointment": {
      const { appointment_id, new_time } = args as { appointment_id: string; new_time: string };
      return { result: await rescheduleAppointment(appointment_id, new_time) ?? { error: "not_found" }, intent: "reschedule_appointment" };
    }
    case "getPatientAppointments": {
      return { result: await getAppointmentsByPatient(patientId), intent: "general_query" };
    }
    default:
      return { result: { error: "unknown_tool" }, intent: "unknown" };
  }
}

// ── Fast path: local intent → direct tool → 8b for phrasing only ──
async function runFastPath(params: {
  patientId: string; patientName: string; message: string;
  effectiveLang: Language; conversationHistory: AgentMessage[];
}): Promise<{ text: string; intent: IntentType; action_taken: string | null; used_fast_path: boolean }> {
  const { patientId, patientName, message, effectiveLang } = params;
  const intent = detectLocalIntent(message, effectiveLang);

  if (intent.type === "unknown") {
    return { text: "", intent: "unknown", action_taken: null, used_fast_path: false };
  }

  let toolName = "";
  let toolArgs: Record<string, unknown> = {};

  switch (intent.type) {
    case "book": {
      const doctors = await findDoctorBySpecialization(intent.specialization);
      const doctor = intent.doctorId
        ? doctors.find((d) => d.id === intent.doctorId) ?? doctors[0]
        : doctors[0];
      if (!doctor) break;
      const avail = await checkDoctorAvailability(doctor.id, intent.dateHint);
      const slot = avail?.slots[0];
      if (!slot) break;
      toolName = "bookAppointment";
      toolArgs = { doctor_id: doctor.id, appointment_time: slot };
      break;
    }
    case "availability": {
      toolName = "checkAvailability";
      toolArgs = { specialization: intent.specialization, date: intent.dateHint };
      break;
    }
    case "list": {
      toolName = "getPatientAppointments";
      toolArgs = { patient_id: patientId };
      break;
    }
    case "cancel":
    case "reschedule": {
      // Need appointment ID from context — fall through to slow path
      return { text: "", intent: "unknown", action_taken: null, used_fast_path: false };
    }
  }

  if (!toolName) {
    return { text: "", intent: "unknown", action_taken: null, used_fast_path: false };
  }

  const { result, intent: toolIntent } = await executeTool(toolName, toolArgs, patientId, patientName, effectiveLang);

  // Single cheap LLM call — only phrasing, no tools schema needed → use 8b-instant
  const phrasingMsg: GroqMessage[] = [
    { role: "system", content: buildResponsePrompt(effectiveLang) },
    { role: "user", content: message },
    { role: "assistant", content: null, tool_calls: [{ id: "local_1", type: "function", function: { name: toolName, arguments: JSON.stringify(toolArgs) } }] },
    { role: "tool", tool_call_id: "local_1", content: JSON.stringify(result) },
  ];

  const res = await groq.chat.completions.create({
    model: MODEL_PHRASE,
    messages: phrasingMsg,
    max_tokens: 80,
    temperature: 0.4,
  });

  return {
    text: res.choices[0].message.content ?? "Done!",
    intent: toolIntent,
    action_taken: toolName,
    used_fast_path: true,
  };
}

// ── Slow path: 70b for tool calling → 8b for phrasing ────────────
async function runSlowPath(params: {
  patientId: string; patientName: string; message: string;
  effectiveLang: Language; conversationHistory: AgentMessage[];
}): Promise<{ text: string; intent: IntentType; action_taken: string | null }> {
  const { patientId, patientName, message, effectiveLang, conversationHistory } = params;

  const systemPrompt = `You are a concise voice assistant for a medical clinic. 1-2 sentences max.
${SYSTEM_PROMPTS[effectiveLang]}
Patient:${patientId} Today:${format(new Date(), "EEE MMM d yyyy")}
Doctors: ${DOCTORS.map((d) => `${d.id}:${d.name}(${d.specialization})`).join(", ")}`;

  const messages: GroqMessage[] = [
    { role: "system", content: systemPrompt },
    ...conversationHistory.slice(-8).map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: message },
  ];

  // Use 70b for tool calling — 8b-instant produces malformed function call XML
  const response = await groq.chat.completions.create({
    model: MODEL_TOOL_CALL,
    messages,
    tools: AGENT_TOOLS as never[],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    tool_choice: "auto" as any,
    max_tokens: 256,
    temperature: 0.1,
  });

  const choice = response.choices[0];
  const toolCalls = choice.message.tool_calls ?? [];

  if (choice.finish_reason !== "tool_calls" || toolCalls.length === 0) {
    return { text: choice.message.content ?? "I'm sorry, I couldn't understand that.", intent: "general_query", action_taken: null };
  }

  const assistantMsg: GroqMessage = {
    role: "assistant", content: choice.message.content ?? "",
    tool_calls: toolCalls.map((tc) => ({
      id: tc.id, type: "function",
      function: { name: tc.function?.name ?? "", arguments: tc.function?.arguments ?? "{}" },
    })),
  };
  const toolMessages: GroqMessage[] = [...messages, assistantMsg];

  const toolResults = await Promise.all(toolCalls.map(async (tc) => {
    const name = tc.function?.name ?? "";
    const args = JSON.parse(tc.function?.arguments ?? "{}") as Record<string, unknown>;
    const { result, intent } = await executeTool(name, args, patientId, patientName, effectiveLang);
    return { tc, result, intent, name };
  }));

  let intentUsed: IntentType = "unknown";
  let actionTaken: string | null = null;
  for (const { tc, result, intent, name } of toolResults) {
    intentUsed = intent; actionTaken = name;
    toolMessages.push({ role: "tool", tool_call_id: tc.id ?? name, content: JSON.stringify(result) });
  }

  // Final phrasing — no tools in this call, safe to use cheap 8b model
  const final = await groq.chat.completions.create({
    model: MODEL_PHRASE,
    messages: toolMessages,
    max_tokens: 80,
    temperature: 0.4,
  });

  return { text: final.choices[0].message.content ?? "Done!", intent: intentUsed, action_taken: actionTaken };
}

// ── Main entry point ─────────────────────────────────────────────
export async function runAgent(params: {
  sessionId: string; patientId: string; patientName: string;
  message: string; language: Language; conversationHistory: AgentMessage[];
}): Promise<AgentResponse> {
  const agentStart = Date.now();
  const { patientId, patientName, message, language, conversationHistory } = params;

  const detectedLang = detectLanguage(message);
  const effectiveLang: Language = detectedLang !== "en" ? detectedLang : language;

  let text = "";
  let intent: IntentType = "unknown";
  let action_taken: string | null = null;

  try {
    const fast = await runFastPath({ patientId, patientName, message, effectiveLang, conversationHistory });

    if (fast.used_fast_path) {
      text = fast.text; intent = fast.intent; action_taken = fast.action_taken;
      console.log(`[Agent] fast-path: ${action_taken}`);
    } else {
      const slow = await runSlowPath({ patientId, patientName, message, effectiveLang, conversationHistory });
      text = slow.text; intent = slow.intent; action_taken = slow.action_taken;
      console.log(`[Agent] slow-path: ${action_taken}`);
    }
  } catch (err) {
    console.error("[Agent] error:", err);
    text = effectiveLang === "hi"
      ? "माफ़ करें, एक त्रुटि आई है।"
      : effectiveLang === "ta"
      ? "மன்னிக்கவும், பிழை ஏற்பட்டது."
      : "I'm sorry, something went wrong. Please try again.";
    intent = "unknown";
  }

  const agentMs = Date.now() - agentStart;
  console.log(`[LATENCY] agent=${agentMs}ms`);

  const latency: LatencyBreakdown = { stt_ms: 0, agent_ms: agentMs, tts_ms: 0, total_ms: agentMs };
  return { text, intent, action_taken, latency_ms: latency, language: effectiveLang };
}