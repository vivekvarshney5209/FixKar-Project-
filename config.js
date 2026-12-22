/*
 * FixKar public configuration  (Phase 1)
 * ---------------------------------------------------------------
 * Paste your Supabase PROJECT URL and PUBLISHABLE key below.
 * Find both in: Supabase Dashboard > Project Settings > API Keys.
 *
 * These two values are PUBLIC by design: they ship to every visitor's
 * browser. Real protection comes from Row Level Security (Phase 8).
 *
 * NEVER paste a "secret" key or a "service_role" key in this file.
 * supabase-client.js will refuse to start if it detects one.
 */
window.FIXKAR_CONFIG = {
  // true  = customers must log in before booking (recommended).
  // false = open demo mode without login (only for presentations without Supabase).
  REQUIRE_LOGIN: true,
  // "local" = instant rule-based helper (works now, no setup).
  // "ai"    = Claude-powered replies for logged-in users; needs the Edge Function in
  //           supabase/functions/fixkar-assistant deployed. Falls back to "local" if it fails.
  ASSISTANT_MODE: "local",
  SUPABASE_URL: "https://ruaeleppfvqncpbipqji.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_p6XWWN5GcEsA5grQ8VGZcQ_J5ePFeVM"
};
