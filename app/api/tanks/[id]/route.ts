import { isAdminRequest } from "@/lib/auth";
import { deleteTank, updateTank } from "@/lib/fleet-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };

async function tankId(context: { params: Promise<{ id: string }> }): Promise<string> {
  const params = await context.params;
  return params.id;
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isAdminRequest(request)) {
    return Response.json({ error: "Admin sign-in required." }, { status: 401, headers: noStore });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400, headers: noStore });
  }
  const result = await updateTank(await tankId(context), body);
  if (!result.ok) {
    return Response.json({ error: result.error }, { status: result.status, headers: noStore });
  }
  if (result.tank) {
    console.info("Tank updated.", {
      id: result.tank.id,
      name: result.tank.name,
      type: result.tank.type,
      factor: result.tank.factor,
    });
  }
  return Response.json({ tank: result.tank, tanks: result.tanks }, { headers: noStore });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isAdminRequest(request)) {
    return Response.json({ error: "Admin sign-in required." }, { status: 401, headers: noStore });
  }
  const result = await deleteTank(await tankId(context));
  if (!result.ok) {
    return Response.json({ error: result.error }, { status: result.status, headers: noStore });
  }
  return Response.json({ tanks: result.tanks }, { headers: noStore });
}
