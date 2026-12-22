/*
 * FixKar customer accounts (Phase 3, first part)
 * Sign up, log in, log out, password reset, session persistence.
 * Uses window.FixKarSupabase from supabase-client.js.
 * Customers and workers are separate accounts. The role is chosen at sign-up
 * and stored on the account. It cannot be switched to admin from this page.
 */
(function () {
  "use strict";
  const $ = s => document.querySelector(s);
  const notify = (m, isErr) => { if (typeof toast === "function") toast(m, isErr); };
  const sb = () => window.FixKarSupabase;
  const ready = () => !!(sb() && sb().isReady);
  const NOT_READY = "Accounts are not connected yet. Add your Supabase URL and key in config.js.";

  const MODES = {
    login:  { title: "Log in to FixKar",     submit: "Log in",            pass: "current-password" },
    signup: { title: "Create your account",  submit: "Sign up",           pass: "new-password" },
    forgot: { title: "Reset your password",  submit: "Send reset link",   pass: "" },
    reset:  { title: "Choose a new password", submit: "Save new password", pass: "new-password" }
  };
  let mode = "login", busy = false, signedIn = false, userId = "";
  let accountRole = "customer", accountTrade = "", accountName = "", accountPhone = "", accountEmail = "";

  function syncTradeField() {
    const show = mode === "signup" && $("#aRole").value === "worker";
    $("#aTradeWrap").hidden = !show;
  }

  function setMsg(text, isError) {
    const el = $("#aMsg");
    el.textContent = text || "";
    el.classList.toggle("is-error", !!isError);
  }

  // Show only the fields that belong to the current mode
  function setMode(next) {
    mode = next;
    const m = MODES[next];
    $("#authTitle").textContent = m.title;
    $("#aSubmit").textContent = m.submit;
    document.querySelectorAll("#authForm [data-for]").forEach(f => { f.hidden = !f.dataset.for.split(" ").includes(next); });
    document.querySelectorAll("[data-mode]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.mode === next)));
    $("#authTabs").hidden = next === "forgot" || next === "reset";
    $("#aForgot").hidden = next !== "login";
    $("#aBack").hidden = next !== "forgot";
    if (m.pass) $("#aPass").autocomplete = m.pass;
    syncTradeField();
    setMsg(ready() ? "" : NOT_READY, !ready());
  }

  function openDialog(next) {
    setMode(next || "login");
    const dlg = $("#authDlg");
    if (typeof dlg.showModal === "function") { if (!dlg.open) dlg.showModal(); } else notify("Your browser does not support the login dialog.", true);
  }
  function closeDialog() { setMsg(""); $("#authForm").reset(); if ($("#authDlg").open) $("#authDlg").close(); }

  // Returns an error message, or "" when the current form is valid
  function validate() {
    const email = $("#aEmail").value.trim(), pass = $("#aPass").value;
    if (mode !== "reset" && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return "Enter a valid email address.";
    if (mode === "signup") {
      if (!/^[\p{L}][\p{L} .'-]+$/u.test($("#aName").value.trim())) return "Enter your name using letters only.";
      if (!/^[6-9]\d{9}$/.test($("#aPhone").value.trim())) return "Enter a valid 10-digit Indian mobile number.";
      if ($("#aRole").value === "worker" && !["Plumber", "Electrician", "Mason"].includes($("#aTrade").value)) return "Choose your trade.";
    }
    if (mode === "login" && !pass) return "Enter your password.";
    if ((mode === "signup" || mode === "reset") && pass.length < 8) return "Use at least 8 characters for your password.";
    return "";
  }

  async function onSubmit(e) {
    e.preventDefault();
    if (busy) return;
    if (!ready()) { setMsg(NOT_READY, true); return; }
    const problem = validate();
    if (problem) { setMsg(problem, true); return; }
    const auth = sb().client.auth, email = $("#aEmail").value.trim(), password = $("#aPass").value;
    busy = true; $("#aSubmit").disabled = true; setMsg("Please wait…");
    try {
      if (mode === "login") {
        const { error } = await auth.signInWithPassword({ email, password });
        if (error) throw error;
        closeDialog(); notify("Logged in. Welcome back!");
      } else if (mode === "signup") {
        const role = $("#aRole").value === "worker" ? "worker" : "customer";
        const { data, error } = await auth.signUp({ email, password, options: { data: {
          full_name: $("#aName").value.trim(), phone: $("#aPhone").value.trim(),
          account_role: role, trade: role === "worker" ? $("#aTrade").value : ""
        } } });
        if (error) throw error;
        if (data.session) { closeDialog(); notify("Account created. You are logged in."); }
        else setMsg("Almost done! Check your email to confirm your account, then log in.");
      } else if (mode === "forgot") {
        const { error } = await auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
        if (error) throw error;
        setMsg("If that email has an account, a reset link is on its way.");
      } else {
        const { error } = await auth.updateUser({ password });
        if (error) throw error;
        closeDialog(); notify("Password updated. You are logged in.");
      }
    } catch (err) {
      setMsg(err && err.message ? err.message : "Something went wrong. Please try again.", true);
    } finally {
      busy = false; $("#aSubmit").disabled = false;
    }
  }

  // Update the navbar and pre-fill the booking form from the logged-in user
  function render(session, event) {
    const user = session && session.user;
    signedIn = !!user;
    userId = user ? user.id : "";
    const meta = (user && user.user_metadata) || {};
    accountRole = meta.account_role === "worker" ? "worker" : "customer";
    accountTrade = accountRole === "worker" ? (meta.trade || "") : "";
    accountName = meta.full_name || (user && user.email ? user.email.split("@")[0] : "");
    accountPhone = meta.phone || "";
    accountEmail = user ? user.email || "" : "";
    const name = accountName;
    $("#userName").hidden = !user;
    $("#userName").textContent = user ? "Hi, " + name.split(" ")[0] : "";
    $("#authBtn").textContent = user ? "Log out" : "Log in";
    if (user && accountRole !== "worker") {
      if (!$("#fName").value) $("#fName").value = meta.full_name || "";
      if (!$("#fPhone").value) $("#fPhone").value = meta.phone || "";
    }
    document.dispatchEvent(new CustomEvent("fixkar:auth", { detail: { signedIn, role: signedIn ? accountRole : "", event: event || "" } }));
  }

  // Small public API used by script.js to protect booking actions
  window.FixKarAuth = Object.freeze({
    isLoggedIn: () => signedIn,
    userId: () => userId,
    role: () => (signedIn ? accountRole : ""),
    trade: () => accountTrade,
    profile: () => ({ id: userId, role: signedIn ? accountRole : "", trade: accountTrade, name: accountName, phone: accountPhone, email: accountEmail }),
    promptLogin(message) { openDialog("login"); if (ready() && message) setMsg(message); }
  });

  async function onAuthButton() {
    $("#menu").classList.remove("open"); $("#burger").setAttribute("aria-expanded", "false");
    if (!signedIn) { openDialog("login"); return; }
    const { error } = await sb().client.auth.signOut();
    if (error) notify("Could not log out: " + error.message, true); else notify("Logged out.");
  }

  async function init() {
    $("#authBtn").addEventListener("click", onAuthButton);
    $("#authForm").addEventListener("submit", onSubmit);
    $("#authTabs").addEventListener("click", e => { const b = e.target.closest("[data-mode]"); if (b) setMode(b.dataset.mode); });
    $("#aForgot").addEventListener("click", () => setMode("forgot"));
    $("#aBack").addEventListener("click", () => setMode("login"));
    $("#aClose").addEventListener("click", closeDialog);
    $("#aPhone").addEventListener("input", e => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 10); });
    $("#aRole").addEventListener("change", syncTradeField);
    if (!ready()) { render(null, "INITIAL"); return; }     // button still works and explains what is missing
    const { data } = await sb().client.auth.getSession();   // restores a saved session on page load
    render(data.session, "INITIAL");
    sb().client.auth.onAuthStateChange((event, session) => {
      render(session, event);                   // only touch the page here, no more Supabase calls
      if (event === "PASSWORD_RECOVERY") openDialog("reset");
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
