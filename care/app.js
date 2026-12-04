import * as C from "./core.js";
import { SAMPLE } from "./sample.js";

{
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const app = $("#app");
const LIVE = "https://behaviordoc.github.io/brooke-aguilera-site/care/";
const HERE = location.href.split("#")[0].split("?")[0];
/* links Brooke sends must open the real app, not a preview frame */
const BASE = /(^|\.)(github\.io|brookeaguilera\.com)$/.test(location.hostname) || location.protocol === "file:" || location.hostname === "localhost" ? HERE : LIVE;
const VAULT = "bsd.vault", DRAFT = "bsd.draft", TARGET = "bsd.target";
const IDLE_MS = 20 * 60 * 1000;

/* storage that falls back to memory where the browser blocks it */
const mem = {};
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return mem[k] ?? null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { mem[k] = v; } },
  del(k) { try { localStorage.removeItem(k); } catch { delete mem[k]; } }
};
const readJSON = k => { try { return JSON.parse(store.get(k) || "null"); } catch { return null; } };

const S = { view: "", session: null, target: null, stayId: "", tab: "today", fromDesk: false, pending: "", link: "", reveal: {} };

/* ---------- small helpers ---------- */
let toastTimer;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("on");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("on"), 3200);
}
async function copy(text, label = "Copied") {
  try { await navigator.clipboard.writeText(text); toast(label); }
  catch {
    const ta = document.createElement("textarea"); ta.value = text; ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:0;left:0;opacity:0"; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch {}
    ta.remove(); toast(ok ? label : "Copy didn't work here. Press and hold the text to copy it.");
  }
}
function download(name, text, type) {
  try {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast("Saved " + name);
  } catch { toast("This page can't save files here. Use Copy instead."); }
}
const todayISO = () => C.isoDate(new Date());
const icon = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="2" fill="currentColor"/><path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
function setTop(html) { $("#topActions").innerHTML = html; }
function clearHash() { try { history.replaceState(null, "", HERE); } catch {} }

/* ---------- start ---------- */
function start() {
  const h = C.parseHash(location.hash);
  if (h.to) { S.target = { to: h.to, name: h.name, phone: h.phone, email: h.email }; store.set(TARGET, JSON.stringify(S.target)); return go("client"); }
  if (h.stay) { S.pending = h.stay; clearHash(); }
  if (h.view === "form") { const t = readJSON(TARGET); if (t && t.to) { S.target = t; return go("client"); } }
  go(readJSON(VAULT) ? "unlock" : "welcome");
}
window.addEventListener("hashchange", () => { const h = C.parseHash(location.hash); if (h.stay || h.to) start(); });

function go(view, opts = {}) {
  Object.assign(S, opts);
  S.view = view;
  const views = { client: viewClient, sent: viewSent, welcome: viewWelcome, setup: viewSetup, unlock: viewUnlock, desk: viewDesk, stay: viewStay, settings: viewSettings };
  setTop("");
  $("#brandName").textContent = view === "client" || view === "sent" ? (S.target?.name ? S.target.name + "'s pet sitting" : "Pet and home details") : "Stay Desk";
  views[view]();
  if (!opts.keepScroll) window.scrollTo(0, 0);
}

/* =========================================================
   CLIENT SIDE: the details form
   ========================================================= */
const fld = (k, label, o = {}) => `<label class="f${o.wide ? " wide" : ""}"><span>${label}${o.req ? " <i>required</i>" : ""}</span>${o.area
  ? `<textarea data-k="${k}" rows="${o.rows || 3}" ${o.ph ? `placeholder="${esc(o.ph)}"` : ""}></textarea>`
  : `<input data-k="${k}" type="${o.type || "text"}" ${o.ph ? `placeholder="${esc(o.ph)}"` : ""} ${o.auto ? `autocomplete="${o.auto}"` : 'autocomplete="off"'} ${o.req ? "required" : ""} ${o.mode ? `inputmode="${o.mode}"` : ""}>`}${o.hint ? `<small>${o.hint}</small>` : ""}</label>`;
const timesF = (k, label, hint = "") => `<div class="f wide" data-times="${k}"><span>${label}</span><div class="times"></div><div><button type="button" class="mini" data-addtime>+ Add a time</button></div>${hint ? `<small>${hint}</small>` : ""}</div>`;
const daysF = (k, label) => `<div class="f wide" data-days="${k}"><span>${label}</span><div class="chips">${C.WEEKDAYS.map((d, i) => `<label class="chip"><input type="checkbox" value="${i}">${d}</label>`).join("")}</div></div>`;
const choiceF = (k, label, opts) => { const n = "c" + Math.random().toString(36).slice(2, 8); return `<div class="f wide" data-choice="${k}"><span>${label}</span><div class="chips">${opts.map(([v, t]) => `<label class="chip"><input type="radio" name="${n}" value="${v}">${t}</label>`).join("")}</div></div>`; };

function medRow() {
  return `<div class="med grid" data-scope="med">${fld("name", "Medication")}${fld("dose", "Dose", { ph: "e.g. 1 tablet, 75 mg" })}${fld("how", "How to give it", { ph: "e.g. in a pill pocket", wide: true })}${timesF("times", "When")}<div class="wide"><button type="button" class="mini" data-delmed>Remove this medication</button></div></div>`;
}
function petCard(i) {
  return `<section class="pet" data-scope="pet">
  <header><h3 data-petname>Pet ${i + 1}</h3><button type="button" class="mini" data-delpet>Remove</button></header>
  <div class="grid">
    ${fld("name", "Name", { req: true })}
    <label class="f"><span>Type</span><select data-k="species"><option value="dog">Dog</option><option value="cat">Cat</option><option value="other">Other</option></select></label>
    ${fld("breed", "Breed")}${fld("age", "Age")}
    ${fld("food.brand", "Food", { ph: "Brand or kind" })}${fld("food.amount", "How much each meal", { ph: "e.g. 1½ cups" })}
    ${timesF("food.times", "Mealtimes")}
    ${fld("food.where", "Where the food is kept", { wide: true })}
    ${fld("walks.gear", "Leash, harness or carrier", { ph: "Where it hangs", wide: true })}
    ${timesF("walks.times", "Walk or play times")}
    <div class="wide" data-meds><span class="f"><span>Medications</span></span><div data-medlist></div><button type="button" class="mini" data-addmed>+ Add a medication</button></div>
  </div>
  <details class="more"><summary>More about this pet (habits, vet, quirks)</summary><div class="grid" style="margin-top:10px">
    ${fld("weight", "Weight")}${fld("microchip", "Microchipped?")}
    ${fld("food.notes", "Feeding notes", { area: true, wide: true, ph: "Toppers, slow feeder, keep apart from other pets…" })}
    ${fld("treats", "Treats")}${fld("allergies", "Allergies")}
    ${fld("potty", "Potty routine", { area: true, wide: true })}
    ${fld("walks.notes", "Walk notes", { area: true, wide: true, ph: "Pulls, other dogs, places to avoid…" })}
    ${fld("behavior", "Personality and behavior", { area: true, wide: true })}
    ${fld("fears", "Fears", { ph: "Thunder, fireworks, vacuum…" })}${fld("escape", "Escape risk")}
    ${fld("sleep", "Where they sleep")}${fld("allowed", "Furniture and rooms allowed")}
    ${fld("vet.name", "Vet clinic")}${fld("vet.phone", "Vet phone", { type: "tel", mode: "tel" })}
    ${fld("vet.address", "Vet address", { wide: true })}
    ${fld("notes", "Anything else about this pet", { area: true, wide: true })}
  </div></details></section>`;
}

