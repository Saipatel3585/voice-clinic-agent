"use client";
// src/components/DoctorPanel.tsx

import { useEffect, useState } from "react";
import { format } from "date-fns";

interface Doctor {
  id: string;
  name: string;
  specialization: string;
  available_slots: string[];
}

export default function DoctorPanel() {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/appointments")
      .then((r) => r.json())
      .then((d: { doctors: Doctor[] }) => {
        setDoctors(d.doctors ?? []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const SPEC_ICONS: Record<string, string> = {
    Cardiologist: "🫀",
    "General Physician": "🩺",
    Dermatologist: "🧴",
  };

  return (
    <div style={styles.panel}>
      <p style={styles.panelTitle}>Available Doctors</p>
      {loading ? (
        <p style={{ color: "var(--text3)", fontSize: "13px" }}>Loading…</p>
      ) : (
        <div style={styles.grid}>
          {doctors.map((doc) => (
            <div key={doc.id} style={styles.card}>
              <div style={styles.cardHeader}>
                <span style={styles.icon}>{SPEC_ICONS[doc.specialization] ?? "👨‍⚕️"}</span>
                <div>
                  <p style={styles.docName}>{doc.name}</p>
                  <p style={styles.spec}>{doc.specialization}</p>
                </div>
              </div>
              <div style={styles.slots}>
                <p style={styles.slotsLabel}>Next slots:</p>
                <div style={styles.slotList}>
                  {doc.available_slots.slice(0, 3).map((slot) => (
                    <span key={slot} style={styles.slot}>
                      {format(new Date(slot), "EEE d MMM, h:mm a")}
                    </span>
                  ))}
                  {doc.available_slots.length === 0 && (
                    <span style={{ color: "var(--red)", fontSize: "12px" }}>No slots</span>
                  )}
                </div>
              </div>
              <p style={styles.idHint}>ID: <code style={{ color: "var(--accent)" }}>{doc.id}</code></p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  panel: {
    width: "100%",
    maxWidth: "680px",
    background: "var(--surface)",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius-lg)",
    padding: "16px 20px",
    display: "flex",
    flexDirection: "column",
    gap: "12px",
    animation: "fade-up 0.25s ease forwards",
  },
  panelTitle: {
    fontFamily: "var(--font-display)",
    fontSize: "15px",
    color: "var(--text2)",
    letterSpacing: "0.3px",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
    gap: "10px",
  },
  card: {
    background: "var(--surface2)",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius)",
    padding: "12px 14px",
    display: "flex",
    flexDirection: "column",
    gap: "8px",
  },
  cardHeader: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
  },
  icon: { fontSize: "22px" },
  docName: {
    fontSize: "13px",
    fontWeight: 600,
    color: "var(--text)",
  },
  spec: {
    fontSize: "11px",
    color: "var(--accent)",
  },
  slots: { display: "flex", flexDirection: "column", gap: "4px" },
  slotsLabel: { fontSize: "10px", color: "var(--text3)", textTransform: "uppercase", letterSpacing: "0.5px" },
  slotList: { display: "flex", flexDirection: "column", gap: "3px" },
  slot: {
    fontSize: "11px",
    color: "var(--green)",
    background: "var(--green)" + "11",
    border: "1px solid var(--green)" + "33",
    borderRadius: "4px",
    padding: "2px 6px",
  },
  idHint: { fontSize: "10px", color: "var(--text3)" },
};
