import { createClient } from "@/lib/supabase/server";
import { generateAgentKey } from "@/lib/agent-keys";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  const { key, hash, prefix } = generateAgentKey();

  const { data: agent, error } = await supabase
    .from("agents")
    .update({ api_key_hash: hash, api_key_prefix: prefix })
    .eq("id", id)
    .select()
    .single();

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
  if (!agent) {
    return Response.json({ error: "Agent not found" }, { status: 404 });
  }

  return Response.json({ agent, api_key: key });
}
