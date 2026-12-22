/*
 * FixKar Supabase client  (Phase 1)
 * Creates ONE reusable client for the whole site: window.FixKarSupabase.client
 * If config is missing or unsafe, the site keeps working in demo mode
 * (localStorage) and FixKarSupabase.isReady stays false.
 */
(function () {
  "use strict";

  const cfg = window.FIXKAR_CONFIG || {};
  const url = String(cfg.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = String(cfg.SUPABASE_PUBLISHABLE_KEY || "").trim();

  // Safety check: a legacy JWT key whose payload says role=service_role must never run in a browser.
  function isSecretKey(k) {
    if (/^sb_secret_/.test(k)) return true;
    try {
      const payload = JSON.parse(atob(k.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
      return payload.role === "service_role";
    } catch { return false; }
  }

  const state = { isReady: false, client: null, reason: "" };

  if (!url || !key || /YOUR_/.test(url + key)) {
    state.reason = "Supabase is not configured yet. Add your URL and publishable key in config.js. Demo mode (localStorage) is active.";
  } else if (!/^https:\/\/.+\.supabase\.co$/.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(url)) {
    state.reason = "SUPABASE_URL does not look like https://<project>.supabase.co.";
  } else if (isSecretKey(key)) {
    state.reason = "A secret/service_role key was found in config.js. Remove it and use the PUBLISHABLE key instead.";
  } else if (!window.supabase || typeof window.supabase.createClient !== "function") {
    state.reason = "The Supabase library did not load (network or ad-blocker). Demo mode is active.";
  } else {
    try {
      state.client = window.supabase.createClient(url, key, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
      });
      state.isReady = true;
    } catch (err) {
      state.reason = "Could not create the Supabase client: " + err.message;
    }
  }
  if (!state.isReady) console.warn("[FixKar] " + state.reason);

  // Checks that the project URL and key are valid and reachable.
  async function testConnection() {
    if (!state.isReady) return { ok: false, message: state.reason };
    try {
      const res = await fetch(url + "/auth/v1/health", { headers: { apikey: key } });
      if (!res.ok) return { ok: false, message: "Supabase answered HTTP " + res.status + ". Check your URL and key." };
      const { data, error } = await state.client.auth.getSession();
      if (error) throw error;
      return { ok: true, message: "Connected to Supabase. Signed in: " + (data.session ? "yes" : "no (expected for now)") };
    } catch (err) {
      return { ok: false, message: "Could not reach Supabase: " + err.message };
    }
  }

  window.FixKarSupabase = Object.freeze({
    get isReady() { return state.isReady; },
    get client() { return state.client; },
    get reason() { return state.reason; },
    testConnection
  });
})();
