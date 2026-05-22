// src/lib/tools.ts
// Tool schemas passed to Groq (OpenAI-compatible tool_use format)

export const AGENT_TOOLS = [
  {
    type: "function",
    function: {
      name: "checkAvailability",
      description:
        "Check a doctor's available appointment slots. Use when patient asks about availability or wants to book.",
      parameters: {
        type: "object",
        properties: {
          doctor_id: {
            type: "string",
            description: "Doctor's unique ID (e.g. doc_001). Use 'any' if patient didn't specify.",
          },
          specialization: {
            type: "string",
            description: "Doctor's specialization e.g. 'Cardiologist', 'General Physician'",
          },
          date: {
            type: "string",
            description: "Date in YYYY-MM-DD format. Optional – omit to get all slots.",
          },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "bookAppointment",
      description: "Book a confirmed appointment slot for the patient.",
      parameters: {
        type: "object",
        properties: {
          patient_id: { type: "string" },
          patient_name: { type: "string" },
          doctor_id: { type: "string" },
          appointment_time: {
            type: "string",
            description: "ISO 8601 datetime string for the appointment",
          },
          language: {
            type: "string",
            enum: ["en", "hi", "ta"],
            description: "Language of the patient",
          },
        },
        required: ["patient_id", "patient_name", "doctor_id", "appointment_time", "language"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "cancelAppointment",
      description: "Cancel an existing appointment.",
      parameters: {
        type: "object",
        properties: {
          appointment_id: {
            type: "string",
            description: "The UUID of the appointment to cancel",
          },
        },
        required: ["appointment_id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "rescheduleAppointment",
      description: "Reschedule an existing appointment to a new time.",
      parameters: {
        type: "object",
        properties: {
          appointment_id: {
            type: "string",
            description: "The UUID of the existing appointment",
          },
          new_time: {
            type: "string",
            description: "New ISO 8601 datetime for the appointment",
          },
        },
        required: ["appointment_id", "new_time"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "getPatientAppointments",
      description: "Retrieve all appointments for a patient.",
      parameters: {
        type: "object",
        properties: {
          patient_id: { type: "string" },
        },
        required: ["patient_id"],
      },
    },
  },
];
