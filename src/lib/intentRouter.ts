// src/lib/intentRouter.ts
// Zero-latency local intent detection — bypasses LLM for common patterns.
// Handles ~80% of clinic queries without any LLM call.

import type { Language } from "@/types";
import { DOCTORS } from "./db";

export type LocalIntent =
  | { type: "book";         specialization: string; doctorId?: string; dateHint?: string }
  | { type: "cancel";       appointmentId?: string }
  | { type: "reschedule";   appointmentId?: string; dateHint?: string }
  | { type: "list" }
  | { type: "availability"; specialization?: string; dateHint?: string }
  | { type: "unknown" };

// Broader book pattern — catches "I need a cardiologist", "see a doctor", "get an appointment"
const BOOK_RE = /\b(book|schedule|fix|set up|make|appoint|need|want|get|see|visit|consult)\b.{0,30}(appointment|appt|doctor|dr\.?|consult|cardiolog|dermatolog|physician|specialist)/i;

// Also catch direct "cardiologist tomorrow" without explicit "book"
const BOOK_DIRECT_RE = /\b(cardiolog|dermatolog|general physician|physician|skin doctor|heart doctor)\b/i;

const CANCEL_RE     = /\b(cancel|delete|remove|drop)\b.*(appointment|appt|booking)/i;
const RESCHEDULE_RE = /\b(reschedule|move|change|shift|postpone|delay)\b.*(appointment|appt)/i;
const LIST_RE       = /\b(my appointment|show.*appointment|list.*appointment|view.*appointment|check my appointment|what.*my appointment|upcoming appointment)/i;
const AVAIL_RE      = /\b(available|availability|free slot|open slot|when can i|when is.*free|what slots)\b/i;

const SPEC_MAP: Record<string, string> = {
  cardio:    "Cardiologist",
  heart:     "Cardiologist",
  general:   "General Physician",
  gp:        "General Physician",
  physician: "General Physician",
  derm:      "Dermatologist",
  skin:      "Dermatologist",
};

const DATE_MAP: Record<string, () => string> = {
  today:     () => new Date().toISOString().split("T")[0],
  tomorrow:  () => { const d = new Date(); d.setDate(d.getDate() + 1); return d.toISOString().split("T")[0]; },
  monday:    () => nextWeekday(1),
  tuesday:   () => nextWeekday(2),
  wednesday: () => nextWeekday(3),
  thursday:  () => nextWeekday(4),
  friday:    () => nextWeekday(5),
};

function nextWeekday(target: number): string {
  const d = new Date();
  const diff = (target - d.getDay() + 7) % 7 || 7;
  d.setDate(d.getDate() + diff);
  return d.toISOString().split("T")[0];
}

function extractSpecialization(text: string): string {
  const lower = text.toLowerCase();
  for (const [key, spec] of Object.entries(SPEC_MAP)) {
    if (lower.includes(key)) return spec;
  }
  for (const doc of DOCTORS) {
    const lastName = doc.name.split(" ").pop()!.toLowerCase();
    if (lower.includes(lastName)) return doc.specialization;
  }
  return "General Physician";
}

function extractDoctorId(text: string): string | undefined {
  const lower = text.toLowerCase();
  for (const doc of DOCTORS) {
    const lastName = doc.name.split(" ").pop()!.toLowerCase();
    if (lower.includes(lastName)) return doc.id;
  }
  return undefined;
}

function extractDate(text: string): string | undefined {
  const lower = text.toLowerCase();
  for (const [key, fn] of Object.entries(DATE_MAP)) {
    if (lower.includes(key)) return fn();
  }
  return undefined;
}

export function detectLocalIntent(message: string, _lang: Language): LocalIntent {
  // Order matters — cancel/reschedule before book
  if (CANCEL_RE.test(message))     return { type: "cancel" };
  if (RESCHEDULE_RE.test(message)) return { type: "reschedule", dateHint: extractDate(message) };
  if (LIST_RE.test(message))       return { type: "list" };
  if (AVAIL_RE.test(message))      return {
    type: "availability",
    specialization: extractSpecialization(message),
    dateHint: extractDate(message),
  };
  if (BOOK_RE.test(message) || BOOK_DIRECT_RE.test(message)) return {
    type: "book",
    specialization: extractSpecialization(message),
    doctorId:       extractDoctorId(message),
    dateHint:       extractDate(message),
  };
  return { type: "unknown" };
}