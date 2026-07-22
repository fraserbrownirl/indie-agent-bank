import { createClient } from "@/lib/supabase/server";
import { z } from "zod";

const CreatePayeeSchema = z.object({
  name: z.string().min(1, "Name is required"),
  account_number: z.string().min(1, "Account number is required"),
  routing_number: z
    .string()
    .regex(/^\d{9}$/, "Routing number must be exactly 9 digits"),
  account_type: z.enum(["checking", "savings"]).optional().default("checking"),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 422 });
  }

  const parsed = CreatePayeeSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues }, { status: 422 });
  }

  const d = parsed.data;

  const { data: payee, error } = await supabase
    .from("payees")
    .insert({
      owner_id: user.id,
      name: d.name,
      account_number: d.account_number,
      routing_number: d.routing_number,
      account_type: d.account_type,
    })
    .select()
    .single();

  if (error || !payee) {
    return Response.json(
      { error: error?.message ?? "Failed to create payee" },
      { status: 500 },
    );
  }

  return Response.json({ payee }, { status: 201 });
}
