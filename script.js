"use strict";

/* ===== Sample data (prototype only) ===== */
const SERVICES = [
  { id: "plumber-tap", cat: "Plumber", name: "Tap & leak repair", base: 250, tags: "tap leak pipe drip washer" },
  { id: "plumber-drain", cat: "Plumber", name: "Drain unblocking", base: 399, tags: "drain blocked clog sink toilet" },
  { id: "elec-wiring", cat: "Electrician", name: "Wiring & switch repair", base: 299, tags: "wiring switch socket short circuit" },
  { id: "elec-fan", cat: "Electrician", name: "Fan & light fitting", base: 199, tags: "fan light bulb fitting ceiling" },
  { id: "mason-wall", cat: "Mason", name: "Wall crack & plaster repair", base: 599, tags: "wall crack plaster seepage" },
  { id: "mason-tile", cat: "Mason", name: "Tile fixing", base: 499, tags: "tile floor bathroom grout" }
];
const VISIT_FEE = 199, URGENT_FEE = 150;
const TESTIMONIALS = [
  { text: "Sample: The estimate matched the final bill, which made booking easy.", who: "Sample customer, Agra" },
  { text: "Sample: Booking an electrician took under two minutes.", who: "Sample customer, Lucknow" },
  { text: "Sample: Clear slots and a clear price. I'd use it again.", who: "Sample customer, Jaipur" }
];
const FAQS = [
  ["Is FixKar live?", "No. This is a hackathon prototype. Bookings are saved only in your browser."],
  ["How is the price decided?", "Visit fee plus the service's sample rate, plus an urgent fee if selected. The professional confirms the final price on site."],
  ["Can I track my worker?", "After you book, FixKar assigns a verified professional. When they accept, their name and phone show in your booking history."],
  ["How do I pay?", "There is no online payment in this prototype."],
  ["Are workers really verified?", "The verification process is planned. No real verification happens in this demo."]
];

/* ===== Hindi / English text (key elements only) ===== */
const I18N = {
  en: { nav_services: "Services", nav_how: "How it works", nav_plan: "Plan", nav_book: "Book now",
    hero_title: "Trusted Home Services. Transparent Pricing. Faster Help.",
    hero_sub: "Book a plumber, electrician or mason with an upfront price estimate before anyone arrives.",
    sec_services: "Popular services", sec_how: "How FixKar works", sec_why: "Why choose FixKar", sec_reviews: "Customer testimonials" },
  hi: { nav_services: "सेवाएँ", nav_how: "कैसे काम करता है", nav_plan: "प्लान", nav_book: "अभी बुक करें",
    hero_title: "भरोसेमंद होम सर्विस। साफ़ कीमत। तेज़ मदद।",
    hero_sub: "प्लंबर, इलेक्ट्रीशियन या राजमिस्त्री बुक करें, आने से पहले कीमत का अनुमान देखें।",
    sec_services: "लोकप्रिय सेवाएँ", sec_how: "FixKar कैसे काम करता है", sec_why: "FixKar क्यों चुनें", sec_reviews: "ग्राहकों की राय" }
};

/* ===== Helpers ===== */
const $ = (s, r = document) => r.querySelector(s);
const state = { lang: "en", category: "All", query: "", pendingService: null };

/* ===== Login gate =====
   NOTE: this protects the user experience only. Real enforcement happens in the database
   (Row Level Security, Phase 2/8), because anyone can edit JavaScript in their own browser. */
