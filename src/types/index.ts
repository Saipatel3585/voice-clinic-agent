// src/types/index.ts

export type Language = "en" | "hi" | "ta";

export type AppointmentStatus = "scheduled" | "cancelled" | "rescheduled";

export type IntentType =
  | "book_appointment"
  | "cancel_appointment"
  | "reschedule_appointment"
  | "check_availability"
  | "general_query"
  | "unknown";

// ── Appointment ────────────────────────────────────────────────
export interface Appointment {
  id: string;
  patient_id: string;
  patient_name: string;
  doctor_id: string;
  doctor_name: string;
  specialization: string;
  appointment_time: string; // ISO 8601
  status: AppointmentStatus;
  language: Language;
  created_at: string;
  updated_at: string;
}

// ── Doctor ─────────────────────────────────────────────────────
export interface Doctor {
  id: string;
  name: string;
  specialization: string;
  available_slots: string[]; // ISO 8601 array
}

// ── Agent ──────────────────────────────────────────────────────
export interface AgentMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface AgentRequest {
  session_id: string;
  patient_id: string;
  message: string;        // transcribed text from patient
  language: Language;
  conversation_history: AgentMessage[];
}

export interface AgentResponse {
  text: string;           // agent reply text
  intent: IntentType;
  action_taken: string | null;
  appointment?: Appointment;
  latency_ms: LatencyBreakdown;
  language: Language;
}

export interface LatencyBreakdown {
  stt_ms: number;
  agent_ms: number;
  tts_ms: number;
  total_ms: number;
}

// ── Memory ─────────────────────────────────────────────────────
export interface SessionMemory {
  session_id: string;
  patient_id: string;
  language: Language;
  pending_intent: IntentType | null;
  context: Record<string, unknown>;
  conversation_history: AgentMessage[];
  created_at: number;
}

export interface PersistentMemory {
  patient_id: string;
  last_language: Language;
  appointment_history: string[]; // appointment IDs
  preferred_doctor?: string;
  last_seen: string;
}

// ── Tool call schemas ──────────────────────────────────────────
export interface CheckAvailabilityArgs {
  doctor_id: string;
  date: string; // YYYY-MM-DD
}

export interface BookAppointmentArgs {
  patient_id: string;
  patient_name: string;
  doctor_id: string;
  appointment_time: string; // ISO 8601
  language: Language;
}

export interface CancelAppointmentArgs {
  appointment_id: string;
}

export interface RescheduleAppointmentArgs {
  appointment_id: string;
  new_time: string; // ISO 8601
}
