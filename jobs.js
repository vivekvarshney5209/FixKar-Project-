/*
 * Shared job board. The local server stores every request once,
 * so a customer's booking appears for workers of that trade on its own.
 */
(function () {
  "use strict";
  let jobs = [];
  let snapshot = "";
  const waiters = new Set();

  function emit() {
    document.dispatchEvent(new CustomEvent("fixkar:jobs"));
    waiters.forEach(fn => fn(jobs));
  }

  async function refresh() {
    const res = await fetch("/api/jobs", { cache: "no-store" });
    if (!res.ok) throw new Error("Could not load jobs.");
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error("Could not load jobs.");
    const next = JSON.stringify(data);
    jobs = data;
    if (next !== snapshot) {
      snapshot = next;
      emit();
    }
    return jobs;
  }

  async function post(action, payload) {
    const res = await fetch("/api/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.assign({ action }, payload))
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Could not update the job.");
    await refresh();
    return data.job;
  }

  function mine(customerId) {
    return jobs.filter(j => j && j.customerId === customerId);
  }

  window.FixKarJobs = Object.freeze({
    refresh,
    all: () => jobs.slice(),
    forCustomer: mine,
    openFor(trade) { return jobs.filter(j => j && j.status === "pending" && j.category === trade); },
    forWorker(workerId) { return jobs.filter(j => j && j.workerId === workerId && j.status !== "pending"); },
    create: input => post("create", input),
    accept: input => post("accept", input),
    complete: input => post("complete", input),
    cancel: input => post("cancel", input),
    review: input => post("review", input)
  });

  let failures = 0, timer = null;
  // Stop polling after 3 failures: on Netlify the local /api/jobs server does not exist
  function tick() {
    refresh().then(() => { failures = 0; }).catch(() => { if (++failures >= 3 && timer) { clearInterval(timer); timer = null; } });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", tick);
  else tick();
  timer = setInterval(tick, 2500);
})();
