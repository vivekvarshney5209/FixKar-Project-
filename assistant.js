/*
 * FixKar Assistant widget
 * - "local" mode (default): instant helper built from the site's own services and sample prices.
 *   This is rule-based, not AI. It works offline and for guests.
 * - "ai" mode: for logged-in users it calls the Supabase Edge Function "fixkar-assistant",
 *   which talks to Claude on the server (the API key never reaches the browser).
 *   If that call fails, the widget falls back to local mode automatically.
 * Set ASSISTANT_MODE in config.js.
 */
(function () {
  "use strict";
  const $ = s => document.querySelector(s);
  const app = () => window.FixKarApp;                       // services, prices, pickService (from script.js)
  const lang = () => (document.documentElement.lang === "hi" ? "hi" : "en");
  const rupee = n => "₹" + n;
  const chatHistory = [];                                   // kept in memory only, never saved

  // Extra search words per service (English and Hindi) so more phrasings match
  const EXTRA = {
    "plumber-tap": "plumbing नल लीक टपक पानी टोंटी", "plumber-drain": "plumbing नाली जाम सीवर बंद",
    "elec-wiring": "electric electrical power बिजली वायरिंग स्विच सॉकेट शॉर्ट", "elec-fan": "electric पंखा लाइट बल्ब",
    "mason-wall": "masonry construction cement दीवार दरार प्लास्टर सीलन", "mason-tile": "masonry टाइल फर्श"
  };
  const CAT_HI = { Plumber: "प्लंबर", Electrician: "इलेक्ट्रीशियन", Mason: "राजमिस्त्री" };

  const T = {
    en: {
      title: "FixKar Assistant", open: "Need help?", ph: "Describe your problem…", send: "Send",
      local: "Instant helper", ai: "AI helper",
      chips: ["Leaking tap", "Fan not working", "Wall crack", "How is the price decided?"],
      note: "Automated helper. Prices are sample estimates and the professional confirms the final price. Never share passwords or payment details.",
      hello: "Hi! Tell me what's wrong, for example “leaking tap” or “fan not working”, and I'll suggest a service and a sample price.",
      match: c => `This looks like a job for a ${c}. Closest match:`,
      est: (t, f, b) => `Sample estimate ${rupee(t)} (visit ${rupee(f)} + service ${rupee(b)})`,
      book: "Book this service", start: "Start booking",
      price: (f, u) => `The price is the visit & inspection fee (${rupee(f)}) plus the service's sample rate. Urgent slots add ${rupee(u)}. Choose a service and the booking form shows your estimate before you confirm. The professional confirms the final price on site.`,
      steps: "Booking takes 4 steps: choose a service, add your details, pick a date and slot, then confirm. You need to log in first.",
      urgent: "For urgent jobs, tick “Urgent” in the booking form. We aim to assign someone within 30 minutes. That is a target, not a guarantee.",
      verify: "Worker verification (ID check, skill test, background screening) is our planned process. This prototype does not perform real verification yet.",
      pay: "There is no online payment in this prototype. You would pay the professional after the job.",
      plan: "The annual maintenance plan is ₹999/year (2 check-ups, no visit fee on repairs, priority slots). Payments are not live; you can join the waitlist.",
      safety: "Safety first: if you smell gas, see sparks or smoke, or someone got a shock, switch off the main supply only if it is safe, move away and call 112. Then book a professional for the repair.",
      thanks: "You're welcome! Ask me anything else.",
      fallback: "I can help you choose a service, estimate the price or start a booking. Try describing the problem, like “water leaking from tap” or “fan not working”.",
      aiDown: "The smart helper is unavailable right now, so here is a quick answer:"
    },
    hi: {
      title: "FixKar सहायक", open: "मदद चाहिए?", ph: "अपनी समस्या लिखें…", send: "भेजें",
      local: "तुरंत सहायक", ai: "AI सहायक",
      chips: ["नल लीक हो रहा है", "पंखा नहीं चल रहा", "दीवार में दरार", "कीमत कैसे तय होती है?"],
      note: "यह स्वचालित सहायक है। कीमतें नमूना अनुमान हैं; अंतिम कीमत प्रोफ़ेशनल तय करेगा। पासवर्ड या पेमेंट विवरण कभी साझा न करें।",
      hello: "नमस्ते! अपनी समस्या बताइए, जैसे “नल से पानी टपक रहा है” या “पंखा नहीं चल रहा”, मैं सही सेवा और अनुमानित कीमत बताऊँगा।",
      match: c => `यह ${CAT_HI[c] || c} का काम लगता है। सबसे नज़दीकी सेवा:`,
      est: (t, f, b) => `अनुमान ${rupee(t)} (विज़िट ${rupee(f)} + सेवा ${rupee(b)})`,
      book: "यह सेवा बुक करें", start: "बुकिंग शुरू करें",
      price: (f, u) => `कीमत = विज़िट और जाँच शुल्क (${rupee(f)}) + सेवा की अनुमानित दर। अर्जेंट स्लॉट पर ${rupee(u)} अतिरिक्त। सेवा चुनते ही बुकिंग फ़ॉर्म में अनुमान दिख जाता है। अंतिम कीमत प्रोफ़ेशनल मौके पर तय करेगा।`,
      steps: "बुकिंग 4 कदम में होती है: सेवा चुनें, विवरण भरें, तारीख़ और समय चुनें, फिर पुष्टि करें। पहले लॉग इन करना होगा।",
      urgent: "अर्जेंट काम के लिए बुकिंग फ़ॉर्म में “Urgent” चुनें। हमारा लक्ष्य 30 मिनट में किसी को असाइन करना है, पर यह गारंटी नहीं है।",
      verify: "वर्कर वेरिफ़िकेशन (ID जाँच, स्किल टेस्ट, बैकग्राउंड चेक) हमारी योजनाबद्ध प्रक्रिया है। इस प्रोटोटाइप में अभी असली वेरिफ़िकेशन नहीं होता।",
      pay: "इस प्रोटोटाइप में ऑनलाइन पेमेंट नहीं है। काम के बाद आप प्रोफ़ेशनल को भुगतान करेंगे।",
      plan: "सालाना मेंटेनेंस प्लान ₹999/वर्ष है (2 चेक-अप, रिपेयर पर विज़िट फ़ीस नहीं, प्राथमिकता स्लॉट)। पेमेंट अभी चालू नहीं है; आप वेटलिस्ट में जुड़ सकते हैं।",
      safety: "पहले सुरक्षा: गैस की गंध, चिंगारी, धुआँ या करंट लगे तो सुरक्षित हो तभी मेन सप्लाई बंद करें, दूर हटें और 112 पर कॉल करें। फिर मरम्मत के लिए प्रोफ़ेशनल बुक करें।",
      thanks: "आपका स्वागत है! और कुछ चाहिए तो पूछिए।",
      fallback: "मैं सेवा चुनने, कीमत का अनुमान बताने या बुकिंग शुरू करने में मदद कर सकता हूँ। समस्या बताइए, जैसे “नल से पानी टपक रहा है” या “पंखा नहीं चल रहा”।",
      aiDown: "स्मार्ट सहायक अभी उपलब्ध नहीं है, यह एक त्वरित उत्तर है:"
    }
  };

  /* ---------- Local engine ---------- */
  // Returns up to 2 services whose words overlap with the user's message
  function findServices(text) {
    const tokens = text.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(t => t.length >= 3 || /[\u0900-\u097F]/.test(t) && t.length >= 2);
    return app().services.map(s => {
      const hay = `${s.cat} ${s.name} ${s.tags} ${EXTRA[s.id] || ""}`.toLowerCase();
      return { s, score: tokens.filter(t => hay.includes(t)).length };
    }).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 2).map(x => x.s);
  }
  const INTENTS = [
    ["safety", /gas|spark|smoke|burning|shock|fire|आग|धुआँ|धुआं|चिंगारी|करंट|गैस/i],
    ["price", /price|cost|charge|fee|rate|estimate|kitna|कीमत|दाम|रेट|कितना|शुल्क/i],
    ["urgent", /urgent|emergency|asap|quick|fast|30 ?min|जल्दी|तुरंत|अर्जेंट/i],
    ["verify", /verif|trust|background|सत्यापित|वेरिफ|भरोसा/i],
    ["pay", /pay|upi|cash|भुगतान|पेमेंट|पैसे/i],
    ["plan", /plan|maintenance|999|annual|प्लान|सालाना/i],
    ["steps", /book|schedule|appointment|how .*work|बुक|कैसे/i],
    ["thanks", /thank|shukriya|धन्यवाद|शुक्रिया/i],
    ["hello", /^(hi|hello|hey|namaste|नमस्ते|हेलो)/i]
  ];
  function localReply(text) {
    const t = T[lang()], a = app();
    const intent = (INTENTS.find(([, re]) => re.test(text)) || [])[0];
    const matches = findServices(text);
    const parts = [];
    if (intent === "safety") parts.push({ text: t.safety });
    if (matches.length && intent !== "plan" && intent !== "thanks") {
      if (intent === "price") parts.push({ text: t.price(a.visitFee, a.urgentFee) });
      parts.push({ text: t.match(matches[0].cat), cards: matches });
      return parts;
    }
    const simple = { price: t.price(a.visitFee, a.urgentFee), urgent: t.urgent, verify: t.verify, pay: t.pay, plan: t.plan, thanks: t.thanks, hello: t.hello };
    if (intent === "steps") parts.push({ text: t.steps, start: true });
    else if (intent && intent !== "safety") parts.push({ text: simple[intent] });
    if (!parts.length) parts.push({ text: t.fallback });
    return parts;
  }

  /* ---------- AI mode (server side Claude via Supabase Edge Function) ---------- */
  const aiEnabled = () => {
    const cfg = window.FIXKAR_CONFIG || {}, sb = window.FixKarSupabase;
    return cfg.ASSISTANT_MODE === "ai" && sb && sb.isReady && window.FixKarAuth && window.FixKarAuth.isLoggedIn();
  };
  async function aiReply() {
    const { data, error } = await window.FixKarSupabase.client.functions.invoke("fixkar-assistant", { body: { messages: chatHistory.slice(-8), lang: lang() } });
    if (error) throw error;
    const raw = String((data && data.reply) || "").slice(0, 1500);
    const ids = [...raw.matchAll(/\[\[service:([a-z-]+)\]\]/g)].map(m => m[1]);
    const cards = app().services.filter(s => ids.includes(s.id)).slice(0, 2);  // only real service ids are accepted
    return [{ text: raw.replace(/\[\[service:[^\]]*\]\]/g, "").trim() || T[lang()].fallback, cards }];
  }

  /* ---------- Rendering (always textContent, never innerHTML) ---------- */
  function bubble(text, who) {
    const el = document.createElement("div");
    el.className = "msg msg--" + who; el.textContent = text;
    $("#assistLog").appendChild(el); $("#assistLog").scrollTop = 1e6; return el;
  }
  function card(s) {
    const t = T[lang()], a = app(), el = document.createElement("div");
    el.className = "assist__card";
    const h = document.createElement("b"); h.textContent = `${s.cat} – ${s.name}`;
    const p = document.createElement("span"); p.textContent = t.est(a.visitFee + s.base, a.visitFee, s.base);
    const b = document.createElement("button"); b.type = "button"; b.className = "btn btn--small"; b.textContent = t.book;
    b.addEventListener("click", () => { closePanel(); a.pickService(s.id); });
    el.append(h, p, b); $("#assistLog").appendChild(el);
  }
  function showParts(parts) {
    parts.forEach(p => {
      bubble(p.text, "bot");
      (p.cards || []).forEach(card);
      if (p.start) {
        const b = document.createElement("button"); b.type = "button"; b.className = "btn btn--small"; b.textContent = T[lang()].start;
        b.addEventListener("click", () => { closePanel(); $("#book").scrollIntoView({ behavior: "smooth" }); });
        $("#assistLog").appendChild(b);
      }
    });
    $("#assistLog").scrollTop = 1e6;
  }

  let busy = false;
  async function send(raw) {
    const text = String(raw || "").trim().slice(0, 300);
    if (!text || busy) return;
    busy = true; $("#assistInput").value = "";
    bubble(text, "user"); chatHistory.push({ role: "user", content: text });
    let parts;
    if (aiEnabled()) {
      const wait = bubble("…", "bot");
      try { parts = await aiReply(); wait.remove(); }
      catch (err) { console.warn("[FixKar] assistant AI unavailable:", err && err.message); wait.remove(); parts = [{ text: T[lang()].aiDown }].concat(localReply(text)); }
    } else parts = localReply(text);
    showParts(parts);
    chatHistory.push({ role: "assistant", content: parts.map(p => p.text).join("\n").slice(0, 500) });
    busy = false;
  }

  /* ---------- Panel ---------- */
  function label() {
    const t = T[lang()];
    $("#assistBtn").textContent = t.open; $("#assistTitle").textContent = t.title;
    $("#assistInput").placeholder = t.ph; $("#assistSend").textContent = t.send; $("#assistNote").textContent = t.note;
    $("#assistMode").textContent = aiEnabled() ? t.ai : t.local;
    $("#assistChips").replaceChildren(...t.chips.map(c => { const b = document.createElement("button"); b.type = "button"; b.className = "chip"; b.textContent = c; b.addEventListener("click", () => send(c)); return b; }));
  }
  function openPanel() {
    $("#assistPanel").hidden = false; $("#assistBtn").setAttribute("aria-expanded", "true"); label();
    if (!$("#assistLog").children.length) bubble(T[lang()].hello, "bot");
    $("#assistInput").focus();
  }
  function closePanel() { $("#assistPanel").hidden = true; $("#assistBtn").setAttribute("aria-expanded", "false"); }

  function init() {
    if (!window.FixKarApp) { console.warn("[FixKar] assistant needs script.js first"); return; }
    label();
    $("#assistBtn").addEventListener("click", () => ($("#assistPanel").hidden ? openPanel() : closePanel()));
    $("#assistClose").addEventListener("click", () => { closePanel(); $("#assistBtn").focus(); });
    $("#assistForm").addEventListener("submit", e => { e.preventDefault(); send($("#assistInput").value); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("#assistPanel").hidden) closePanel(); });
    document.addEventListener("fixkar:auth", label);                       // refresh the "AI helper" badge on login/logout
    new MutationObserver(label).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
