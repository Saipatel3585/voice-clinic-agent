"use client";
// src/components/LanguageSelector.tsx

import type { Language } from "@/types";

const OPTIONS: { value: Language; label: string; flag: string }[] = [
  { value: "en", label: "English", flag: "🇬🇧" },
  { value: "hi", label: "हिंदी", flag: "🇮🇳" },
  { value: "ta", label: "தமிழ்", flag: "🇮🇳" },
];

export default function LanguageSelector({
  value,
  onChange,
}: {
  value: Language;
  onChange: (l: Language) => void;
}) {
  return (
    <div style={styles.wrapper}>
      {OPTIONS.map((opt) => (
        <button
          key={opt.value}
          onClick={() => onChange(opt.value)}
          style={{
            ...styles.btn,
            background: value === opt.value ? "var(--accent)" + "22" : "transparent",
            color: value === opt.value ? "var(--accent)" : "var(--text2)",
            borderColor: value === opt.value ? "var(--accent)" + "66" : "var(--border)",
          }}
          title={opt.label}
        >
          {opt.flag} {opt.value.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrapper: {
    display: "flex",
    gap: "4px",
  },
  btn: {
    padding: "5px 10px",
    border: "1px solid",
    borderRadius: "8px",
    cursor: "pointer",
    fontSize: "12px",
    fontWeight: 500,
    fontFamily: "var(--font-body)",
    transition: "all 0.15s",
  },
};