function formHTML(t) {
  const who = esc(C.firstName(t.name) || "your sitter");
  return `<div class="hero"><h1>Your pet and home details for ${who}</h1>
  <p class="lede">Fill this in once and ${who} gets a tidy care sheet, a daily plan and reminders for your stay. Your answers are saved on this phone for next time, except door and alarm codes.</p>
  <span class="lock">${icon} Locked so only ${who} can read it. Nothing is stored on a server.</span></div>
  <form id="f" novalidate data-scope="root">
  <fieldset><legend><b>1</b>You and your stay</legend><div class="grid">
    ${fld("client.name", "Your name", { req: true, auto: "name" })}${fld("client.phone", "Your mobile", { req: true, type: "tel", auto: "tel", mode: "tel" })}
    ${fld("client.email", "Email", { type: "email", auto: "email" })}${fld("home.address", "Home address", { auto: "street-address" })}
    <div class="f wide" data-multi="stay.services"><span>What you need <i>required</i></span><div class="chips">${Object.entries(C.SERVICES).map(([k, v]) => `<label class="chip"><input type="checkbox" value="${k}">${v}</label>`).join("")}</div></div>
    ${fld("stay.start", "First day", { type: "date", req: true })}${fld("stay.startTime", "Start time", { type: "time" })}
    ${fld("stay.end", "Last day", { type: "date" })}${fld("stay.endTime", "Finish time", { type: "time", hint: "When you'll be home, or the last visit" })}
    ${timesF("stay.visits", "Visit times each day", "For drop-ins and walks")}
    ${choiceF("client.updates", "Updates by", [["text", "Text"], ["email", "Email"]])}
    ${fld("client.photos", "How many photos you'd like", { ph: "e.g. one a day" })}
    ${fld("client.partner.name", "Someone else to reach", { ph: "Partner or co-owner" })}${fld("client.partner.phone", "Their phone", { type: "tel", mode: "tel" })}
    ${fld("stay.notes", "Notes about the trip", { area: true, wide: true, ph: "Flight times, early return, visitors…" })}
  </div></fieldset>
  <fieldset><legend><b>2</b>Your pets</legend><p class="sub">Mealtimes and meds become ${who}'s checklist for each day.</p>
    <div id="pets"></div><button type="button" class="btn alt small" id="addPet">+ Add another pet</button></fieldset>
  <fieldset><legend><b>3</b>Your home</legend><div class="grid">
    ${fld("home.access", "How to get in", { wide: true, ph: "Keypad, lockbox, garage, key from a neighbor…" })}
    <div class="wide secretbox"><p>${icon} Codes are locked with everything else, hidden on ${who}'s screen until tapped, and never saved on this phone. ${who} can wipe them after your stay.</p><div class="grid">
      ${fld("home.doorCode", "Door code")}${fld("home.lockboxCode", "Lockbox code")}${fld("home.garageCode", "Garage code")}${fld("home.alarmCode", "Alarm code")}
      ${fld("home.wifiName", "Wi-Fi name")}${fld("home.wifiPass", "Wi-Fi password")}</div></div>
    ${fld("home.alarmNotes", "How the alarm works", { area: true, wide: true })}
    ${fld("home.thermostat", "Thermostat", { wide: true })}
    ${daysF("home.trashDays", "Trash pickup days")}
    <label class="chip wide" style="width:max-content"><input type="checkbox" data-bool="home.trashNightBefore">Bins go out the night before</label>
    ${fld("home.trashNotes", "Trash and recycling notes", { wide: true })}
    ${fld("home.mail", "Mail and packages", { wide: true })}
    ${daysF("home.plantDays", "Plant watering days")}${fld("home.plants", "Which plants and how much", { wide: true })}
    ${fld("home.lights", "Lights and blinds", { wide: true })}
    ${fld("home.offLimits", "Rooms that are off limits")}${fld("home.parking", "Where to park")}
    ${fld("home.shutoffs", "Water shutoff and breaker box", { wide: true })}
    ${fld("home.quirks", "House quirks", { area: true, wide: true, ph: "Sticky doors, sprinklers, the fridge that beeps…" })}
    ${fld("home.leaveKey", "When the stay ends, the key goes", { wide: true })}
  </div></fieldset>
  <fieldset><legend><b>4</b>If something goes wrong</legend><div class="grid">
    ${fld("emergency.contact.name", "Local emergency contact", { req: true })}${fld("emergency.contact.phone", "Their phone", { type: "tel", mode: "tel", req: true })}
    ${fld("emergency.contact.relation", "Who they are", { ph: "Neighbor, friend, family" })}
    ${fld("emergency.erVet.name", "Preferred emergency vet")}${fld("emergency.erVet.phone", "Emergency vet phone", { type: "tel", mode: "tel" })}
    ${choiceF("emergency.authorize", "If a pet needs urgent care and I can't reach you", [["yes", "Take them in"], ["call", "Keep calling me first"]])}
    ${fld("emergency.limit", "Spending limit for urgent care", { ph: "e.g. $1,000" })}
  </div></fieldset>
  <fieldset><legend><b>5</b>Anything else</legend>${fld("extras", "Anything else " + who + " should know", { area: true, wide: true, rows: 4 })}</fieldset>
  <div class="foot"><button class="btn hot" type="submit">Lock it and get my link</button><button class="btn alt" type="button" id="clearForm">Clear the form</button></div>
  </form>`;
}

