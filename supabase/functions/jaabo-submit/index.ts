// Jaabo Express demo – public endpoint that receives driver applications and quote requests.
// Data goes to the private `jaabo` schema; files to the private `jaabo-driver-docs` bucket.
import postgres from "npm:postgres@3.4.4";
import { createClient } from "npm:@supabase/supabase-js@2";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1 });
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const BUCKET = "jaabo-driver-docs";
const DOC_KEYS = ["cdlFront", "cdlBack", "medCard", "ssnCard", "mvr", "other"];
const MIME = /^(image\/(jpeg|png|webp|heic)|application\/pdf)$/;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const str = (v: unknown, max = 500) => (typeof v === "string" ? v.slice(0, max) : "");
const safeName = (n: string) => n.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const form = await req.formData();
    const kind = form.get("kind");
    let payload: Record<string, unknown>;
    try { payload = JSON.parse(String(form.get("payload") || "{}")); } catch { return json({ error: "Bad payload" }, 400); }
    if (JSON.stringify(payload).length > 100_000) return json({ error: "Payload too large" }, 413);

    if (kind === "quote") {
      if (!str(payload.company) || !str(payload.email)) return json({ error: "Missing fields" }, 400);
      await sql`insert into jaabo.quotes (data) values (${sql.json(payload)})`;
      return json({ ok: true });
    }

    if (kind !== "application") return json({ error: "Unknown kind" }, 400);
    const required = ["firstName", "lastName", "email", "phone", "cdlNumber", "sigName"];
    if (required.some((k) => !str(payload[k]))) return json({ error: "Missing required fields" }, 400);

    const id = crypto.randomUUID();
    const ref = "JE-" + Date.now().toString(36).toUpperCase().slice(-6);
    const docs: Record<string, unknown> = {};

    for (const key of DOC_KEYS) {
      const f = form.get(key);
      if (!(f instanceof File)) continue;
      if (f.size > 10 * 1024 * 1024 || !MIME.test(f.type)) return json({ error: `Invalid file for ${key}` }, 400);
      const path = `${id}/${key}-${safeName(f.name)}`;
      const { error } = await sb.storage.from(BUCKET).upload(path, f, { contentType: f.type, upsert: false });
      if (error) throw error;
      docs[key] = { name: f.name, type: f.type, size: f.size, path };
    }
    for (const k of ["cdlFront", "cdlBack", "medCard"]) if (!docs[k]) return json({ error: `Missing ${k}` }, 400);

    const signature = str(form.get("signature"), 300_000);
    await sql`
      insert into jaabo.applications (id, ref, first_name, last_name, email, phone, position, data, docs, signature)
      values (${id}, ${ref}, ${str(payload.firstName, 100)}, ${str(payload.lastName, 100)}, ${str(payload.email, 200)},
              ${str(payload.phone, 40)}, ${str(payload.position, 100)}, ${sql.json(payload)}, ${sql.json(docs)}, ${signature})`;

    return json({ ok: true, ref });
  } catch (e) {
    console.error(e);
    return json({ error: "Server error, please try again." }, 500);
  }
});
