import { createClient } from "@/lib/supabase/server";
import { z } from "zod";

const ManagePayeeSchema = z.object({
  payee_id: z.string().uuid(),
  action: z.enum(["add", "remove"]),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: agentId } = await params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 422 });
  }

  const parsed = ManagePayeeSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues }, { status: 422 });
  }

  const { payee_id, action } = parsed.data;

  if (action === "add") {
    const { error } = await supabase
      .from("agent_payees")
      .insert({ agent_id: agentId, payee_id });

    if (error) {
      // Ignore unique constraint violations (already added)
      if (!error.message.includes("duplicate")) {
        return Response.json({ error: error.message }, { status: 500 });
      }
    }
  } else {
    const { error } = await supabase
      .from("agent_payees")
      .delete()
      .eq("agent_id", agentId)
      .eq("payee_id", payee_id);

    if (error) {
      return Response.json({ error: error.message }, { status: 500 });
    }
  }

  return Response.json({ ok: true });
}