/* read and write a scope of fields (form, pet card, med row) */
const getPath = (o, p) => p.split(".").reduce((a, k) => (a == null ? a : a[k]), o);
function setPath(o, p, v) { const ks = p.split("."); let x = o; ks.slice(0, -1).forEach(k => { x[k] = x[k] ?? {}; x = x[k]; }); x[ks.at(-1)] = v; }
const inScope = (el, root) => el.closest("[data-scope]") === root;
function addTime(box, val = "") {
  const t = document.createElement("span"); t.className = "t";
  t.innerHTML = `<input type="time" aria-label="Time"><button type="button" class="x" aria-label="Remove this time">×</button>`;
  t.firstChild.value = val; $(".times", box).appendChild(t);
}
function readScope(root) {
  const o = {};
  for (const el of $$("[data-k]", root)) if (inScope(el, root)) setPath(o, el.dataset.k, el.value);
  for (const el of $$("[data-times]", root)) if (inScope(el, root)) setPath(o, el.dataset.times, $$("input", el).map(i => i.value).filter(Boolean));
  for (const el of $$("[data-days]", root)) if (inScope(el, root)) setPath(o, el.dataset.days, $$("input:checked", el).map(i => Number(i.value)));
  for (const el of $$("[data-multi]", root)) if (inScope(el, root)) setPath(o, el.dataset.multi, $$("input:checked", el).map(i => i.value));
  for (const el of $$("[data-choice]", root)) if (inScope(el, root)) setPath(o, el.dataset.choice, ($("input:checked", el) || {}).value || "");
  for (const el of $$("[data-bool]", root)) if (inScope(el, root)) setPath(o, el.dataset.bool, el.checked);
  return o;
}
function writeScope(root, o) {
  for (const el of $$("[data-k]", root)) if (inScope(el, root)) { const v = getPath(o, el.dataset.k); if (v != null) el.value = v; }
  for (const el of $$("[data-times]", root)) if (inScope(el, root)) { $(".times", el).innerHTML = ""; (getPath(o, el.dataset.times) || []).forEach(v => addTime(el, v)); }
  for (const el of $$("[data-days]", root)) if (inScope(el, root)) { const v = getPath(o, el.dataset.days) || []; $$("input", el).forEach(i => (i.checked = v.includes(Number(i.value)))); }
  for (const el of $$("[data-multi]", root)) if (inScope(el, root)) { const v = getPath(o, el.dataset.multi) || []; $$("input", el).forEach(i => (i.checked = v.includes(i.value))); }
  for (const el of $$("[data-choice]", root)) if (inScope(el, root)) { const v = getPath(o, el.dataset.choice); $$("input", el).forEach(i => (i.checked = i.value === v)); }
  for (const el of $$("[data-bool]", root)) if (inScope(el, root)) el.checked = !!getPath(o, el.dataset.bool);
}
function addPet(data) {
  const wrap = document.createElement("div"); wrap.innerHTML = petCard($$("#pets [data-scope=pet]").length);
  const card = wrap.firstElementChild; $("#pets").appendChild(card);
  if (data) {
    writeScope(card, data);
    (data.meds || []).forEach(m => { const r = addMed(card); writeScope(r, m); });
    card.querySelector("[data-petname]").textContent = data.name || "Pet";
  }
  renumberPets();
  return card;
}
function addMed(card) {
  const w = document.createElement("div"); w.innerHTML = medRow();
  const row = w.firstElementChild; $("[data-medlist]", card).appendChild(row); return row;
}
function renumberPets() {
  const cards = $$("#pets [data-scope=pet]");
  cards.forEach((c, i) => { const n = $("[data-k=name]", c).value.trim(); $("[data-petname]", c).textContent = n || "Pet " + (i + 1); $("[data-delpet]", c).hidden = cards.length < 2; });
}
function collectForm() {
  const f = $("#f");
  const o = readScope(f);
  o.pets = $$("#pets [data-scope=pet]").map(card => { const p = readScope(card); p.meds = $$("[data-scope=med]", card).map(readScope); return p; });
  return o;
}
function fillForm(o) {
  writeScope($("#f"), o);
  $("#pets").innerHTML = "";
  (o.pets && o.pets.length ? o.pets : [null]).forEach(p => addPet(p));
}

let draftTimer;
function saveDraft() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => {
    const d = C.stripSecrets(collectForm());
    store.set(DRAFT, JSON.stringify(d));
  }, 400);
}

function viewClient() {
  const t = S.target;
  app.innerHTML = formHTML(t);
  const draft = readJSON(DRAFT);
  fillForm(draft || {});
  if (draft && draft.client && draft.client.name) {
    const n = document.createElement("p"); n.className = "note"; n.style.marginBottom = "20px";
    n.textContent = "Welcome back. Your answers from last time are filled in: check the dates, and add any door or alarm codes again.";
    $(".hero").after(n);
  }
  if (S.fromDesk) setTop(`<button type="button" id="backDesk">Back to Stay Desk</button>`);
  const f = $("#f");
  f.addEventListener("input", e => { if (e.target.closest("[data-scope=pet]") && e.target.dataset.k === "name") renumberPets(); e.target.classList.remove("bad"); saveDraft(); });
  f.addEventListener("change", saveDraft);
  f.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.matches("[data-addtime]")) { const box = b.closest("[data-times]"); addTime(box); $$("input", box).at(-1).focus(); }
    else if (b.matches(".x")) { b.closest(".t").remove(); saveDraft(); }
    else if (b.matches("[data-addmed]")) { const r = addMed(b.closest("[data-scope=pet]")); $("input", r).focus(); }
    else if (b.matches("[data-delmed]")) { b.closest("[data-scope=med]").remove(); saveDraft(); }
    else if (b.matches("[data-delpet]")) { b.closest("[data-scope=pet]").remove(); renumberPets(); saveDraft(); }
  });
  $("#addPet").onclick = () => { const c = addPet(); $("input", c).focus(); };
  $("#clearForm").onclick = () => { store.del(DRAFT); viewClient(); toast("Form cleared"); };
  $("#backDesk")?.addEventListener("click", () => go(S.session ? "desk" : "unlock", { fromDesk: false }));
  f.addEventListener("submit", async e => {
    e.preventDefault();
    const raw = collectForm();
    const bad = [];
    const need = (sel, ok) => { if (!ok) bad.push(sel); };
    need("[data-k='client.name']", raw.client.name.trim());
    need("[data-k='client.phone']", raw.client.phone.trim());
    need("[data-k='stay.start']", raw.stay.start);
    need("[data-multi='stay.services']", raw.stay.services.length);
    need("[data-k='emergency.contact.name']", raw.emergency.contact.name.trim());
    need("[data-k='emergency.contact.phone']", raw.emergency.contact.phone.trim());
    $$("#pets [data-scope=pet]").forEach((c, i) => { if (!raw.pets[i].name.trim()) bad.push(c.querySelector("[data-k=name]")); });
    $$(".bad").forEach(x => x.classList.remove("bad"));
    if (bad.length) {
      const els = bad.map(b => typeof b === "string" ? $(b) : b);
      els.forEach(x => x.classList.add("bad"));
      els[0].scrollIntoView({ block: "center" }); (els[0].matches("input,textarea") ? els[0] : $("input", els[0]))?.focus({ preventScroll: true });
      return toast("A few required answers are missing. They're marked.");
    }
    const btn = $("button[type=submit]", f); btn.disabled = true; btn.textContent = "Locking…";
    try {
      raw.sentAt = new Date().toISOString();
      const sub = C.cleanSubmission(raw);
      const code = await C.seal(sub, t.to);
      store.set(DRAFT, JSON.stringify(C.stripSecrets(raw)));
      go("sent", { link: C.stayLink(BASE, code), sentSub: sub });
    } catch (err) { toast(err.message); btn.disabled = false; btn.textContent = "Lock it and get my link"; }
  });
}