const loginRequired = () => !(window.FIXKAR_CONFIG && window.FIXKAR_CONFIG.REQUIRE_LOGIN === false);
const isLoggedIn = () => !!(window.FixKarAuth && window.FixKarAuth.isLoggedIn());
const isWorker = () => !!(window.FixKarAuth && window.FixKarAuth.role() === "worker");
const canBook = () => !loginRequired() || isLoggedIn();
// True when the customer is logged in AND Supabase is connected: real bookings are saved in the database
const useDb = () => !!(window.FixKarDB && window.FixKarDB.available());
// Saved demo data is kept per account, so two people on one browser never see each other's bookings
function userKey(base) { return base + ":" + ((window.FixKarAuth && window.FixKarAuth.userId()) || "guest"); }
// Returns true if allowed; otherwise opens the login dialog with a hint
function authGate(message) {
  if (isWorker()) { toast("Worker accounts take jobs in the worker portal.", true); showPortal("worker"); return false; }
  if (canBook()) return true;
  if (window.FixKarAuth) window.FixKarAuth.promptLogin(message); else toast("Please log in to continue.", true);
  return false;
}
function updateGate() {
  const worker = isWorker();
  const open = canBook() && !worker;
  $("#bookGate").hidden = open || worker;
  $("#bookAsWorker").hidden = !worker;
  document.querySelectorAll("[data-gated]").forEach(el => { el.inert = !open; el.classList.toggle("is-locked", !open); });
}
function onAuthChange(e) {
  updateGate(); renderWorker();
  // Reload the customer's data only when they log in or out (not on silent token refreshes)
  if (["INITIAL", "INITIAL_SESSION", "SIGNED_IN", "SIGNED_OUT", "USER_UPDATED"].includes(e.detail.event)) { renderHistory(); prefillSaved(); }
  const justIn = e.detail.event === "SIGNED_IN" || e.detail.event === "INITIAL" || e.detail.event === "INITIAL_SESSION";
  if (justIn && e.detail.role === "worker") showPortal("worker");
  if (e.detail.signedIn && e.detail.role !== "worker" && state.pendingService) { const id = state.pendingService; state.pendingService = null; pickService(id); }
}
document.addEventListener("fixkar:auth", onAuthChange);

// Safe localStorage wrappers (storage can be blocked or full)
const store = {
  get(key) {
    // Always return an array of objects, even if stored data is corrupted or tampered with
    try {
      const data = JSON.parse(localStorage.getItem(key));
      return Array.isArray(data) ? data.filter(x => x && typeof x === "object") : [];
    } catch { return []; }
  },
  set(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch { toast("Could not save data in this browser.", true); return false; } }
};
const rupee = n => "₹" + n;
// Local calendar date as YYYY-MM-DD (toISOString() uses UTC and gives yesterday in India after midnight)
const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const SLOT_END_HOUR = { "9 AM – 12 PM": 12, "12 PM – 3 PM": 15, "3 PM – 6 PM": 18 };
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let toastTimer;
function toast(msg, isError = false) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.toggle("error", isError);
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3200);
}

