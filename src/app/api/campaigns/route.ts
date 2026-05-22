// src/app/api/campaigns/route.ts
// Outbound campaign scheduler – simulates proactive AI calling
// In production: integrate with Twilio / Exotel for actual calls

import { NextRequest, NextResponse } from "next/server";
import Groq from "groq-sdk";
import { getAppointmentsByPatient } from "@/lib/db";
import type { Language } from "@/types";
import { format, addHours } from "date-fns";

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

interface CampaignRequest {
  patient_id: string;
  patient_name: string;
  campaign_type: "reminder" | "followup" | "vaccination";
  language: Language;
}

export async function POST(req: NextRequest) {
  try {
    const { patient_id, patient_name, campaign_type, language } =
      (await req.json()) as CampaignRequest;

    // Get patient's upcoming appointments
    const appointments = await getAppointmentsByPatient(patient_id);
    const upcoming = appointments.filter(
      (a) => a.status === "scheduled" && new Date(a.appointment_time) > new Date()
    );

    // Build campaign message using LLaMA 3
    const campaignPrompts: Record<CampaignRequest["campaign_type"], string> = {
      reminder: upcoming.length
        ? `Generate a warm, brief appointment reminder for ${patient_name}. 
           They have an appointment with ${upcoming[0].doctor_name} (${upcoming[0].specialization}) 
           on ${format(new Date(upcoming[0].appointment_time), "EEEE, MMMM d 'at' h:mm a")}.
           Language: ${language}. Keep it under 3 sentences. Be friendly and professional.`
        : `Generate a friendly message for ${patient_name} suggesting they book a routine checkup. Language: ${language}.`,

      followup: `Generate a caring follow-up message for ${patient_name} asking how they are feeling 
        after their recent clinic visit. Language: ${language}. Keep it warm and brief.`,

      vaccination: `Generate a vaccination reminder message for ${patient_name}. 
        Remind them to check their vaccination schedule and book if needed. Language: ${language}. 
        Keep it informative and brief.`,
    };

    const completion = await groq.chat.completions.create({
      model: "llama3-70b-8192",
      messages: [
        {
          role: "system",
          content: `You are a healthcare assistant generating outbound campaign messages. 
            Always respond in the specified language. Be concise, warm, and professional.`,
        },
        { role: "user", content: campaignPrompts[campaign_type] },
      ],
      max_tokens: 200,
      temperature: 0.6,
    });

    const message = completion.choices[0].message.content ?? "";

    // Simulate scheduling (in production: queue in Bull/Redis, trigger via Twilio)
    const scheduledAt = addHours(new Date(), 1).toISOString();

    return NextResponse.json({
      campaign_id: `camp_${Date.now()}`,
      patient_id,
      patient_name,
      campaign_type,
      language,
      message,
      scheduled_at: scheduledAt,
      status: "scheduled",
      appointment: upcoming[0] ?? null,
    });
  } catch (err) {
    console.error("[Campaign] Error:", err);
    return NextResponse.json({ error: "Campaign generation failed" }, { status: 500 });
  }
}

// GET – list campaign types
export async function GET() {
  return NextResponse.json({
    campaign_types: [
      { type: "reminder", description: "Appointment reminder 24h before" },
      { type: "followup", description: "Post-visit follow-up check" },
      { type: "vaccination", description: "Vaccination schedule reminder" },
    ],
    note: "In production, integrate with Twilio/Exotel to trigger real voice calls.",
  });
}
