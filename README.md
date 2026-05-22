# 🏥 2Care.ai — Real-Time Multilingual Voice AI Agent

A **Next.js 14** application that powers a real-time voice AI agent for clinical appointment booking. Patients can speak (or type) in **English, Hindi, or Tamil** and the agent will book, reschedule, or cancel appointments automatically.

---

## ✨ Features

| Feature | Detail |
|---|---|
| 🎙️ Voice Input | Browser MediaRecorder → OpenAI Whisper STT |
| 🧠 Agent Reasoning | Groq LLaMA-3-70b with tool calling |
| 🔊 Voice Output | OpenAI TTS (tts-1) → browser playback |
| 🌐 Multilingual | English · Hindi · Tamil (auto-detected) |
| 📅 Appointments | Book · Reschedule · Cancel · Conflict detection |
| 🧠 Contextual Memory | Session memory + Persistent patient history |
| 📣 Outbound Campaigns | AI-generated reminders & follow-ups |
| ⚡ Latency Target | < 450ms STT → first audio response |
| 🐳 Docker Ready | Postgres + Redis + App containerised |

---

## 🏗️ Architecture

```
Browser
  │
  ├── 1. MediaRecorder captures audio
  ├── 2. POST /api/stt  (Whisper → transcribed text + language)
  ├── 3. POST /api/agent (Groq LLaMA-3 + tool orchestration)
  │         ├── checkAvailability  → in-memory DB / PostgreSQL
  │         ├── bookAppointment    → creates record
  │         ├── cancelAppointment  → cancels record
  │         └── rescheduleAppointment → updates record
  ├── 4. POST /api/tts  (OpenAI TTS → mp3 audio)
  └── 5. Audio plays back to patient
```

### Latency Budget

| Stage | Target |
|---|---|
| Speech recognition (STT) | ≤ 120 ms |
| Agent reasoning (LLM) | ≤ 200 ms |
| Speech synthesis (TTS) | ≤ 100 ms |
| **Total** | **< 450 ms** |

Latency is **measured and logged** on every request in the server console and displayed in the UI.

---

## 🚀 Quick Start

### Prerequisites

