// src/app/api/stt/route.ts
// FREE Speech-to-Text using Groq's Whisper endpoint (whisper-large-v3)
// Groq provides Whisper transcription completely FREE with generous limits.

import { NextRequest, NextResponse } from "next/server";
import Groq from "groq-sdk";
import { detectLanguage } from "@/lib/langDetect";

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

export async function POST(req: NextRequest) {
  const start = Date.now();

  try {
    const formData = await req.formData();
    const audioFile = formData.get("audio") as File | null;

    if (!audioFile) {
      return NextResponse.json({ error: "No audio file provided" }, { status: 400 });
    }

    // Groq Whisper — FREE, multilingual, fast
    const transcription = await groq.audio.transcriptions.create({
      file: audioFile,
      model: "whisper-large-v3",   // best free multilingual model on Groq
      response_format: "verbose_json",
      language: undefined,          // auto-detect (EN / HI / TA)
    });

    const detectedLang = detectLanguage(transcription.text);
    const sttMs = Date.now() - start;

    return NextResponse.json({
      text: transcription.text,
      language: detectedLang,
      stt_ms: sttMs,
    });
  } catch (err) {
    console.error("[STT] Groq Whisper error:", err);
    return NextResponse.json(
      { error: "Speech recognition failed", details: String(err) },
      { status: 500 }
    );
  }
}
