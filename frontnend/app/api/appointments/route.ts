import { withAdmin } from "@/modules/auth/session";
import { readBody } from "@/modules/http";
import { createAppointment, createAppointmentSchema, listAppointments } from "@/modules/appointments/service";

export const runtime = "nodejs";

export function GET(request: Request) {
  return withAdmin(request, async () => Response.json(await listAppointments(), {
    headers: { "Cache-Control": "no-store" },
  }));
}

export function POST(request: Request) {
  return withAdmin(request, async () => Response.json(
    await createAppointment(await readBody(request, createAppointmentSchema)),
    { status: 201, headers: { "Cache-Control": "no-store" } },
  ));
}
