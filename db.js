/*
 * FixKar database layer (Supabase). Used when the user is logged in and Supabase is connected.
 * Every call goes through Row Level Security, so users only reach their own rows.
 * The PRICE and the booking STATUS are decided by the database function create_booking,
 * never by this file or by the browser.
 */
(function () {
  "use strict";
  const sb = () => window.FixKarSupabase;
  const client = () => sb().client;
  const available = () => !!(sb() && sb().isReady && window.FixKarAuth && window.FixKarAuth.isLoggedIn());
  const userId = () => (window.FixKarAuth && window.FixKarAuth.userId()) || "";

  // Turn raw Supabase / network errors into one clear Error. The original is logged for developers.
  function explain(err) {
    if (err && err.friendly) return err;
    const raw = err || {};
    const msg = String(raw.message || raw);
    const code = String(raw.code || "");
    console.error("[FixKar] Supabase error:", raw);
    let text;
    if (/failed to fetch|fetch failed|networkerror|load failed|network request failed|econnrefused/i.test(msg)) text = "Could not reach the FixKar server. Check your internet connection and try again.";
    else if (["PGRST202", "PGRST205", "42883", "42P01"].includes(code)) text = "Booking is not available right now because the server setup is incomplete. Please try again later.";
    else if (code === "PGRST301" || code === "PGRST303" || /jwt/i.test(msg)) text = "Your session has expired. Please log out and log in again.";
    else if (code === "42501") text = "You do not have permission to do that. Please log in again.";
    else if (code === "P0001") text = msg;                       // readable messages raised by our own database functions
    else if (code === "23505") text = "This already exists.";
    else text = "Something went wrong. Please try again.";
    const e = new Error(text); e.friendly = true; e.code = code; return e;
  }

  // Runs one Supabase call. Supabase returns {data, error}; network failures can also throw.
  async function run(fn) {
    let res;
    try { res = await fn(); } catch (err) { throw explain(err); }
    if (res && res.error) throw explain(res.error);
    return res.data;
  }

  function normalize(b) {
    return { id: b.id, ref: b.ref, service: b.services ? `${b.services.category} – ${b.services.name}` : "Service",
      date: b.scheduled_date, slot: b.slot, urgent: !!b.is_urgent, total: b.estimate_total, status: b.status, worker: null };
  }

  async function listBookings() {
    const rows = await run(() => client().from("bookings")
      .select("id, ref, scheduled_date, slot, is_urgent, estimate_total, status, services(category, name)")
      .order("created_at", { ascending: false }).limit(50));
    const out = rows.map(normalize);
    // Who is coming? Only available after a worker accepts; the database checks that this is the customer's own booking.
    await Promise.all(out.filter(b => ["accepted", "in_progress", "completed"].includes(b.status)).map(async b => {
      try {
        const w = await run(() => client().rpc("get_booking_worker", { p_booking: b.id }));
        if (w && w[0]) b.worker = { name: w[0].full_name || "Your professional", phone: w[0].phone || "", trade: w[0].trade || "" };
      } catch { /* worker details are optional */ }
    }));
    return out;
  }

  // Calls the database function. Only these values are sent: no price, no status, no customer id.
  async function createBooking(i) {
    const data = await run(() => client().rpc("create_booking", {
      p_service: i.serviceId, p_date: i.date, p_slot: i.slot, p_urgent: !!i.urgent,
      p_address: i.address, p_name: i.name, p_phone: i.phone
    }));
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || !row.id) throw explain({ message: "The server did not confirm the booking." });
    const svc = (window.FixKarApp ? window.FixKarApp.services : []).find(s => s.id === i.serviceId);
    return { id: row.id, ref: row.ref, service: svc ? `${svc.cat} – ${svc.name}` : "Service", date: row.scheduled_date,
      slot: row.slot, urgent: !!row.is_urgent, total: row.estimate_total, status: row.status };
  }

  async function cancelBooking(id) { await run(() => client().rpc("cancel_booking", { p_id: id })); }

  async function listReviews() {
    const rows = await run(() => client().from("reviews").select("booking_id, rating, comment, bookings(ref)").order("created_at", { ascending: false }));
    return rows.map(r => ({ bookingId: r.booking_id, ref: r.bookings ? r.bookings.ref : "", stars: r.rating, text: r.comment || "" }));
  }

  // customer_id and worker_id are filled in by the database, not sent from the browser
  async function createReview(i) {
    await run(() => client().from("reviews").insert({ booking_id: i.bookingId, rating: i.stars, comment: i.text }));
  }

  // Saved details, so customers do not retype them. Both return "" / null when nothing is saved.
  async function getProfile() {
    return run(() => client().from("profiles").select("full_name, phone").eq("id", userId()).maybeSingle());
  }
  async function getDefaultAddress() {
    const rows = await run(() => client().from("addresses").select("line1, area, city, pincode")
      .order("is_default", { ascending: false }).order("created_at", { ascending: false }).limit(1));
    const a = rows && rows[0];
    return a ? [a.line1, a.area, [a.city, a.pincode].filter(Boolean).join(" ")].filter(Boolean).join(", ") : "";
  }

  window.FixKarDB = Object.freeze({ available, listBookings, createBooking, cancelBooking, listReviews, createReview, getProfile, getDefaultAddress });
})();