function viewSent() {
  const t = S.target, who = C.firstName(t.name) || "your sitter", sub = S.sentSub;
  const msg = "Hi " + who + ", here are my pet and home details for " + C.fmtRange(sub.stay) + ": " + S.link;
  app.innerHTML = `<div class="hero"><h1>Locked and ready to send</h1>
  <p class="lede">Send this link to ${esc(who)}. It holds everything you filled in, locked so only ${esc(who)}'s Stay Desk can open it.</p></div>
  <div class="card stack"><div class="pick">
    ${t.phone ? `<a class="btn hot" href="${esc(C.smsLink(t.phone, msg))}">Text it to ${esc(who)}</a>` : ""}
    ${t.email ? `<a class="btn" href="${esc(C.mailLink(t.email, "Pet and home details: " + (sub.client.name || ""), msg))}">Email it to ${esc(who)}</a>` : ""}
    ${navigator.share ? `<button class="btn alt" id="share" type="button">Share…</button>` : ""}
    <button class="btn alt" id="copyLink" type="button">Copy the link</button></div>
    ${t.phone ? `<p class="sub">${esc(who)}'s number: ${esc(t.phone)}</p>` : ""}
    <div class="linkbox">${esc(S.link)}</div>
    <p class="sub">Changed something? Edit and send a new link: ${esc(who)}'s copy updates.</p>
    <div class="row"><button class="btn alt small" id="edit" type="button">Edit my answers</button>${S.fromDesk ? `<button class="btn small" id="openDesk" type="button">Preview: open it in Stay Desk</button>` : ""}</div></div>`;
  $("#copyLink").onclick = () => copy(S.link, "Link copied");
  $("#share")?.addEventListener("click", () => navigator.share({ title: "Pet and home details", text: msg }).catch(() => {}));
  $("#edit").onclick = () => go("client");
  $("#openDesk")?.addEventListener("click", () => { S.pending = S.link; go(S.session ? "desk" : "unlock", { fromDesk: false }); });
}

/* =========================================================
   BROOKE'S SIDE: Stay Desk
   ========================================================= */
function viewWelcome() {
  app.innerHTML = `<div class="hero"><h1>Stay Desk</h1>
  <p class="lede">Your clients fill in their pet and home details once. You get a care sheet, a daily checklist, a before-and-after list, ready-to-send texts and calendar reminders for every stay.</p>
  <span class="lock">${icon} Client details are locked to this device with your passphrase.</span></div>
  <div class="pick"><button class="btn hot" id="new" type="button">Set up my Stay Desk</button><button class="btn alt" id="restore" type="button">I already have a backup</button></div>
  ${S.pending ? `<p class="note" style="margin-top:18px">A client sent you a stay. Set up or load your backup to open it.</p>` : ""}`;
  $("#new").onclick = () => go("setup");
  $("#restore").onclick = () => go("unlock", { restoring: true });
}

function profileFields(p = {}) {
  return `<div class="grid">${["name|Your name|Brooke", "business|Business name|", "phone|Your mobile (clients text you here)|", "email|Your email|", "reviewLink|Link for reviews|e.g. your Rover or Google review page", "signoff|Sign texts with|e.g. – Brooke"].map(r => {
    const [k, l, ph] = r.split("|");
    return `<label class="f"><span>${l}</span><input data-p="${k}" value="${esc(p[k] || "")}" ${ph ? `placeholder="${esc(ph)}"` : ""} ${k === "phone" ? 'type="tel"' : k === "email" ? 'type="email"' : ""}></label>`;
  }).join("")}</div>`;
}
const readProfile = () => Object.fromEntries($$("[data-p]").map(i => [i.dataset.p, i.value]));

function viewSetup() {
  app.innerHTML = `<div class="hero"><h1>Set up your Stay Desk</h1><p class="lede">Your phone and email go into the link you send clients, so their details come straight back to you.</p></div>
  <form id="sf" class="card stack" novalidate>${profileFields({ name: "Brooke" })}
  <div class="grid"><label class="f"><span>Passphrase</span><input id="p1" type="password" autocomplete="new-password" minlength="8"><small>At least 8 characters. There's no way to reset it, so write it down somewhere safe.</small></label>
  <label class="f"><span>Type it again</span><input id="p2" type="password" autocomplete="new-password"></label></div>
  <div class="row"><button class="btn hot" type="submit">Create my Stay Desk</button><button class="btn alt" type="button" id="back">Back</button></div></form>`;
  $("#back").onclick = () => go("welcome");
  $("#sf").onsubmit = async e => {
    e.preventDefault();
    const p1 = $("#p1").value, p2 = $("#p2").value;
    if (p1.length < 8) return toast("Use a passphrase of at least 8 characters.");
    if (p1 !== p2) return toast("The two passphrases don't match.");
    const b = $("button[type=submit]", e.target); b.disabled = true; b.textContent = "Creating…";
    try {
      const { session, vault } = await C.createVault(p1, readProfile());
      store.set(VAULT, JSON.stringify(vault));
      S.session = session; touch();
      go("desk"); toast("Stay Desk is ready");
    } catch (err) { toast(err.message); b.disabled = false; b.textContent = "Create my Stay Desk"; }
  };
}

function viewUnlock() {
  const has = !!readJSON(VAULT);
  app.innerHTML = `<div class="hero"><h1>${has && !S.restoring ? "Unlock Stay Desk" : "Load your backup"}</h1>
  ${S.pending ? `<p class="note">A client sent you a stay. Unlock to open it.</p>` : ""}</div>
  ${has && !S.restoring ? `<form id="uf" class="card stack"><label class="f"><span>Passphrase</span><input id="pw" type="password" autocomplete="current-password" autofocus></label>
  <div class="row"><button class="btn hot" type="submit">Unlock</button></div></form>` : ""}
  <details class="more card" ${has && !S.restoring ? "" : "open"}><summary>Load a backup from another device</summary>
  <div class="stack" style="margin-top:10px"><p class="sub">Pick the backup file, or paste the backup text. Then enter its passphrase.</p>
  <input type="file" id="bf" accept=".json,application/json"><textarea id="bt" placeholder="…or paste the backup text here"></textarea>
  <label class="f"><span>Backup passphrase</span><input id="bpw" type="password" autocomplete="current-password"></label>
  <div class="row"><button class="btn" id="load" type="button">Load backup</button>${!has ? `<button class="btn alt" id="back" type="button">Back</button>` : ""}</div></div></details>
  ${has ? `<details class="more"><summary>Forgot the passphrase?</summary><div class="stack"><p class="sub">Without it, nothing on this device can be opened. You can erase this Stay Desk and set up a new one; clients will need your new link.</p>
  <label class="f"><span>Type ERASE to confirm</span><input id="er"></label><div><button class="btn danger small" id="erase" type="button">Erase and start over</button></div></div></details>` : ""}`;
  $("#uf")?.addEventListener("submit", async e => {
    e.preventDefault();
    const b = $("button", e.target); b.disabled = true; b.textContent = "Unlocking…";
    try { S.session = await C.unlockVault(readJSON(VAULT), $("#pw").value); touch(); go("desk"); }
    catch (err) { toast(err.message); b.disabled = false; b.textContent = "Unlock"; $("#pw").select(); }
  });
  $("#bf").onchange = async e => { const f = e.target.files[0]; if (f) $("#bt").value = await f.text(); };
  $("#load").onclick = async () => {
    try {
      const v = JSON.parse($("#bt").value);
      S.session = await C.unlockVault(v, $("#bpw").value);
      store.set(VAULT, JSON.stringify(v)); touch(); S.restoring = false; go("desk"); toast("Backup loaded");
    } catch (err) { toast(err instanceof SyntaxError ? "That doesn't look like a Stay Desk backup." : err.message); }
  };
  $("#back")?.addEventListener("click", () => go("welcome", { restoring: false }));
  $("#erase")?.addEventListener("click", () => {
    if ($("#er").value.trim() !== "ERASE") return toast("Type ERASE first.");
    store.del(VAULT); S.session = null; go("welcome"); toast("Erased");
  });
}

/* ---------- saving and locking ---------- */
let saveTimer, idleTimer;
function save(now = false) {
  clearTimeout(saveTimer);
  const run = async () => { if (S.session) store.set(VAULT, JSON.stringify(await C.sealVault(S.session))); };
  return now ? run() : (saveTimer = setTimeout(run, 300));
}
function touch() { clearTimeout(idleTimer); idleTimer = setTimeout(lock, IDLE_MS); }
async function lock() { if (!S.session) return; await save(true); S.session = null; go("unlock"); toast("Locked"); }
["click", "keydown", "touchstart"].forEach(ev => document.addEventListener(ev, () => S.session && touch(), { passive: true }));
const deskTop = () => setTop(`<button type="button" id="tSettings">Settings</button><button type="button" id="tLock">Lock</button>`) || bindTop();
function bindTop() { $("#tSettings").onclick = () => go("settings"); $("#tLock").onclick = lock; }

async function importCode(text) {
  try {
    const sub = await C.open(text, S.session.privateKey, S.session.pub);
    const { stay, replaced } = C.addStay(S.session.data.stays, sub);
    await save(true);
    toast(replaced ? "Updated " + (stay.data.client.name || "the stay") + " with the new details" : "Added " + (stay.data.client.name || "a new stay"));
    go("stay", { stayId: stay.id, tab: "today" });
    return true;
  } catch (err) { toast(err.message); return false; }
}

function viewDesk() {
  if (!S.session) return go("unlock");
  deskTop();
  if (S.pending) { const p = S.pending; S.pending = ""; importCode(p); return; }
  const d = S.session.data, today = todayISO();
  const stays = C.sortStays(d.stays, today);
  const stale = C.staleSecrets(d.stays, today);
  const link = C.clientLink(BASE, S.session.pub, d.profile);
  const invite = "Hi! Before your pet's stay, please fill in this quick form so I have everything I need. It's private: only I can read it. " + link;
  app.innerHTML = `<div class="hero"><h1>Hi ${esc(C.firstName(d.profile.name))}</h1><p class="lede">${stays.length ? "Your stays, newest first." : "No stays yet. Send a client your form link, or try the sample stay."}</p></div>
  ${stale.length ? `<div class="note row" style="justify-content:space-between;margin-bottom:16px"><span>${stale.length} finished ${stale.length > 1 ? "stays still hold" : "stay still holds"} door or alarm codes.</span><button class="btn small" id="wipeStale" type="button">Wipe those codes</button></div>` : ""}
  <ul class="list">${stays.map(st => {
    const s = st.data.stay, status = C.stayStatus(s, today), gaps = C.findGaps(st.data).length;
    return `<li><button class="stay" type="button" data-open="${esc(st.id)}"><b>${esc(st.data.client.name || "Client")}: ${esc(C.petNames(st.data.pets))}</b>
    <span class="badge ${status}">${{ now: "On now", upcoming: "Upcoming", done: "Finished", draft: "No dates" }[status]}</span>
    <small>${esc(C.fmtRange(s))} · ${esc(s.services.map(k => C.SERVICES[k]).join(", ") || "Service not set")}${st.sample ? " · Sample" : ""}</small>
    ${gaps ? `<span class="badge warn">${gaps} to ask</span>` : ""}</button></li>`;
  }).join("")}</ul>
  <section class="card stack" style="margin-top:22px"><h2>Add a stay</h2><p class="sub">Paste the link a client sent you. Tapping the link on this device works too.</p>
  <textarea id="paste" rows="3" placeholder="Paste the client's link here"></textarea><div class="row"><button class="btn" id="add" type="button">Open the stay</button><button class="btn alt small" id="sample" type="button">Try a sample stay</button></div></section>
  <section class="card stack"><h2>Your client form link</h2><p class="sub">Send it to every new client, or after a booking on Rover. Their answers come back locked to you.</p>
  <div class="linkbox">${esc(link)}</div>
  <div class="row"><button class="btn hot" id="copyInvite" type="button">Copy a ready-to-send message</button><button class="btn alt small" id="copyLink" type="button">Copy just the link</button>
  <a class="btn alt small" href="${esc(C.smsLink("", invite))}">Text it</a><button class="btn alt small" id="preview" type="button">See what clients see</button></div></section>`;
  app.onclick = e => { const b = e.target.closest("[data-open]"); if (b) go("stay", { stayId: b.dataset.open, tab: "today" }); };
  $("#add").onclick = () => importCode($("#paste").value);
  $("#sample").onclick = async () => {
    const s = JSON.parse(JSON.stringify(SAMPLE));
    const st = new Date(); st.setDate(st.getDate() + 3); const en = new Date(st); en.setDate(en.getDate() + 3);
    s.stay.start = C.isoDate(st); s.stay.end = C.isoDate(en); s.client.name = "Dana Whitfield (sample)";
    const { stay } = C.addStay(d.stays, s); stay.sample = true; await save(true); go("stay", { stayId: stay.id, tab: "today" });
  };
  $("#copyInvite").onclick = () => copy(invite, "Message copied");
  $("#copyLink").onclick = () => copy(link, "Link copied");
  $("#preview").onclick = () => { S.target = { to: S.session.pub, name: d.profile.name, phone: d.profile.phone, email: d.profile.email }; go("client", { fromDesk: true }); };
  $("#wipeStale")?.addEventListener("click", async () => { stale.forEach(st => C.wipeStay(st)); await save(true); go("desk"); toast("Codes wiped"); });
}

/* ---------- one stay ---------- */
const TABS = [["today", "Today"], ["plan", "Daily plan"], ["before", "Before and after"], ["sheet", "Care sheet"], ["msgs", "Texts"], ["cal", "Calendar"], ["notes", "Notes"]];

function viewStay() {
  if (!S.session) return go("unlock");
  const st = S.session.data.stays.find(x => x.id === S.stayId);
  if (!st) return go("desk");
  deskTop();
  const sub = st.data, s = sub.stay, today = todayISO(), status = C.stayStatus(s, today);
  const gaps = C.findGaps(sub);
  app.innerHTML = `<button class="mini" id="back" type="button">← All stays</button>
  <div class="hero" style="margin-top:14px"><h1>${esc(sub.client.name || "Client")}: ${esc(C.petNames(sub.pets))}</h1>
  <p class="lede">${esc(C.fmtRange(s))} · ${esc(s.services.map(k => C.SERVICES[k]).join(", "))}${sub.home.address ? " · " + esc(sub.home.address) : ""}</p>
  <div class="row">${sub.client.phone ? `<a class="btn small" href="tel:${esc(sub.client.phone.replace(/[^\d+]/g, ""))}">Call ${esc(C.firstName(sub.client.name))}</a><a class="btn alt small" href="${esc(C.smsLink(sub.client.phone, ""))}">Text</a>` : ""}<span class="sub">${esc(sub.client.phone)}</span></div></div>
  ${gaps.length ? `<div class="note stack" style="margin-bottom:8px"><span><b>Still missing:</b> ${esc(gaps.join("; "))}.</span><div class="row">${sub.client.phone ? `<a class="btn small" href="${esc(C.smsLink(sub.client.phone, C.buildMessages(sub, S.session.data.profile).confirm))}">Text ${esc(C.firstName(sub.client.name))} to ask</a>` : ""}<button class="btn alt small" type="button" id="copyAsk">Copy the ask</button></div></div>` : ""}
  <div class="tabs" role="tablist">${TABS.map(([k, l]) => `<button role="tab" type="button" data-tab="${k}" aria-selected="${S.tab === k}">${l}</button>`).join("")}</div>
  <div id="pane"></div>`;
  $("#back").onclick = () => go("desk");
  $("#copyAsk")?.addEventListener("click", () => copy(C.buildMessages(sub, S.session.data.profile).confirm, "Message copied"));
  $$("[data-tab]").forEach(b => (b.onclick = () => { S.tab = b.dataset.tab; $$("[data-tab]").forEach(x => x.setAttribute("aria-selected", x === b)); pane(st, status, today); }));
  pane(st, status, today);
}

function taskRows(st, tasks) {
  return tasks.map(t => `<label class="task${t.time ? "" : " nt"}${st.checks[t.id] ? " done" : ""}"><input type="checkbox" data-check="${esc(t.id)}" ${st.checks[t.id] ? "checked" : ""}>${t.time ? `<time>${esc(C.fmtTime(t.time))}</time>` : ""}<span>${esc(t.text)}</span></label>`).join("");
}
function dayBlock(st, day, open = true) {
  const done = day.tasks.filter(t => st.checks[t.id]).length;
  return `<section class="day"><h3>${esc(C.fmtDate(day.date, true))}<small>${done} of ${day.tasks.length} done</small></h3><div class="bar"><i style="width:${day.tasks.length ? Math.round(done / day.tasks.length * 100) : 0}%"></i></div>${open ? taskRows(st, day.tasks) : ""}</section>`;
}
function bindChecks(st, root) {
  root.onchange = e => {
    const c = e.target.closest("[data-check]"); if (!c) return;
    st.checks[c.dataset.check] = c.checked; if (!c.checked) delete st.checks[c.dataset.check];
    c.closest(".task")?.classList.toggle("done", c.checked); save();
    const sec = c.closest(".day"); if (sec) { const all = $$("[data-check]", sec), n = all.filter(x => x.checked).length; $("h3 small", sec).textContent = n + " of " + all.length + " done"; $(".bar i", sec).style.width = Math.round(n / all.length * 100) + "%"; }
  };
}

function pane(st, status, today) {
  const p = $("#pane"), sub = st.data, prof = S.session.data.profile, who = C.firstName(sub.client.name) || "the client";
  const plan = C.buildPlan(sub);
  p.onchange = null; p.onclick = null;
  if (S.tab === "today") {
    const day = plan.find(d => d.date === today) || (status === "upcoming" ? plan[0] : plan.at(-1));
    const pets = sub.pets.map(pt => `<div class="card stack" data-rp="${esc(pt.name)}"><h3>${esc(pt.name)}</h3>
      ${rChoice("ate", "Ate", [["all", "All of it"], ["some", "Some"], ["none", "Skipped"]])}
      ${rChoice("potty", "Potty", [["went", "Went"], ["pee and poop", "Pee and poop"]])}
      ${pt.species === "dog" ? rChoice("walk", "Walk", [["short walk", "Short"], ["long walk", "Long"]]) : ""}
      <div class="chips">${pt.meds.length ? `<label class="chip"><input type="checkbox" data-r="meds">Meds given</label>` : ""}<label class="chip"><input type="checkbox" data-r="play">Played</label></div>
      ${rChoice("mood", "Mood", [["happy", "Happy"], ["relaxed", "Relaxed"], ["a little mopey", "Missing you"]])}</div>`).join("");
    p.innerHTML = (day ? `<p class="sub">${status === "now" ? "Today's list." : status === "upcoming" ? "The stay hasn't started. Here's the first day." : "The stay is over. Here's the last day."}</p>${dayBlock(st, day)}` : `<p class="note">Add stay dates to see a daily list.</p>`) +
      `<section class="stack" style="margin-top:22px"><h2>Send an update</h2><p class="sub">Tap what happened and it writes the text for you.</p><div class="pick">${pets}</div>
      <label class="f"><span>Anything to add</span><textarea id="rnote" placeholder="e.g. Juniper found a new favorite sunny spot"></textarea></label>
      <label class="f msg"><span>Your text</span><textarea id="rout"></textarea></label>
      <div class="row">${sub.client.phone ? `<a class="btn hot" id="rsend" href="#">Text it to ${esc(who)}</a>` : ""}<button class="btn alt" id="rcopy" type="button">Copy</button></div>
      <p class="sub">Attach your photos in Messages before you send.</p></section>`;
    bindChecks(st, p);
    const build = () => {
      const pets = {};
      $$("[data-rp]", p).forEach(card => { const r = {}; $$("[data-rc]", card).forEach(g => { const v = $("input:checked", g); if (v) r[g.dataset.rc] = v.value; }); $$("[data-r]", card).forEach(c => { if (c.checked) r[c.dataset.r] = true; }); pets[card.dataset.rp] = r; });
      const h = new Date().getHours();
      $("#rout").value = C.buildReport(sub, { when: h < 12 ? "this morning" : h < 17 ? "this afternoon" : "tonight", pets, note: $("#rnote").value }, prof);
      const a = $("#rsend"); if (a) a.href = C.smsLink(sub.client.phone, $("#rout").value);
    };
    const onCheck = p.onchange; p.onchange = e => { onCheck(e); if (e.target.closest("[data-rp]")) build(); };
    $("#rnote").oninput = build;
    $("#rout").oninput = () => { const a = $("#rsend"); if (a) a.href = C.smsLink(sub.client.phone, $("#rout").value); };
    $("#rcopy").onclick = () => copy($("#rout").value, "Update copied");
    build();
  } else if (S.tab === "plan") {
    p.innerHTML = plan.length ? plan.map(d => dayBlock(st, d)).join("") : `<p class="note">Add stay dates to see the daily plan.</p>`;
    bindChecks(st, p);
  } else if (S.tab === "before") {
    const list = items => items.map(t => `<label class="task nt${st.checks[t.id] ? " done" : ""}"><input type="checkbox" data-check="${esc(t.id)}" ${st.checks[t.id] ? "checked" : ""}><span>${esc(t.text)}</span></label>`).join("");
    const prep = C.buildPrep(sub), out = C.buildCheckout(sub);
    p.innerHTML = `<section class="day"><h3>Before the stay<small></small></h3><div class="bar"><i></i></div>${list(prep)}</section><section class="day"><h3>Checkout<small></small></h3><div class="bar"><i></i></div>${list(out)}</section>`;
    $$(".day", p).forEach(sec => { const all = $$("[data-check]", sec), n = all.filter(x => x.checked).length; $("h3 small", sec).textContent = n + " of " + all.length + " done"; $(".bar i", sec).style.width = Math.round(n / all.length * 100) + "%"; });
    bindChecks(st, p);
  } else if (S.tab === "sheet") {
    p.innerHTML = sheetHTML(sub) + `<div class="row" style="margin-top:16px"><button class="btn" id="cs1" type="button">Copy for a backup sitter (no codes)</button><button class="btn alt" id="cs2" type="button">Copy with codes</button></div>`;
    p.onclick = e => { const b = e.target.closest("[data-reveal]"); if (!b) return; const k = b.dataset.reveal; S.reveal[k] = !S.reveal[k]; b.previousElementSibling.textContent = S.reveal[k] ? sub.home[k] : "••••"; b.textContent = S.reveal[k] ? "Hide" : "Show"; };
    $("#cs1").onclick = () => copy(C.careSheetText(sub), "Care sheet copied, without codes");
    $("#cs2").onclick = () => copy(C.careSheetText(sub, { secrets: true }), "Care sheet copied, with codes");
  } else if (S.tab === "msgs") {
    const m = C.buildMessages(sub, prof);
    const names = { confirm: "Confirm the booking", dayBefore: "The day before", arrival: "When you arrive", wrapUp: "When you leave", review: "Ask for a review" };
    p.innerHTML = `<p class="sub">Drafts in your voice. Edit any of them, then send from your phone.</p>` + Object.entries(names).map(([k, l]) => `<div class="card stack msg"><h3>${l}</h3><textarea data-m="${k}">${esc(m[k])}</textarea>
      <div class="row">${sub.client.phone ? `<a class="btn small" data-send="${k}" href="${esc(C.smsLink(sub.client.phone, m[k]))}">Text ${esc(who)}</a>` : ""}${sub.client.email ? `<a class="btn alt small" data-mail="${k}" href="${esc(C.mailLink(sub.client.email, l, m[k]))}">Email</a>` : ""}<button class="btn alt small" data-copy="${k}" type="button">Copy</button></div></div>`).join("");
    p.oninput = e => { const t = e.target.closest("[data-m]"); if (!t) return; const k = t.dataset.m; const a = $(`[data-send=${k}]`, p); if (a) a.href = C.smsLink(sub.client.phone, t.value); const ml = $(`[data-mail=${k}]`, p); if (ml) ml.href = C.mailLink(sub.client.email, names[k], t.value); };
    p.onclick = e => { const b = e.target.closest("[data-copy]"); if (b) copy($(`[data-m=${b.dataset.copy}]`, p).value, "Copied"); };
  } else if (S.tab === "cal") {
    const ev = C.buildCalendarEvents(sub);
    const ics = C.buildICS(sub, { id: st.id });
    const g = e2 => "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + encodeURIComponent(e2.title) + "&dates=" + e2.date.replace(/-/g, "") + "T" + e2.start.replace(":", "") + "00/" + e2.date.replace(/-/g, "") + "T" + e2.end.replace(":", "") + "00&ctz=America/Denver&details=" + encodeURIComponent(e2.desc);
    const se = ev.filter(e2 => /^(Start|Checkout)/.test(e2.title));
    p.innerHTML = `<div class="card stack"><h2>Add every reminder at once</h2><p class="sub">${ev.length} reminders: each feeding, med and walk time, bins night, a nudge to text the day before, a nightly update, a review ask, and a nudge to wipe codes a week after. Door and alarm codes never go into your calendar.</p>
      <div class="row"><button class="btn hot" id="ics" type="button">Add to my calendar</button><button class="btn alt small" id="icsCopy" type="button">Copy the calendar file</button></div>
      <p class="sub">On iPhone, open the saved file and tap Add All. In Google Calendar on a computer, use Settings, Import.</p></div>
      ${se.length ? `<div class="card stack"><h3>Just the start and finish</h3><div class="row">${se.map(e2 => `<a class="btn alt small" href="${esc(g(e2))}" target="_blank" rel="noopener">${esc(e2.title.split(":")[0])} in Google Calendar</a>`).join("")}</div></div>` : ""}
      <div class="card"><h3>What gets added</h3>${ev.slice(0, 40).map(e2 => `<div class="task nt"><span></span><span><b>${esc(C.fmtDate(e2.date))}, ${esc(C.fmtTime(e2.start))}</b> · ${esc(e2.title)}</span></div>`).join("")}${ev.length > 40 ? `<p class="sub">…and ${ev.length - 40} more.</p>` : ""}</div>`;
    const fname = "stay-" + (C.firstName(sub.client.name) || "client").toLowerCase().replace(/[^a-z0-9]+/g, "") + "-" + (sub.stay.start || "dates") + ".ics";
    $("#ics").onclick = () => download(fname, ics, "text/calendar");
    $("#icsCopy").onclick = () => copy(ics, "Calendar file copied");
  } else if (S.tab === "notes") {
    p.innerHTML = `<div class="card stack"><label class="f"><span>Your private notes</span><textarea id="bn" rows="6" placeholder="Meet and greet notes, what to do differently next time…">${esc(st.notes)}</textarea><small>Only you see these. Saved as you type.</small></label></div>
      <div class="card stack"><h3>Door and alarm codes</h3><p class="sub">${C.hasSecrets(sub) ? "Wiping removes the codes and Wi-Fi password but keeps the pet and house details for next time." : st.wipedAt ? "Codes were wiped on " + esc(new Date(st.wipedAt).toLocaleDateString()) + "." : "This stay holds no codes."}</p>
      ${C.hasSecrets(sub) ? `<div><button class="btn" id="wipe" type="button">Wipe the codes</button></div>` : ""}</div>
      <div class="card stack"><h3>Delete this stay</h3><p class="sub">Removes everything about it from this device.</p><label class="f"><span>Type DELETE to confirm</span><input id="dc"></label><div><button class="btn danger small" id="del" type="button">Delete the stay</button></div></div>
      <p class="sub">Received ${esc(new Date(st.receivedAt).toLocaleString())}.${sub.sentAt ? " Sent by the client " + esc(new Date(sub.sentAt).toLocaleString()) + "." : ""}</p>`;
    $("#bn").oninput = e => { st.notes = e.target.value; save(); };
    $("#wipe")?.addEventListener("click", async () => { C.wipeStay(st); await save(true); go("stay", { tab: "notes", keepScroll: true }); toast("Codes wiped"); });
    $("#del").onclick = async () => {
      if ($("#dc").value.trim() !== "DELETE") return toast("Type DELETE first.");
      const list = S.session.data.stays; list.splice(list.indexOf(st), 1); await save(true); go("desk"); toast("Stay deleted");
    };
  }
}
function rChoice(key, label, opts) {
  const n = "r" + Math.random().toString(36).slice(2, 8);
  return `<div data-rc="${key}"><span class="sub">${label}</span><div class="chips">${opts.map(([v, t]) => `<label class="chip"><input type="radio" name="${n}" value="${esc(v)}">${t}</label>`).join("")}</div></div>`;
}

function sheetHTML(sub) {
  const row = (k, v) => (v ? `<dt>${k}</dt><dd>${esc(v)}</dd>` : "");
  const secret = (k, label) => (sub.home[k] ? `<dt>${label}</dt><dd><span class="code">${S.reveal[k] ? esc(sub.home[k]) : "••••"}</span> <button class="reveal" type="button" data-reveal="${k}">${S.reveal[k] ? "Hide" : "Show"}</button></dd>` : "");
  const h = sub.home, e = sub.emergency, c = sub.client;
  const pets = sub.pets.map(p => `<div class="card"><h3>${esc(p.name)} <span class="sub">${esc([p.species, p.breed, p.age, p.weight].filter(Boolean).join(", "))}</span></h3><dl class="sheet" style="margin-top:10px">
    ${row("Food", [p.food.amount, p.food.brand].filter(Boolean).join(" of "))}${row("Mealtimes", p.food.times.map(C.fmtTime).join(", "))}${row("Food is kept", p.food.where)}${row("Feeding notes", p.food.notes)}
    ${row("Treats", p.treats)}${row("Allergies", p.allergies)}
    ${p.meds.map(m => row("Medication", [m.name, m.dose, m.how, m.times.map(C.fmtTime).join(", ")].filter(Boolean).join(" · "))).join("")}
    ${row("Walks", p.walks.times.map(C.fmtTime).join(", "))}${row("Leash and gear", p.walks.gear)}${row("Walk notes", p.walks.notes)}
    ${row("Potty", p.potty)}${row("Personality", p.behavior)}${row("Fears", p.fears)}${row("Escape risk", p.escape)}${row("Sleeps", p.sleep)}${row("Allowed", p.allowed)}
    ${row("Vet", [p.vet.name, p.vet.phone, p.vet.address].filter(Boolean).join(", "))}${row("Microchip", p.microchip)}${row("Notes", p.notes)}</dl></div>`).join("");
  return `<div class="card"><h3>People</h3><dl class="sheet" style="margin-top:10px">${row("Client", [c.name, c.phone, c.email].filter(Boolean).join(", "))}${row("Also reach", [c.partner.name, c.partner.phone].filter(Boolean).join(", "))}
    ${row("Updates", [c.updates === "email" ? "By email" : c.updates === "text" ? "By text" : "", c.photos].filter(Boolean).join(". "))}
    ${row("Emergency contact", [e.contact.name, e.contact.relation, e.contact.phone].filter(Boolean).join(", "))}${row("Emergency vet", [e.erVet.name, e.erVet.phone].filter(Boolean).join(", "))}
    ${row("Urgent vet care", e.authorize === "yes" ? "OK to take them in" + (e.limit ? ", up to " + e.limit : "") : e.authorize === "call" ? "Keep calling the client first" + (e.limit ? " (limit " + e.limit + ")" : "") : "")}
    <dt>In an emergency</dt><dd>Call 911 for people. For a pet, call the vet above, then the client.</dd></dl></div>
    ${pets}
    <div class="card"><h3>Home</h3><dl class="sheet" style="margin-top:10px">${row("Address", h.address)}${row("Getting in", h.access)}
    ${secret("doorCode", "Door code")}${secret("lockboxCode", "Lockbox code")}${secret("garageCode", "Garage code")}${secret("alarmCode", "Alarm code")}${row("Alarm", h.alarmNotes)}
    ${row("Wi-Fi", h.wifiName)}${secret("wifiPass", "Wi-Fi password")}${row("Thermostat", h.thermostat)}
    ${row("Trash", (h.trashDays.length ? "Pickup " + h.trashDays.map(d => C.WEEKDAYS[d]).join(", ") + (h.trashNightBefore ? ", out the night before" : "") : "") + (h.trashNotes ? ". " + h.trashNotes : ""))}
    ${row("Mail", h.mail)}${row("Plants", (h.plantDays.length ? h.plantDays.map(d => C.WEEKDAYS[d]).join(", ") + ": " : "") + h.plants)}${row("Lights", h.lights)}
    ${row("Off limits", h.offLimits)}${row("Parking", h.parking)}${row("Water and breaker", h.shutoffs)}${row("Quirks", h.quirks)}${row("Key at the end", h.leaveKey)}</dl></div>
    ${sub.stay.notes || sub.extras ? `<div class="card"><h3>From ${esc(C.firstName(c.name) || "the client")}</h3><dl class="sheet" style="margin-top:10px">${row("About the trip", sub.stay.notes)}${row("Anything else", sub.extras)}</dl></div>` : ""}`;
}

/* ---------- settings ---------- */
function viewSettings() {
  if (!S.session) return go("unlock");
  deskTop();
  app.innerHTML = `<button class="mini" id="back" type="button">← All stays</button>
  <div class="hero" style="margin-top:14px"><h1>Settings</h1></div>
  <form class="card stack" id="pf"><h2>About you</h2>${profileFields(S.session.data.profile)}<div><button class="btn" type="submit">Save</button></div>
  <p class="sub">Changing your phone or email changes your client form link, so send clients the new one. Old links keep working.</p></form>
  <div class="card stack"><h2>Backup and other devices</h2><p class="sub">Everything lives on this device only. Save a backup now and then, and use it to open your Stay Desk on another phone or computer. The backup is locked with your passphrase.</p>
  <div class="row"><button class="btn" id="bk" type="button">Save a backup file</button><button class="btn alt small" id="bkc" type="button">Copy backup text</button></div></div>
  <form class="card stack" id="cp"><h2>Change passphrase</h2><div class="grid"><label class="f"><span>New passphrase</span><input type="password" id="n1" autocomplete="new-password"></label><label class="f"><span>Type it again</span><input type="password" id="n2" autocomplete="new-password"></label></div><div><button class="btn alt" type="submit">Change it</button></div></form>`;
  $("#back").onclick = () => go("desk");
  $("#pf").onsubmit = async e => { e.preventDefault(); S.session.data.profile = C.cleanProfile(readProfile()); await save(true); toast("Saved"); };
  const backup = async () => JSON.stringify(await C.sealVault(S.session));
  $("#bk").onclick = async () => download("stay-desk-backup-" + todayISO() + ".json", await backup(), "application/json");
  $("#bkc").onclick = async () => copy(await backup(), "Backup copied");
  $("#cp").onsubmit = async e => {
    e.preventDefault();
    if ($("#n1").value !== $("#n2").value) return toast("The two passphrases don't match.");
    try { store.set(VAULT, JSON.stringify(await C.changePassphrase(S.session, $("#n1").value))); toast("Passphrase changed"); e.target.reset(); }
    catch (err) { toast(err.message); }
  };
}

window.__stayDesk = { S, go, collectForm, fillForm, importCode, store };
start();
}
