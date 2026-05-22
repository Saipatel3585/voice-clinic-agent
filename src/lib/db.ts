// src/lib/db.ts
// -------------------------------------------------------------------
// In-memory store for demo purposes.
// Replace with real PostgreSQL + Redis calls using the same interface.
// -------------------------------------------------------------------

import { Appointment, Doctor, SessionMemory, PersistentMemory, Language } from "@/types";
import { v4 as uuidv4 } from "uuid";

// ── Seed data ──────────────────────────────────────────────────────
const now = new Date();
const slot = (daysAhead: number, hour: number) => {
  const d = new Date(now);
  d.setDate(d.getDate() + daysAhead);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};

export const DOCTORS: Doctor[] = [
  {
    id: "doc_001",
    name: "Dr. Priya Sharma",
    specialization: "Cardiologist",
    available_slots: [
      slot(1, 9), slot(1, 10), slot(1, 11),
      slot(2, 9), slot(2, 14), slot(3, 10),
    ],
  },
  {
    id: "doc_002",
    name: "Dr. Rajesh Kumar",
    specialization: "General Physician",
    available_slots: [
      slot(1, 10), slot(1, 14), slot(1, 15),
      slot(2, 10), slot(2, 11), slot(3, 9),
    ],
  },
  {
    id: "doc_003",
    name: "Dr. Meena Iyer",
    specialization: "Dermatologist",
    available_slots: [
      slot(1, 11), slot(2, 15), slot(3, 11),
      slot(4, 10), slot(4, 14),
    ],
  },
];

// In-memory stores
const appointments = new Map<string, Appointment>();
const sessionStore = new Map<string, SessionMemory>();
const persistentStore = new Map<string, PersistentMemory>();

// ── Appointment CRUD ───────────────────────────────────────────────
export async function createAppointment(
  data: Omit<Appointment, "id" | "created_at" | "updated_at">
): Promise<Appointment> {
  const appt: Appointment = {
    ...data,
    id: uuidv4(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  appointments.set(appt.id, appt);

  // Remove booked slot from doctor
  const doc = DOCTORS.find((d) => d.id === data.doctor_id);
  if (doc) {
    doc.available_slots = doc.available_slots.filter(
      (s) => s !== data.appointment_time
    );
  }

  return appt;
}

export async function getAppointment(id: string): Promise<Appointment | null> {
  return appointments.get(id) ?? null;
}

export async function cancelAppointment(id: string): Promise<Appointment | null> {
  const appt = appointments.get(id);
  if (!appt) return null;
  appt.status = "cancelled";
  appt.updated_at = new Date().toISOString();

  // Restore the slot
  const doc = DOCTORS.find((d) => d.id === appt.doctor_id);
  if (doc) doc.available_slots.push(appt.appointment_time);

  return appt;
}

export async function rescheduleAppointment(
  id: string,
  newTime: string
): Promise<Appointment | null> {
  const appt = appointments.get(id);
  if (!appt) return null;

  const doc = DOCTORS.find((d) => d.id === appt.doctor_id);
  if (doc) {
    // Restore old slot, remove new slot
    doc.available_slots.push(appt.appointment_time);
    doc.available_slots = doc.available_slots.filter((s) => s !== newTime);
  }

  appt.appointment_time = newTime;
  appt.status = "rescheduled";
  appt.updated_at = new Date().toISOString();
  return appt;
}

export async function getAppointmentsByPatient(patientId: string): Promise<Appointment[]> {
  return Array.from(appointments.values()).filter(
    (a) => a.patient_id === patientId
  );
}

// ── Doctor availability ────────────────────────────────────────────
export async function checkDoctorAvailability(
  doctorId: string,
  date?: string
): Promise<{ doctor: Doctor; slots: string[] } | null> {
  const doctor = DOCTORS.find((d) => d.id === doctorId);
  if (!doctor) return null;

  let slots = doctor.available_slots;
  if (date) {
    slots = slots.filter((s) => s.startsWith(date));
  }
  return { doctor, slots };
}

export async function findDoctorBySpecialization(spec: string): Promise<Doctor[]> {
  return DOCTORS.filter((d) =>
    d.specialization.toLowerCase().includes(spec.toLowerCase())
  );
}

// ── Conflict detection ────────────────────────────────────────────
export async function isSlotAvailable(
  doctorId: string,
  time: string
): Promise<boolean> {
  const doc = DOCTORS.find((d) => d.id === doctorId);
  if (!doc) return false;
  // Also check no existing appointment at that time
  const conflict = Array.from(appointments.values()).find(
    (a) =>
      a.doctor_id === doctorId &&
      a.appointment_time === time &&
      a.status === "scheduled"
  );
  return !conflict && doc.available_slots.includes(time);
}

// ── Session Memory (Redis equivalent) ────────────────────────────
export async function getSession(sessionId: string): Promise<SessionMemory | null> {
  return sessionStore.get(sessionId) ?? null;
}

export async function setSession(
  sessionId: string,
  data: Partial<SessionMemory>
): Promise<SessionMemory> {
  const existing = sessionStore.get(sessionId);
  const updated: SessionMemory = {
    session_id: sessionId,
    patient_id: data.patient_id ?? existing?.patient_id ?? "guest",
    language: data.language ?? existing?.language ?? "en",
    pending_intent: data.pending_intent ?? existing?.pending_intent ?? null,
    context: { ...(existing?.context ?? {}), ...(data.context ?? {}) },
    conversation_history: data.conversation_history ?? existing?.conversation_history ?? [],
    created_at: existing?.created_at ?? Date.now(),
  };
  sessionStore.set(sessionId, updated);
  return updated;
}

export async function deleteSession(sessionId: string): Promise<void> {
  sessionStore.delete(sessionId);
}

// ── Persistent Memory (PostgreSQL equivalent) ─────────────────────
export async function getPersistentMemory(patientId: string): Promise<PersistentMemory | null> {
  return persistentStore.get(patientId) ?? null;
}

export async function upsertPersistentMemory(
  patientId: string,
  data: Partial<PersistentMemory>
): Promise<PersistentMemory> {
  const existing = persistentStore.get(patientId);
  const updated: PersistentMemory = {
    patient_id: patientId,
    last_language: data.last_language ?? existing?.last_language ?? "en",
    appointment_history: [
      ...(existing?.appointment_history ?? []),
      ...(data.appointment_history ?? []),
    ],
    preferred_doctor: data.preferred_doctor ?? existing?.preferred_doctor,
    last_seen: new Date().toISOString(),
  };
  persistentStore.set(patientId, updated);
  return updated;
}
