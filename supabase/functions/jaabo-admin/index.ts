// Jaabo Express demo – passcode-protected endpoint for the submissions page.
import postgres from "npm:postgres@3.4.4";
import { createClient } from "npm:@supabase/supabase-js@2";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1 });
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const BUCKET = "jaabo-driver-docs";
const STATUSES = ["new", "review", "approved", "rejected"];

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

async function sha256(s: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const { passcode, action, id, status } = await req.json();
    const [row] = await sql`select value from jaabo.settings where key = 'admin_passcode_sha256'`;
    if (!row || typeof passcode !== "string" || (await sha256(passcode.trim().toUpperCase())) !== row.value) {
      await new Promise((r) => setTimeout(r, 800)); // slow down guessing
      return json({ error: "Wrong passcode" }, 401);
    }

    switch (action) {
      case "login":
        return json({ ok: true });

      case "list": {
        const apps = await sql`
          select id, ref, status, first_name, last_name, email, phone, position, created_at,
                 data->>'cdlClass' as cdl_class, data->>'cdlState' as cdl_state, data->>'experience' as experience,
                 data->>'medExp' as med_exp, data->>'city' as city, data->>'state' as state, data->>'cdlExp' as cdl_exp
          from jaabo.applications order by created_at desc limit 500`;
        const quotes = await sql`select id, data, created_at from jaabo.quotes order by created_at desc limit 500`;
        return json({ apps, quotes });
      }

      case "get": {
        const [app] = await sql`select * from jaabo.applications where id = ${id}`;
        if (!app) return json({ error: "Not found" }, 404);
        const docs = app.docs || {};
        for (const k of Object.keys(docs)) {
          const { data } = await sb.storage.from(BUCKET).createSignedUrl(docs[k].path, 3600);
          docs[k].url = data?.signedUrl || null;
        }
        return json({ app: { ...app, docs } });
      }

      case "status": {
        if (!STATUSES.includes(status)) return json({ error: "Bad status" }, 400);
        await sql`update jaabo.applications set status = ${status} where id = ${id}`;
        return json({ ok: true });
      }

      case "delete": {
        const [app] = await sql`select docs from jaabo.applications where id = ${id}`;
        if (app) {
          const paths = Object.values(app.docs || {}).map((d: any) => d.path).filter(Boolean);
          if (paths.length) await sb.storage.from(BUCKET).remove(paths);
          await sql`delete from jaabo.applications where id = ${id}`;
        }
        return json({ ok: true });
      }

      case "deleteQuote":
        await sql`delete from jaabo.quotes where id = ${id}`;
        return json({ ok: true });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "Server error" }, 500);
  }
});
