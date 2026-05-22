-- scripts/init.sql
-- Run automatically when Docker Postgres container starts

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Appointments table
CREATE TABLE IF NOT EXISTS appointments (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id    TEXT NOT NULL,
  patient_name  TEXT NOT NULL,
  doctor_id     TEXT NOT NULL,
  doctor_name   TEXT NOT NULL,
  specialization TEXT NOT NULL,
  appointment_time TIMESTAMPTZ NOT NULL,
  status        TEXT NOT NULL DEFAULT 'scheduled'
                CHECK (status IN ('scheduled', 'cancelled', 'rescheduled')),
  language      TEXT NOT NULL DEFAULT 'en'
                CHECK (language IN ('en', 'hi', 'ta')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Doctors table
CREATE TABLE IF NOT EXISTS doctors (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  specialization  TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Doctor availability slots
CREATE TABLE IF NOT EXISTS doctor_slots (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  doctor_id   TEXT NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  slot_time   TIMESTAMPTZ NOT NULL,
  is_booked   BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (doctor_id, slot_time)
);

-- Persistent patient memory
CREATE TABLE IF NOT EXISTS patient_memory (
  patient_id          TEXT PRIMARY KEY,
  last_language       TEXT NOT NULL DEFAULT 'en',
  preferred_doctor    TEXT,
  appointment_history TEXT[] NOT NULL DEFAULT '{}',
  last_seen           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Outbound campaigns
CREATE TABLE IF NOT EXISTS campaigns (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id      TEXT NOT NULL,
  patient_name    TEXT NOT NULL,
  campaign_type   TEXT NOT NULL,
  language        TEXT NOT NULL,
  message         TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'scheduled',
  scheduled_at    TIMESTAMPTZ NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_appointments_patient ON appointments(patient_id);
CREATE INDEX IF NOT EXISTS idx_appointments_doctor  ON appointments(doctor_id);
CREATE INDEX IF NOT EXISTS idx_appointments_time    ON appointments(appointment_time);
CREATE INDEX IF NOT EXISTS idx_slots_doctor         ON doctor_slots(doctor_id, slot_time);

-- Seed doctors
INSERT INTO doctors (id, name, specialization) VALUES
  ('doc_001', 'Dr. Priya Sharma',  'Cardiologist'),
  ('doc_002', 'Dr. Rajesh Kumar',  'General Physician'),
  ('doc_003', 'Dr. Meena Iyer',    'Dermatologist')
ON CONFLICT (id) DO NOTHING;
