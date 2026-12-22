// Supabase Edge Function: fixkar-assistant
// Receives chat messages from the FixKar site and asks Claude for a reply.
// The Anthropic API key lives ONLY here, as a Supabase secret. It never reaches the browser.
//
// Setup (run on your computer, inside your Supabase CLI project):
//   supabase secrets set ANTHROPIC_API_KEY=sk-ant-...   ALLOWED_ORIGIN=https://your-site.netlify.app
//   supabase functions deploy fixkar-assistant
// If the gateway answers 401 even for logged-in users, deploy with --no-verify-jwt:
// this function already checks the user itself below.
import { createClient } from "npm:@supabase/supabase-js@2";

const MODEL = Deno.env.get("ANTHROPIC_MODEL") ?? "claude-sonnet-5-5";
const CORS = {
  "Access-Control-Allow-Origin": Deno.env.get("ALLOWED_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// Catalogue kept on the server so users cannot change prices the assistant quotes (move to the DB later).
const SERVICES = [
  ["plumber-tap", "Plumber", "Tap & leak repair", 250], ["plumber-drain", "Plumber", "Drain unblocking", 399],
  ["elec-wiring", "Electrician", "Wiring & switch repair", 299], ["elec-fan", "Electrician", "Fan & light fitting", 199],
  ["mason-wall", "Mason", "Wall crack & plaster repair", 599], ["mason-tile", "Mason", "Tile fixing", 499],
];
const catalogue = SERVICES.map(([id, c, n, p]) => `- ${id}: ${c}, ${n}, sample rate Rs ${p}`).join("\n");

const SYSTEM = `You are the FixKar assistant on a home-services website (plumber, electrician, mason).
Help the customer pick a service, understand the sample price, and start a booking.
Services (sample prices, in rupees):
${catalogue}
Visit & inspection fee: Rs 199. Urgent slot: +Rs 150. Estimate = visit fee + service rate (+ urgent).
Rules:
- This is a prototype: prices are samples, there is no online payment, no real live tracking and no real worker verification yet. Never claim otherwise.
- The 30-minute response is a target, not a guarantee. Never promise arrival times or final prices.
- You cannot create bookings yourself. To suggest a service, end your reply with [[service:ID]] using an id above (max 2).
- If someone describes gas smell, sparks, smoke, fire or an electric shock, tell them to stay safe, switch off the supply only if safe, and call 112 first.
- Only discuss FixKar and home repairs. Never ask for passwords, OTPs or payment details.
- Reply in the user's language (English or Hindi), in under 80 words.`;

const hits = new Map<string, number[]>();   // best-effort rate limit (per running instance only)

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  // 1. Only logged-in users may use the assistant
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!);
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data.user) return json({ error: "Please log in." }, 401);

  // 2. Basic rate limit: 20 messages per 10 minutes per user
  const now = Date.now();
  const recent = (hits.get(data.user.id) ?? []).filter((t) => now - t < 600_000);
  if (recent.length >= 20) return json({ error: "Too many messages. Please wait a few minutes." }, 429);
  hits.set(data.user.id, [...recent, now]);

  // 3. Validate the input (never trust the browser)
  let body: { messages?: unknown };
  try { body = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
  const messages = (Array.isArray(body.messages) ? body.messages : []).slice(-8)
    .filter((m: any) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map((m: any) => ({ role: m.role, content: m.content.trim().slice(0, 500) }))
    .filter((m: any) => m.content);
  if (!messages.length || messages[messages.length - 1].role !== "user") return json({ error: "Bad request" }, 400);

  // 4. Ask Claude
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": Deno.env.get("ANTHROPIC_API_KEY")!, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: MODEL, max_tokens: 400, system: SYSTEM, messages }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) { console.error("Anthropic error", res.status); return json({ error: "Assistant unavailable" }, 502); }
    const out = await res.json();
    const reply = (out.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n").trim();
    return json({ reply });
  } catch (e) {
    console.error("Assistant failure", e);
    return json({ error: "Assistant unavailable" }, 502);
  }
});
