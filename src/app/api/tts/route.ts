// src/app/api/tts/route.ts
// Groq Orpheus TTS — WAV output (only format Orpheus supports), streamed directly.

import type { Language } from "@/types";
import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  const { text, language = "en" } = (await req.json()) as {
    text: string;
    language: Language;
  };

  if (!text) {
    return NextResponse.json({ error: "No text provided" }, { status: 400 });
  }

  // Groq Orpheus only supports English — signal client to use browser TTS
  if (language !== "en") {
    return NextResponse.json({ fallback: "use_browser_tts", text, language });
  }

  const ttsStart = Date.now();

  try {
    const groqRes = await fetch("https://api.groq.com/openai/v1/audio/speech", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "canopylabs/orpheus-v1-english",
        input: text,
        voice: "hannah",          // autumn | diana | hannah | austin | daniel | troy
        response_format: "wav",   // Orpheus only supports wav
      }),
    });

    if (!groqRes.ok) {
      const err = await groqRes.text();
      console.error("[TTS] Groq error:", err);
      return NextResponse.json({ fallback: "use_browser_tts", text, language });
    }

    const ttsMs = Date.now() - ttsStart;
    console.log(`[LATENCY] tts_server=${ttsMs}ms`);

    return new NextResponse(groqRes.body, {
      headers: {
        "Content-Type": "audio/wav",
        "X-TTS-Ms": String(ttsMs),
        "Cache-Control": "no-store",
        "Transfer-Encoding": "chunked",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (err) {
    console.error("[TTS] Unexpected error:", err);
    return NextResponse.json({ fallback: "use_browser_tts", text, language });
  }
}