- Node.js 20+
- A **Groq API key** (free at [console.groq.com](https://console.groq.com))
- An **OpenAI API key** (for Whisper STT + TTS)

### 1. Clone & Install

```bash
git clone <your-repo-url>
cd voice-clinic-agent
npm install
```

### 2. Configure Environment

```bash
cp .env.example .env.local
```

Edit `.env.local`:

```env
GROQ_API_KEY=gsk_xxxxxxxxxxxxxxxxxxxx
OPENAI_API_KEY=sk-xxxxxxxxxxxxxxxxxxxx

# For demo, leave DB/Redis blank — in-memory store is used automatically
DATABASE_URL=
REDIS_URL=
```

### 3. Run Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

For text-only testing (no mic needed):  
Open [http://localhost:3000/demo](http://localhost:3000/demo)

---

## 🐳 Docker (Full Stack with PostgreSQL + Redis)

```bash
# Copy and fill env vars
cp .env.example .env

# Start all services
docker-compose up --build
```

This starts:
- **PostgreSQL** on port 5432 (schema auto-created from `scripts/init.sql`)
- **Redis** on port 6379
- **Next.js app** on port 3000

---

## 📁 Project Structure

```
voice-clinic-agent/
├── src/
│   ├── app/
│   │   ├── page.tsx                 # Main voice agent UI
│   │   ├── layout.tsx
│   │   ├── globals.css
│   │   ├── demo/
│   │   │   └── page.tsx             # Text-only demo (no mic)
│   │   └── api/
│   │       ├── stt/route.ts         # Speech-to-Text (Whisper)
│   │       ├── tts/route.ts         # Text-to-Speech (OpenAI)
│   │       ├── agent/route.ts       # Main agent orchestration
│   │       ├── appointments/route.ts # Appointment CRUD
│   │       └── campaigns/route.ts   # Outbound campaigns
│   ├── components/
│   │   ├── VoiceAgent.tsx           # Main voice UI + pipeline
│   │   ├── ConversationLog.tsx      # Chat history display
│   │   ├── LatencyBadge.tsx         # Latency breakdown widget
│   │   ├── LanguageSelector.tsx     # EN / HI / TA switcher
│   │   └── DoctorPanel.tsx          # Doctor availability panel
│   ├── lib/
│   │   ├── agent.ts                 # Groq LLaMA-3 agent logic
│   │   ├── tools.ts                 # Tool definitions for LLM
│   │   ├── db.ts                    # In-memory DB (swap for real)
│   │   └── langDetect.ts            # Unicode language detection
│   └── types/
│       └── index.ts                 # All TypeScript types
├── scripts/
│   └── init.sql                     # PostgreSQL schema + seed
├── docker-compose.yml
├── Dockerfile
├── .env.example
└── README.md
```

---

## 🔌 API Reference

### `POST /api/agent`
Main text agent endpoint.

**Request:**
```json
{
  "session_id": "uuid",
  "patient_id": "patient_001",
  "patient_name": "Arjun Mehta",
  "message": "Book appointment with cardiologist tomorrow",
  "language": "en",
  "stt_ms": 95
}
```

**Response:**
```json
{
  "session_id": "uuid",
  "response_text": "I've booked you with Dr. Priya Sharma (Cardiologist) tomorrow at 10:00 AM.",
  "intent": "book_appointment",
  "action_taken": "bookAppointment",
  "language": "en",
  "latency": {
    "stt_ms": 95,
    "agent_ms": 187,
    "tts_ms": 0,
    "total_ms": 282,
    "within_target": true
  }
}
```

### `POST /api/stt`
Speech-to-Text via OpenAI Whisper.

**Request:** `multipart/form-data` with `audio` field (webm/wav/mp3)

**Response:**
```json
{
  "text": "Book appointment with cardiologist",
  "language": "en",
  "stt_ms": 110
}
```

### `POST /api/tts`
Text-to-Speech via OpenAI TTS.

**Request:**
```json
{ "text": "Your appointment is confirmed.", "language": "en" }
```

**Response:** `audio/mpeg` binary stream

### `GET /api/appointments?patient_id=xxx`
Get patient appointments or list all doctors.

### `POST /api/campaigns`
Generate outbound campaign message.

**Request:**
```json
{
  "patient_id": "patient_001",
  "patient_name": "Arjun",
  "campaign_type": "reminder",
  "language": "en"
}
```

---

## 🧪 Test Scenarios

| Scenario | Input | Expected |
|---|---|---|
| Book appointment | "Book appointment with cardiologist tomorrow" | Appointment confirmed |
| Book in Hindi | "मुझे कल डॉक्टर से मिलना है" | Responds in Hindi |
| Book in Tamil | "நாளை மருத்துவரை பார்க்க வேண்டும்" | Responds in Tamil |
| Cancel | "Cancel my appointment" | Booking removed |
| Reschedule | "Move my appointment to Friday" | Slot updated |
| Conflict | Book already-taken slot | Alternative suggested |
| Language switch | Switch mid-conversation | Agent adapts |

---

## 🧠 Agent Tools

| Tool | Description |
|---|---|
| `checkAvailability` | Check doctor schedule by specialization/date |
| `bookAppointment` | Create a confirmed booking |
| `cancelAppointment` | Cancel by appointment ID |
| `rescheduleAppointment` | Change to a new time slot |
| `getPatientAppointments` | List all bookings for a patient |

---

## 🧩 Upgrading from In-Memory to Real DB

The `src/lib/db.ts` file exports a clean interface. To switch to PostgreSQL + Redis:

1. **PostgreSQL**: Replace `createAppointment`, `getAppointment`, etc. with `pg` pool queries using the schema in `scripts/init.sql`
2. **Redis**: Replace `getSession`/`setSession` with `ioredis` commands (`redis.get`, `redis.set`, `redis.expire`)

Both packages are already in `package.json`.

---

## ⚡ Performance Optimisation Tips

- Use **Groq** (already configured) — LLaMA-3-70b at ~330 tokens/sec is the fastest available LLM API
- Use **tts-1** (not tts-1-hd) for lower latency TTS
- Stream TTS audio while still generating (upgrade: use streaming response)
- Keep conversation history to last 20 messages to reduce context size
- Use Redis TTL (e.g., 30 min) to auto-expire inactive sessions

---

## 🎁 Bonus Features (implemented)

- [x] Text input fallback when mic is unavailable
- [x] Keyboard shortcut: `Space` to start/stop recording
- [x] Outbound campaign message generation (`/api/campaigns`)
- [x] Doctor panel with real-time slot display
- [x] Per-message latency breakdown in UI
- [x] Language auto-detection via Unicode script ranges
- [x] Conflict detection with alternative slot suggestions

---

## 📦 What You Need to Add (API Keys)

| Service | Purpose | Cost |
|---|---|---|
| [Groq](https://console.groq.com) | LLaMA-3 reasoning | Free tier available |
| [OpenAI](https://platform.openai.com) | Whisper STT + TTS | Pay-per-use (~$0.006/min audio) |

> **Tip:** To avoid OpenAI costs during development, use the `/demo` page (text-only — no STT/TTS calls).

---

## 📹 Submission Checklist

- [ ] GitHub repo with this complete code
- [ ] `.env.example` filled (not `.env` with real keys!)
- [ ] README with setup instructions (this file)
- [ ] Loom video (max 3 min) showing:
  - [ ] Voice interaction in English
  - [ ] Voice interaction in Hindi or Tamil
  - [ ] Latency display (< 450ms goal)
  - [ ] Architecture explanation
- [ ] Architecture diagram (see below)

---

## 🗺️ Architecture Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                        Browser Client                        │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌───────────┐  │
│  │Microphone│  │   STT    │  │  Agent   │  │    TTS    │  │
│  │Recording │→ │ /api/stt │→ │/api/agent│→ │ /api/tts  │  │
│  └──────────┘  └──────────┘  └──────────┘  └───────────┘  │
└────────────────────────│──────────│──────────────│──────────┘
                         │          │              │
                ┌────────▼──┐  ┌────▼──────────┐  │
                │  Whisper  │  │  Groq LLaMA-3 │  │
                │    STT    │  │  + Tools      │  │
                └───────────┘  └───────┬───────┘  │
                                       │           │
                              ┌────────▼───────┐   │
                              │   Tool Layer   │   │
                              │ ┌────────────┐ │   │
                              │ │ check      │ │   │
                              │ │ book       │ │   │
                              │ │ cancel     │ │   │
                              │ │ reschedule │ │   │
                              │ └────────────┘ │   │
                              └────────┬───────┘   │
                                       │           │
                              ┌────────▼──────┐    │
                              │  Data Layer   │    │
                              │ ┌──────────┐  │    │
                              │ │PostgreSQL│  │    │
                              │ └──────────┘  │    │
                              │ ┌──────────┐  │    │
                              │ │  Redis   │  │    │
                              │ └──────────┘  │    │
                              └───────────────┘    │
                                                    │
                                          ┌─────────▼──┐
                                          │ OpenAI TTS │
                                          └────────────┘
```
