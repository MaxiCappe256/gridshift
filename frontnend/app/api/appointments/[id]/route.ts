import { withAdmin } from "@/modules/auth/session";
import { readBody } from "@/modules/http";
import { appointmentId, deleteAppointment, findAppointment, updateAppointment,
  updateAppointmentSchema } from "@/modules/appointments/service";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export function GET(request: Request, context: Context) {
  return withAdmin(request, async () => Response.json(
    await findAppointment(appointmentId((await context.params).id)),
    { headers: { "Cache-Control": "no-store" } },
  ));
}

export function PATCH(request: Request, context: Context) {
  return withAdmin(request, async () => {
    const id = appointmentId((await context.params).id);
    const data = await readBody(request, updateAppointmentSchema);
    return Response.json(await updateAppointment(id, data), { headers: { "Cache-Control": "no-store" } });
  });
}

export function DELETE(request: Request, context: Context) {
  return withAdmin(request, async () => new Response(
    await deleteAppointment(appointmentId((await context.params).id)),
    { headers: { "Cache-Control": "no-store" } },
  ));
}
