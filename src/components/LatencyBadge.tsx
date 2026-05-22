"use client";
// src/components/LatencyBadge.tsx

interface Latency {
  stt_ms: number;
  agent_ms: number;
  tts_ms: number;
  total_ms: number;
}

export default function LatencyBadge({ latency }: { latency: Latency }) {
  const withinTarget = latency.total_ms <= 450;
  const pct = Math.min((latency.total_ms / 450) * 100, 100);

  return (
    <div style={styles.card}>
      <div style={styles.header}>
        <span style={styles.title}>⚡ Latency</span>
        <span style={{
          ...styles.badge,
          background: withinTarget ? "var(--green)" + "22" : "var(--red)" + "22",
          color: withinTarget ? "var(--green)" : "var(--red)",
          borderColor: withinTarget ? "var(--green)" + "55" : "var(--red)" + "55",
        }}>
          {withinTarget ? "✓ Under 450ms" : `⚠ ${latency.total_ms}ms`}
        </span>
      </div>

      {/* Progress bar */}
      <div style={styles.barTrack}>
        <div style={{
          ...styles.barFill,
          width: `${pct}%`,
          background: withinTarget
            ? "linear-gradient(90deg, var(--green), var(--accent))"
            : "linear-gradient(90deg, var(--yellow), var(--red))",
        }} />
        {/* 450ms target line */}
        <div style={styles.targetLine} title="450ms target" />
      </div>

      {/* Breakdown */}
      <div style={styles.breakdown}>
        <Stage label="STT" ms={latency.stt_ms} color="var(--accent)" />
        <div style={styles.arrow}>→</div>
        <Stage label="LLM" ms={latency.agent_ms} color="var(--accent2)" />
        <div style={styles.arrow}>→</div>
        <Stage label="TTS" ms={latency.tts_ms} color="var(--green)" />
        <div style={styles.arrow}>=</div>
        <Stage label="Total" ms={latency.total_ms} color={withinTarget ? "var(--green)" : "var(--red)"} bold />
      </div>
    </div>
  );
}

function Stage({ label, ms, color, bold }: {
  label: string; ms: number; color: string; bold?: boolean;
}) {
  return (
    <div style={styles.stage}>
      <span style={{ ...styles.stageLabel, color }}>{label}</span>
      <span style={{ ...styles.stageMs, fontWeight: bold ? 700 : 400, color }}>
        {ms}ms
      </span>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  card: {
    background: "var(--surface)",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius)",
    padding: "12px 16px",
    width: "100%",
    maxWidth: "500px",
    display: "flex",
    flexDirection: "column",
    gap: "10px",
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: {
    fontSize: "12px",
    fontWeight: 600,
    color: "var(--text2)",
    letterSpacing: "0.5px",
    textTransform: "uppercase",
  },
  badge: {
    fontSize: "11px",
    fontWeight: 600,
    border: "1px solid",
    borderRadius: "20px",
    padding: "2px 10px",
  },
  barTrack: {
    position: "relative",
    height: "4px",
    background: "var(--surface2)",
    borderRadius: "2px",
    overflow: "visible",
  },
  barFill: {
    height: "100%",
    borderRadius: "2px",
    transition: "width 0.4s ease",
  },
  targetLine: {
    position: "absolute",
    top: "-3px",
    right: 0,
    width: "2px",
    height: "10px",
    background: "var(--text3)",
    borderRadius: "1px",
  },
  breakdown: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    flexWrap: "wrap",
  },
  arrow: {
    fontSize: "12px",
    color: "var(--text3)",
  },
  stage: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "1px",
  },
  stageLabel: {
    fontSize: "10px",
    textTransform: "uppercase",
    letterSpacing: "0.5px",
  },
  stageMs: {
    fontSize: "12px",
  },
};