/* ===== Theme, language, mobile menu ===== */
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem("fixkar-theme", theme); } catch { /* ignore */ }
}
function setLang(lang) {
  state.lang = lang;
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i18n]").forEach(el => {
    const txt = I18N[lang][el.dataset.i18n];
    if (txt) el.textContent = txt;
  });
  $("#langBtn").textContent = lang === "en" ? "हि" : "EN";
  try { localStorage.setItem("fixkar-lang", lang); } catch { /* ignore */ }
}
function initChrome() {
  let saved = "light";
  try { saved = localStorage.getItem("fixkar-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"); } catch { /* ignore */ }
  setTheme(saved);
  try { if (localStorage.getItem("fixkar-lang") === "hi") setLang("hi"); } catch { /* ignore */ }
  $("#themeBtn").addEventListener("click", () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"));
  $("#langBtn").addEventListener("click", () => setLang(state.lang === "en" ? "hi" : "en"));
  const burger = $("#burger"), menu = $("#menu");
  burger.addEventListener("click", () => {
    const open = menu.classList.toggle("open");
    burger.setAttribute("aria-expanded", open);
  });
  menu.addEventListener("click", e => { if (e.target.closest("a")) { menu.classList.remove("open"); burger.setAttribute("aria-expanded", "false"); } });
}

/* ===== Services: render, filter, search, select ===== */
function renderChips() {
  const cats = ["All", ...new Set(SERVICES.map(s => s.cat))];
  $("#chips").innerHTML = cats.map(c => `<button type="button" class="chip" data-cat="${c}" aria-pressed="${c === state.category}">${c}</button>`).join("");
}
function renderServices() {
  const q = state.query.trim().toLowerCase();
  const list = SERVICES.filter(s => (state.category === "All" || s.cat === state.category) &&
    (!q || `${s.cat} ${s.name} ${s.tags}`.toLowerCase().includes(q)));
  const selected = $("#fService").value;
  $("#serviceGrid").innerHTML = list.map(s => `
    <article class="card card--service ${s.id === selected ? "is-selected" : ""}" data-pick="${s.id}">
      <span class="card__tag">${s.cat}</span><h3>${s.name}</h3>
      <span class="card__price">From ${rupee(s.base)}</span>
      <button type="button" class="btn btn--small">Select &amp; book</button>
    </article>`).join("");
  $("#emptyMsg").hidden = list.length > 0;
}
function pickService(id) {
  if (!authGate("Log in to book this service.")) { state.pendingService = id; return; }
  $("#fService").value = id;
  updateEstimate();
  renderServices();
  $("#book").scrollIntoView({ behavior: "smooth" });
  $("#fName").focus({ preventScroll: true });
}
function initServices() {
  $("#fService").innerHTML = `<option value="">Select a service</option>` +
    SERVICES.map(s => `<option value="${s.id}">${s.cat} – ${s.name}</option>`).join("");
  renderChips(); renderServices();
  $("#chips").addEventListener("click", e => {
    const b = e.target.closest("[data-cat]"); if (!b) return;
    state.category = b.dataset.cat; renderChips(); renderServices();
  });
  $("#serviceGrid").addEventListener("click", e => {
    const b = e.target.closest("[data-pick]"); if (b) pickService(b.dataset.pick);
  });
  $("#searchInput").addEventListener("input", e => { state.query = e.target.value; renderServices(); });
  $("#searchForm").addEventListener("submit", e => {
    e.preventDefault();
    state.category = "All"; renderChips(); renderServices();
    $("#services").scrollIntoView({ behavior: "smooth" });
    if (!$("#serviceGrid").children.length) toast("No matching service found.", true);
  });
}

/* ===== Price estimate ===== */
function calcEstimate() {
  const s = SERVICES.find(x => x.id === $("#fService").value);
  if (!s) return { lines: [], total: 0 };
  const lines = [["Visit & inspection", VISIT_FEE], [s.name, s.base]];
  if ($("#fUrgent").checked) lines.push(["Urgent slot", URGENT_FEE]);
  return { lines, total: lines.reduce((a, l) => a + l[1], 0) };
}
function updateEstimate() {
  const { lines, total } = calcEstimate();
  $("#estTotal").textContent = rupee(total);
  $("#estList").innerHTML = lines.length ? lines.map(l => `<li><span>${l[0]}</span><b>${rupee(l[1])}</b></li>`).join("")
    : "<li><span>Select a service to see the estimate.</span></li>";
}

/* ===== Booking form with validation ===== */
function setError(field, id, msg) {
  $("#" + id).textContent = msg;
  $("#" + field).closest(".field").classList.toggle("invalid", !!msg);
  return !msg;
}
function validateBooking() {
  const today = localDate();
  const slotOver = $("#fDate").value === today && (SLOT_END_HOUR[$("#fSlot").value] || 24) <= new Date().getHours();
  const checks = [
    setError("fService", "eService", $("#fService").value ? "" : "Choose a service."),
    setError("fName", "eName", /^[\p{L}][\p{L} .'-]+$/u.test($("#fName").value.trim()) ? "" : "Enter your name using letters only."),
    setError("fPhone", "ePhone", /^[6-9]\d{9}$/.test($("#fPhone").value.trim()) ? "" : "Enter a valid 10-digit Indian mobile number."),
    setError("fAddress", "eAddress", $("#fAddress").value.trim().length >= 8 ? "" : "Enter a fuller address (area and city)."),
    setError("fDate", "eDate", $("#fDate").value >= today && $("#fDate").value ? "" : "Pick today or a future date."),
    setError("fSlot", "eSlot", slotOver ? "This slot has already passed. Pick a later slot or date." : "")
  ];
  return checks.every(Boolean);
}
/* ===== Confirm Booking (saved in Supabase) ===== */
let bookingInFlight = false;       // true while a booking is being sent: blocks double clicks and double Enter presses
let reviewInFlight = false;

// Shows a loading state on a button: disabled, spinner, temporary label
function setBusy(btn, busy, busyText) {
  if (!btn.dataset.label) btn.dataset.label = btn.textContent;
  btn.disabled = busy;
  btn.classList.toggle("is-loading", busy);
  btn.setAttribute("aria-busy", String(busy));
  btn.textContent = busy ? busyText : btn.dataset.label;
}

async function submitBooking(e) {
  e.preventDefault();
  if (bookingInFlight) return;                                            // already sending: ignore the second click
  if (!authGate("Log in to confirm your booking.")) return;
  if (!useDb()) {                                                         // real bookings need a logged-in, connected account
    if (window.FixKarAuth) window.FixKarAuth.promptLogin("Log in to confirm your booking."); else toast("Please log in to book.", true);
    return;
  }
  if (!validateBooking()) { toast("Please fix the highlighted fields.", true); return; }
  const form = e.currentTarget, btn = form.querySelector('[type="submit"]');
  const s = SERVICES.find(x => x.id === $("#fService").value);
  const input = { serviceId: s.id, name: $("#fName").value.trim(), phone: $("#fPhone").value.trim(), address: $("#fAddress").value.trim(),
    date: $("#fDate").value, slot: $("#fSlot").value, urgent: $("#fUrgent").checked };
  bookingInFlight = true; setBusy(btn, true, "Booking…");
  try {
    let booking;
    try {
      booking = await window.FixKarDB.createBooking(input);               // the database sets the price, the customer and the "pending" status
    } catch (err) {
      toast(errorText(err, "Could not save your booking."), true);
      return;
    }
    try {                                                                 // the booking IS saved; a display problem must not look like a failure
      form.reset(); updateEstimate(); renderServices();
      showConfirmation(booking);
      toast("Booking confirmed. Your booking ID is " + booking.ref + ".");
      await renderHistory(); prefillSaved();
    } catch (uiErr) { console.error("[FixKar] booking saved, but the page could not refresh:", uiErr); }
  } finally { bookingInFlight = false; setBusy(btn, false); }
}

function showConfirmation(b) {
  $("#dlgBody").textContent = `${b.service} on ${b.date}, ${b.slot}. Booking ID ${b.ref}. Estimated ${rupee(Number(b.total) || 0)}.`;
  $("#trackMsg").textContent = "Status: Pending. FixKar will assign a verified professional.";
  const note = $("#confirmDlg .note");
  if (note) note.textContent = "Follow the status in your booking history. Your professional's name and phone appear there once they accept.";
  const dlg = $("#confirmDlg");
  if (typeof dlg.showModal === "function") { if (!dlg.open) dlg.showModal(); } else toast("Booking confirmed: " + b.ref);
}

function errorText(err, fallback) {
  if (err && err.code === "23505") return "You have already reviewed this booking.";
  return err && err.message ? err.message : fallback;
}

// Fill name, phone and address from the customer's saved details (only into empty fields)
async function prefillSaved() {
  if (!useDb() || isWorker()) return;
  try {
    const [profile, address] = await Promise.all([window.FixKarDB.getProfile(), window.FixKarDB.getDefaultAddress()]);
    if (profile && profile.full_name && !$("#fName").value) $("#fName").value = profile.full_name;
    if (profile && profile.phone && !$("#fPhone").value) $("#fPhone").value = profile.phone;
    if (address && !$("#fAddress").value) $("#fAddress").value = address;
  } catch (err) { console.warn("[FixKar] could not load saved details:", err && err.message); }
}

/* ===== History & reviews ===== */
const STATUS_TEXT = { pending: "Pending – waiting for assignment", assigned: "Worker assigned – awaiting confirmation", accepted: "Accepted",
  in_progress: "Work in progress", completed: "Completed", cancelled: "Cancelled" };
function jobStatus(b) { return b.status === "accepted" && b.worker ? "Accepted by " + b.worker.name : (STATUS_TEXT[b.status] || b.status || ""); }
const clamp = n => Math.min(5, Math.max(0, Math.round(Number(n)) || 0));

let historySeq = 0;
async function renderHistory() {
  const seq = ++historySeq;
  let bookings = [], reviews = [];
  if (useDb() && !isWorker()) {
    try { [bookings, reviews] = await Promise.all([window.FixKarDB.listBookings(), window.FixKarDB.listReviews()]); }
    catch (err) { toast(errorText(err, "Could not load your bookings."), true); }
  }
  if (seq !== historySeq) return;                                         // a newer refresh is already running
  $("#history").innerHTML = bookings.length ? bookings.map(b => `
    <li><div><b>${esc(b.service)}</b><small>${esc(b.date)} · ${esc(b.slot)}${b.urgent ? " · Urgent" : ""} · ${rupee(Number(b.total) || 0)} · ${esc(b.ref)}</small>
    ${b.worker && ["accepted", "in_progress"].includes(b.status) && b.worker.phone ? `<small>Call ${esc(b.worker.name)} on <a href="tel:${esc(b.worker.phone)}">${esc(b.worker.phone)}</a></small>` : ""}</div>
    <div><span class="status">${esc(jobStatus(b))}</span>
    ${["pending", "assigned", "accepted"].includes(b.status) ? `<button class="btn btn--ghost" type="button" data-cancel="${esc(b.id)}">Cancel</button>` : ""}</div></li>`).join("")
    : `<li>No bookings yet. Choose a service above to start.</li>`;
  const reviewed = new Set(reviews.map(r => r.bookingId));
  const done = bookings.filter(b => b.status === "completed" && !reviewed.has(b.id));
  $("#rBooking").innerHTML = done.length ? done.map(b => `<option value="${esc(b.id)}">${esc(b.ref)} – ${esc(b.service)}</option>`).join("")
    : `<option value="">Available after your professional completes the job</option>`;
  $("#reviews").innerHTML = reviews.map(r => `<li><div><b>${"★".repeat(clamp(r.stars))}${"☆".repeat(5 - clamp(r.stars))}</b> ${esc(r.text)}<small>${esc(r.ref)}</small></div></li>`).join("");
}

async function cancelBooking(id, btn) {
  if (!confirm("Cancel this booking?")) return;
  if (btn) btn.disabled = true;
  try {
    await window.FixKarDB.cancelBooking(id);
    toast("Booking cancelled.");
    await renderHistory();
  } catch (err) { toast(errorText(err, "Could not cancel the booking."), true); if (btn) btn.disabled = false; }
}

async function submitReview(e) {
  e.preventDefault();
  if (reviewInFlight) return;
  if (!authGate("Log in to leave a review.")) return;
  if (!useDb()) { if (window.FixKarAuth) window.FixKarAuth.promptLogin("Log in to leave a review."); return; }
  const booking = $("#rBooking").value, text = $("#rText").value.trim();
  if (!booking) { $("#eReview").textContent = "Complete a booking first."; return; }
  if (text.length < 5) { $("#eReview").textContent = "Write at least 5 characters."; return; }
  $("#eReview").textContent = "";
  const btn = e.currentTarget.querySelector('[type="submit"]');
  reviewInFlight = true; setBusy(btn, true, "Saving…");
  try {
    await window.FixKarDB.createReview({ bookingId: booking, stars: Number($("#rStars").value), text });
    $("#rText").value = ""; toast("Review saved. Thank you!");
    await renderHistory();
  } catch (err) { $("#eReview").textContent = errorText(err, "Could not save your review."); }
  finally { reviewInFlight = false; setBusy(btn, false); }
}

/* ===== FAQ accordion, testimonials, misc ===== */
function initContent() {
  $("#testimonials").innerHTML = TESTIMONIALS.map(t => `<figure class="card quote"><blockquote>${t.text}</blockquote><cite>${t.who}</cite></figure>`).join("");
  $("#faqList").innerHTML = FAQS.map((f, i) => `
    <div class="faq__item"><button class="faq__q" type="button" aria-expanded="false" aria-controls="a${i}">${f[0]}</button>
    <div class="faq__a" id="a${i}" hidden>${f[1]}</div></div>`).join("");
  $("#faqList").addEventListener("click", e => {
    const q = e.target.closest(".faq__q"); if (!q) return;
    const open = q.getAttribute("aria-expanded") === "true";
    q.setAttribute("aria-expanded", !open);
    $("#" + q.getAttribute("aria-controls")).hidden = open;
  });
}

/* ===== Supabase connection check (Phase 1) =====
   Open the site with ?debug=supabase to run it. Normal visitors never see this. */
async function runSupabaseCheck() {
  if (!window.FixKarSupabase) { toast("Supabase files are not loaded.", true); return; }
  const result = await window.FixKarSupabase.testConnection();
  console.log("[FixKar] Supabase check:", result.message);
  toast(result.message, !result.ok);
}

function init() {
  initChrome(); initContent(); initServices();
  $("#fDate").min = localDate();
  $("#fSlot").addEventListener("change", () => setError("fSlot", "eSlot", ""));
  // Keep only digits in the phone field (handles pasted "+91 98..." values)
  $("#fPhone").addEventListener("input", e => { e.target.value = e.target.value.replace(/\D/g, "").replace(/^91(?=\d{10})/, "").slice(0, 10); });
  // Close the mobile menu with Escape or when the window grows to desktop width
  document.addEventListener("keydown", e => { if (e.key === "Escape") { $("#menu").classList.remove("open"); $("#burger").setAttribute("aria-expanded", "false"); } });
  matchMedia("(min-width: 721px)").addEventListener("change", () => { $("#menu").classList.remove("open"); $("#burger").setAttribute("aria-expanded", "false"); });
  // Stop the simulated tracking timer when the dialog closes by any route (Done, Escape)
  $("#confirmDlg").addEventListener("close", () => clearInterval(showConfirmation.timer));
  $("#fService").addEventListener("change", () => { updateEstimate(); renderServices(); });
  $("#fUrgent").addEventListener("change", updateEstimate);
  $("#bookForm").addEventListener("submit", submitBooking);
  $("#reviewForm").addEventListener("submit", submitReview);
  $("#history").addEventListener("click", e => {
    const c = e.target.closest("[data-cancel]");
    if (c) cancelBooking(c.dataset.cancel, c);
  });
  $("#dlgClose").addEventListener("click", () => $("#confirmDlg").close());
  $("#planBtn").addEventListener("click", () => {
    if (!authGate("Log in to join the plan waitlist.")) return;
    const w = store.get(userKey("fixkar-plan")); w.push(new Date().toISOString());
    if (store.set(userKey("fixkar-plan"), w)) toast("Interest saved on this device. No payment taken.");
  });
  $("#clearBtn").addEventListener("click", () => {
    if (!confirm("Clear the maintenance-plan note saved on this device? Job requests are kept.")) return;
    try { localStorage.removeItem(userKey("fixkar-plan")); } catch { /* ignore */ }
    toast("Saved plan note cleared.");
  });
  $("#gateLogin").addEventListener("click", () => authGate("Log in or create an account to book."));
  $("#goWorkerFromBook").addEventListener("click", () => showPortal("worker"));
  $("#portalCustomer").addEventListener("click", () => showPortal("customer"));
  $("#portalWorker").addEventListener("click", () => showPortal("worker"));
  $("#workerLogin").addEventListener("click", () => { if (window.FixKarAuth) window.FixKarAuth.promptLogin("Log in with your worker email and password."); });
  $("#openJobs").addEventListener("click", e => actOnJob(e, "accept"));
  $("#myJobs").addEventListener("click", e => actOnJob(e, "complete"));
  document.addEventListener("fixkar:jobs", () => { renderWorker(); });
  updateEstimate(); renderHistory(); updateGate(); renderWorker();
  if (location.hash === "#worker") showPortal("worker");
  if (new URLSearchParams(location.search).get("debug") === "supabase") runSupabaseCheck();
}

function showPortal(which) {
  const worker = which === "worker";
  state.portal = worker ? "worker" : "customer";
  $("#top").hidden = worker;
  $("#workerApp").hidden = !worker;
  $("#portalCustomer").setAttribute("aria-pressed", String(!worker));
  $("#portalWorker").setAttribute("aria-pressed", String(worker));
  document.title = worker ? "FixKar – Worker portal" : "FixKar – Trusted Home Services";
  if (worker) { renderWorker(); $("#workerTop").scrollIntoView({ behavior: "smooth" }); }
}

function renderWorker() {
  const loggedIn = isLoggedIn();
  const worker = isWorker();
  const profile = window.FixKarAuth ? window.FixKarAuth.profile() : {};
  $("#workerGate").hidden = worker;
  $("#workerDash").hidden = !worker;
  $("#workerLogin").hidden = loggedIn;
  if (!loggedIn) {
    $("#workerGateText").innerHTML = "<b>Log in as a worker.</b> On sign up, choose “Worker — I take jobs” and your trade.";
  } else if (!worker) {
    $("#workerGateText").innerHTML = "<b>This account is a customer account.</b> Log out and sign up again with “Worker — I take jobs” to receive requests.";
  }
  if (!worker || !window.FixKarJobs) return;
  $("#workerMeta").textContent = profile.trade ? profile.name + " · " + profile.trade + ". New requests show up here on their own." : "This worker account has no trade. Sign up again and choose Plumber, Electrician or Mason.";
  const open = window.FixKarJobs.openFor(profile.trade);
  $("#openJobs").innerHTML = open.length ? open.map(b => `
    <li><div><b>${esc(b.service)}</b><small>${esc(b.date)} · ${esc(b.slot)}${b.urgent ? " · Urgent" : ""} · ${rupee(Number(b.total) || 0)} · ${esc(b.id)}</small>
    <small>Customer: ${esc(b.customerName)}. Accept to see the phone number and address.</small></div>
    <div><span class="status">New</span><button class="btn btn--small" type="button" data-accept="${esc(b.id)}">Accept</button></div></li>`).join("")
    : `<li>No new requests for ${esc(profile.trade || "your trade")} right now.</li>`;
  const mine = window.FixKarJobs.forWorker(profile.id);
  $("#myJobs").innerHTML = mine.length ? mine.map(b => `
    <li><div><b>${esc(b.service)}</b><small>${esc(b.date)} · ${esc(b.slot)} · ${rupee(Number(b.total) || 0)} · ${esc(b.id)}</small>
    ${b.status === "cancelled" ? "" : `<small>${esc(b.customerName)} · <a href="tel:${esc(b.phone)}">${esc(b.phone)}</a><br>${esc(b.address)}</small>`}</div>
    <div><span class="status">${esc(jobStatus(b))}</span>
    ${b.status === "accepted" ? `<button class="btn btn--small" type="button" data-done="${esc(b.id)}">Mark done</button>` : ""}</div></li>`).join("")
    : `<li>Jobs you accept will stay here, with the customer's phone number.</li>`;
}

async function actOnJob(e, kind) {
  const btn = e.target.closest(kind === "accept" ? "[data-accept]" : "[data-done]");
  if (!btn || !isWorker()) return;
  const profile = window.FixKarAuth.profile();
  btn.disabled = true;
  try {
    if (kind === "accept") {
      await window.FixKarJobs.accept({ id: btn.dataset.accept, workerId: profile.id, workerName: profile.name, workerPhone: profile.phone, trade: profile.trade });
      toast("Accepted. Call the customer and visit the address.");
    } else {
      await window.FixKarJobs.complete({ id: btn.dataset.done, workerId: profile.id });
      toast("Marked done. The customer can now leave a review.");
    }
  } catch (err) {
    toast(errorText(err, "Could not update the job."), true);
    btn.disabled = false;
  }
}
document.addEventListener("DOMContentLoaded", init);

// Small read-only API for other scripts (the assistant uses it to read services and open the booking form)
window.FixKarApp = Object.freeze({ services: SERVICES, visitFee: VISIT_FEE, urgentFee: URGENT_FEE, pickService });
