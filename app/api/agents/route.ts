import { createClient } from "@/lib/supabase/server";
import { generateAgentKey } from "@/lib/agent-keys";
import { z } from "zod";

const CreateAgentSchema = z.object({
  name: z.string().min(1, "Name is required"),
  description: z.string().optional(),
  monthly_budget_cents: z.number().int().min(0),
  per_tx_cap_cents: z.number().int().min(0),
  auto_approve_threshold_cents: z.number().int().min(0),
  allowlist_only: z.boolean().optional().default(true),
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

  const parsed = CreateAgentSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues }, { status: 422 });
  }

  const { key, hash, prefix } = generateAgentKey();
  const d = parsed.data;

  const { data: agent, error } = await supabase
    .from("agents")
    .insert({
      owner_id: user.id,
      name: d.name,
      description: d.description ?? null,
      monthly_budget_cents: d.monthly_budget_cents,
      per_tx_cap_cents: d.per_tx_cap_cents,
      auto_approve_threshold_cents: d.auto_approve_threshold_cents,
      allowlist_only: d.allowlist_only,
      api_key_hash: hash,
      api_key_prefix: prefix,
    })
    .select()
    .single();

  if (error || !agent) {
    return Response.json(
      { error: error?.message ?? "Failed to create agent" },
      { status: 500 },
    );
  }

  return Response.json({ agent, api_key: key }, { status: 201 });
}
