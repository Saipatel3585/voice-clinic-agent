// src/app/api/appointments/route.ts
import { NextRequest, NextResponse } from "next/server";
import {
  getAppointmentsByPatient,
  cancelAppointment,
  rescheduleAppointment,
  DOCTORS,
} from "@/lib/db";

export async function GET(req: NextRequest) {
  const patient_id = req.nextUrl.searchParams.get("patient_id");
  if (!patient_id) {
    // Return all doctors for the demo
    return NextResponse.json({ doctors: DOCTORS });
  }
  const appointments = await getAppointmentsByPatient(patient_id);
  return NextResponse.json({ appointments });
}

export async function PATCH(req: NextRequest) {
  const { appointment_id, action, new_time } = await req.json() as {
    appointment_id: string;
    action: "cancel" | "reschedule";
    new_time?: string;
  };

  if (action === "cancel") {
    const result = await cancelAppointment(appointment_id);
    return NextResponse.json(result ?? { error: "Not found" });
  }
  if (action === "reschedule" && new_time) {
    const result = await rescheduleAppointment(appointment_id, new_time);
    return NextResponse.json(result ?? { error: "Not found" });
  }
  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}
