// src/lib/langDetect.ts
// Detect language from text; supports en / hi / ta
// Uses simple Unicode heuristics (no external dependency needed).

import type { Language } from "@/types";

export function detectLanguage(text: string): Language {
  if (!text || text.trim().length === 0) return "en";

  // Devanagari script → Hindi
  const hindiPattern = /[\u0900-\u097F]/;
  // Tamil script
  const tamilPattern = /[\u0B80-\u0BFF]/;

  if (hindiPattern.test(text)) return "hi";
  if (tamilPattern.test(text)) return "ta";
  return "en";
}

export const LANGUAGE_LABELS: Record<Language, string> = {
  en: "English",
  hi: "Hindi",
  ta: "Tamil",
};

export const SYSTEM_PROMPTS: Record<Language, string> = {
  en: "Please respond in English.",
  hi: "कृपया हिंदी में जवाब दें।",
  ta: "தமிழில் பதிலளிக்கவும்.",
};
