/* Brooke's Stay Desk: core logic (no DOM). Used by app.js in the browser and by the tests in Node.
   Everything here is pure functions plus Web Crypto, so it runs the same in both places. */

export const APP_VERSION = 1;
export const SECRET_FIELDS = ["lockboxCode", "doorCode", "garageCode", "alarmCode", "wifiPass"];
export const SERVICES = {
  overnight: "Overnight stays",
  house: "House sitting",
  dropin: "Drop-in visits",
  walk: "Dog walks"
};
export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const te = new TextEncoder();
const td = new TextDecoder();
const subtle = () => {
  const s = globalThis.crypto && globalThis.crypto.subtle;
  if (!s) throw new Error("This browser can't encrypt. Open the link in Safari or Chrome.");
  return s;
};

/* ---------- bytes and text ---------- */

export function b64u(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function unb64u(str) {
  const clean = String(str).trim().replace(/-/g, "+").replace(/_/g, "/");
  if (!/^[A-Za-z0-9+/]*$/.test(clean)) throw new Error("That code has characters that don't belong in it.");
  const bin = atob(clean + "===".slice((clean.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

async function pump(bytes, ts) {
  const w = ts.writable.getWriter();
  const writing = (async () => { await w.write(bytes); await w.close(); })();
  const r = ts.readable.getReader();
  const chunks = [];
  for (;;) {
    const { value, done } = await r.read();
    if (done) break;
    chunks.push(value);
  }
  await writing;
  return concat(...chunks);
}

export async function deflate(bytes) {
  if (typeof CompressionStream !== "function") return null;
  try { return await pump(bytes, new CompressionStream("deflate-raw")); } catch { return null; }
}

export async function inflate(bytes) {
  if (typeof DecompressionStream !== "function") throw new Error("This browser can't unpack the details. Try Safari or Chrome.");
  return pump(bytes, new DecompressionStream("deflate-raw"));
}

/* ---------- Brooke's key pair and the sealed envelope ---------- */

const CURVE = { name: "ECDH", namedCurve: "P-256" };
const INFO = te.encode("brooke-stay-desk/v1");
const PREFIX = "BSD1.";

export async function makeKeyPair() {
  const kp = await subtle().generateKey(CURVE, true, ["deriveBits"]);
  const pub = new Uint8Array(await subtle().exportKey("raw", kp.publicKey));
  const privJwk = await subtle().exportKey("jwk", kp.privateKey);
  return { pub: b64u(pub), privJwk, privateKey: kp.privateKey };
}

export async function importPrivate(privJwk) {
  return subtle().importKey("jwk", privJwk, CURVE, false, ["deriveBits"]);
}

async function sharedKey(privateKey, otherPubRaw, salt) {
  const other = await subtle().importKey("raw", otherPubRaw, CURVE, false, []);
  const bits = await subtle().deriveBits({ name: "ECDH", public: other }, privateKey, 256);
  const hk = await subtle().importKey("raw", bits, "HKDF", false, ["deriveKey"]);
  return subtle().deriveKey({ name: "HKDF", hash: "SHA-256", salt, info: INFO }, hk, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/* Envelope bytes: [1 version][1 flags][65 sender's one-time public key][12 iv][ciphertext]
   flags bit 1 = deflated. The first 67 bytes are authenticated with the ciphertext. */
export async function seal(obj, recipientPubB64) {
  const recip = unb64u(recipientPubB64);
  if (recip.length !== 65) throw new Error("That client link is incomplete. Ask Brooke for a fresh one.");
  const eph = await subtle().generateKey(CURVE, true, ["deriveBits"]);
  const ephPub = new Uint8Array(await subtle().exportKey("raw", eph.publicKey));
  const key = await sharedKey(eph.privateKey, recip, concat(ephPub, recip));
  let body = te.encode(JSON.stringify(obj));
  const packed = await deflate(body);
  let flags = 0;
  if (packed && packed.length < body.length) { body = packed; flags = 1; }
  const head = concat(new Uint8Array([APP_VERSION, flags]), ephPub);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv, additionalData: head }, key, body));
  return PREFIX + b64u(concat(head, iv, ct));
}

export function extractCode(text) {
  const s = String(text || "").trim();
  const m = s.match(/BSD1\.[A-Za-z0-9_-]+/);
  if (!m) throw new Error("I couldn't find a stay code in that. Paste the whole link the client sent.");
  return m[0];
}

export async function open(codeOrLink, privateKey, myPubB64) {
  const code = extractCode(codeOrLink);
  const bytes = unb64u(code.slice(PREFIX.length));
  if (bytes.length < 80 || bytes[0] !== APP_VERSION) throw new Error("That stay code is damaged or from a newer version.");
  const head = bytes.subarray(0, 67);
  const ephPub = bytes.subarray(2, 67);
  const iv = bytes.subarray(67, 79);
  const ct = bytes.subarray(79);
  const key = await sharedKey(privateKey, ephPub, concat(ephPub, unb64u(myPubB64)));
  let body;
  try {
    body = new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv, additionalData: head }, key, ct));
  } catch {
    throw new Error("This stay wasn't sent to this Stay Desk, or the link got cut off.");
  }
  if (bytes[1] & 1) body = await inflate(body);
  return JSON.parse(td.decode(body));
}

/* ---------- passphrase vault (stays live encrypted in Brooke's browser) ---------- */

export const KDF_ITER = 310000;

export async function passKey(pass, salt, iter = KDF_ITER) {
  const base = await subtle().importKey("raw", te.encode(pass), "PBKDF2", false, ["deriveKey"]);
  return subtle().deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

async function encJSON(key, obj) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv }, key, te.encode(JSON.stringify(obj))));
  return { iv: b64u(iv), ct: b64u(ct) };
}

async function decJSON(key, box) {
  const pt = await subtle().decrypt({ name: "AES-GCM", iv: unb64u(box.iv) }, key, unb64u(box.ct));
  return JSON.parse(td.decode(pt));
}

/* A session is what the app holds in memory while unlocked. */
export async function createVault(pass, profile, iter = KDF_ITER) {
  if (String(pass).length < 8) throw new Error("Use a passphrase of at least 8 characters.");
  const kp = await makeKeyPair();
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const key = await passKey(pass, salt, iter);
  const session = { key, salt: b64u(salt), iter, pub: kp.pub, privJwk: kp.privJwk, privateKey: kp.privateKey, data: { profile: cleanProfile(profile), stays: [] } };
  return { session, vault: await sealVault(session) };
}

export async function sealVault(session) {
  const box = await encJSON(session.key, { privJwk: session.privJwk, data: session.data });
  return { app: "brooke-stay-desk", v: APP_VERSION, salt: session.salt, iter: session.iter, pub: session.pub, ...box, savedAt: new Date().toISOString() };
}

export async function unlockVault(vault, pass) {
  if (!vault || vault.app !== "brooke-stay-desk") throw new Error("That isn't a Stay Desk backup.");
  const key = await passKey(pass, unb64u(vault.salt), vault.iter || KDF_ITER);
  let inner;
  try { inner = await decJSON(key, vault); } catch { throw new Error("That passphrase doesn't match."); }
  const privateKey = await importPrivate(inner.privJwk);
  const data = inner.data || {};
  data.profile = cleanProfile(data.profile);
  data.stays = Array.isArray(data.stays) ? data.stays : [];
  return { key, salt: vault.salt, iter: vault.iter || KDF_ITER, pub: vault.pub, privJwk: inner.privJwk, privateKey, data };
}

export async function changePassphrase(session, newPass, iter = KDF_ITER) {
  if (String(newPass).length < 8) throw new Error("Use a passphrase of at least 8 characters.");
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  session.key = await passKey(newPass, salt, iter);
  session.salt = b64u(salt);
  session.iter = iter;
  return sealVault(session);
}

export function cleanProfile(p = {}) {
  return {
    name: str(p.name, 60) || "Brooke",
    business: str(p.business, 80),
    phone: str(p.phone, 30),
    email: str(p.email, 120),
    reviewLink: str(p.reviewLink, 400),
    signoff: str(p.signoff, 60)
  };
}

/* ---------- links ---------- */

export function clientLink(base, pub, profile) {
  const q = new URLSearchParams();
  q.set("to", pub);
  if (profile.name) q.set("n", profile.name);
  if (profile.phone) q.set("p", profile.phone);
  if (profile.email) q.set("e", profile.email);
  return base + "#" + q.toString();
}

export function stayLink(base, code) {
  return base + "#stay=" + code;
}

export function parseHash(hash) {
  const h = String(hash || "").replace(/^#/, "");
  if (!h) return {};
  if (h.startsWith("stay=")) return { stay: h.slice(5) };
  const q = new URLSearchParams(h);
  if (q.get("to")) return { to: q.get("to"), name: q.get("n") || "", phone: q.get("p") || "", email: q.get("e") || "" };
  return { view: h };
}

/* ---------- the details a client sends ---------- */

function str(v, max = 2000) {
  return typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "";
}
const isTime = t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(parseDate(d));
const times = v => (Array.isArray(v) ? v : []).map(t => str(t, 5)).filter(isTime).sort().slice(0, 8);
const days = v => [...new Set((Array.isArray(v) ? v : []).map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6))].sort();
const person = (p = {}) => ({ name: str(p.name, 80), phone: str(p.phone, 30), relation: str(p.relation, 60) });

export function cleanSubmission(raw = {}) {
  const c = raw.client || {}, s = raw.stay || {}, h = raw.home || {}, e = raw.emergency || {};
  const services = (Array.isArray(s.services) ? s.services : []).filter(k => k in SERVICES);
  const stay = {
    services,
    start: isDate(s.start) ? s.start : "",
    startTime: isTime(s.startTime) ? s.startTime : "",
    end: isDate(s.end) ? s.end : "",
    endTime: isTime(s.endTime) ? s.endTime : "",
    visits: times(s.visits),
    notes: str(s.notes, 1500)
  };
  if (stay.start && stay.end && stay.end < stay.start) [stay.start, stay.end] = [stay.end, stay.start];
  if (stay.start && !stay.end) stay.end = stay.start;
  const pets = (Array.isArray(raw.pets) ? raw.pets : []).slice(0, 8).map(p => {
    p = p || {};
    const f = p.food || {}, w = p.walks || {}, v = p.vet || {};
    return {
      name: str(p.name, 60) || "Pet",
      species: ["dog", "cat", "other"].includes(p.species) ? p.species : "dog",
      breed: str(p.breed, 80), age: str(p.age, 40), weight: str(p.weight, 40),
      food: { brand: str(f.brand, 120), amount: str(f.amount, 120), times: times(f.times), where: str(f.where, 200), notes: str(f.notes, 500) },
      treats: str(p.treats, 300), allergies: str(p.allergies, 300),
      meds: (Array.isArray(p.meds) ? p.meds : []).slice(0, 8).map(m => ({ name: str(m && m.name, 80), dose: str(m && m.dose, 80), how: str(m && m.how, 200), times: times(m && m.times) })).filter(m => m.name),
      walks: { times: times(w.times), gear: str(w.gear, 200), notes: str(w.notes, 500) },
      potty: str(p.potty, 400), behavior: str(p.behavior, 800), fears: str(p.fears, 400),
      escape: str(p.escape, 300), sleep: str(p.sleep, 300), allowed: str(p.allowed, 300),
      vet: { name: str(v.name, 120), phone: str(v.phone, 30), address: str(v.address, 200) },
      microchip: str(p.microchip, 80), notes: str(p.notes, 800)
    };
  });
  const home = {
    address: str(h.address, 200), access: str(h.access, 400),
    lockboxCode: str(h.lockboxCode, 60), doorCode: str(h.doorCode, 60), garageCode: str(h.garageCode, 60),
    alarmCode: str(h.alarmCode, 60), alarmNotes: str(h.alarmNotes, 400),
    wifiName: str(h.wifiName, 80), wifiPass: str(h.wifiPass, 120),
    thermostat: str(h.thermostat, 300),
    trashDays: days(h.trashDays), trashNightBefore: !!h.trashNightBefore, trashNotes: str(h.trashNotes, 300),
    mail: str(h.mail, 300), plantDays: days(h.plantDays), plants: str(h.plants, 400),
    lights: str(h.lights, 300), offLimits: str(h.offLimits, 300), parking: str(h.parking, 200),
    shutoffs: str(h.shutoffs, 300), quirks: str(h.quirks, 800), leaveKey: str(h.leaveKey, 200)
  };
  const emergency = {
    contact: person(e.contact),
    erVet: { name: str(e.erVet && e.erVet.name, 120), phone: str(e.erVet && e.erVet.phone, 30) },
    authorize: ["yes", "call", ""].includes(e.authorize) ? e.authorize : "",
    limit: str(e.limit, 40)
  };
  return {
    app: "brooke-stay-desk", v: APP_VERSION,
    sentAt: str(raw.sentAt, 40) || new Date().toISOString(),
    client: { name: str(c.name, 80), phone: str(c.phone, 30), email: str(c.email, 120), partner: person(c.partner), updates: ["text", "email", ""].includes(c.updates) ? c.updates : "", photos: str(c.photos, 200) },
    stay, pets, home, emergency,
    extras: str(raw.extras, 2000)
  };
}

export function stripSecrets(sub) {
  const out = JSON.parse(JSON.stringify(sub));
  for (const k of SECRET_FIELDS) if (out.home) out.home[k] = "";
  return out;
}
export const hasSecrets = sub => SECRET_FIELDS.some(k => sub.home && sub.home[k]);

/* ---------- dates ---------- */

export function parseDate(d) {
  const [y, m, day] = String(d).split("-").map(Number);
  return new Date(y, m - 1, day);
}
export function isoDate(dt) {
  return dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-" + String(dt.getDate()).padStart(2, "0");
}
export function eachDay(start, end) {
  if (!start) return [];
  const out = [];
  const d = parseDate(start), last = parseDate(end || start);
  while (d <= last && out.length < 120) { out.push(isoDate(d)); d.setDate(d.getDate() + 1); }
  return out;
}
export function fmtDate(d, long = false) {
  const dt = parseDate(d);
  return (long ? WEEKDAY_LONG : WEEKDAYS)[dt.getDay()] + ", " + MONTHS[dt.getMonth()] + " " + dt.getDate();
}
export function fmtTime(t) {
  if (!t) return "";
  let [h, m] = t.split(":").map(Number);
  const ap = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return h + (m ? ":" + String(m).padStart(2, "0") : "") + " " + ap;
}
export function fmtRange(stay) {
  if (!stay.start) return "Dates not set";
  const a = fmtDate(stay.start) + (stay.startTime ? " " + fmtTime(stay.startTime) : "");
  if (stay.end === stay.start) return a + (stay.endTime ? " to " + fmtTime(stay.endTime) : "");
  return a + " to " + fmtDate(stay.end) + (stay.endTime ? " " + fmtTime(stay.endTime) : "");
}
export function stayStatus(stay, today) {
  if (!stay.start) return "draft";
  if (today < stay.start) return "upcoming";
  if (today > stay.end) return "done";
  return "now";
}
const plusDays = (d, n) => { const dt = parseDate(d); dt.setDate(dt.getDate() + n); return isoDate(dt); };

/* ---------- names ---------- */

export const firstName = n => (String(n || "").trim().split(/\s+/)[0] || "");
export function petNames(pets) {
  const n = pets.map(p => p.name).filter(Boolean);
  if (!n.length) return "your pets";
  if (n.length === 1) return n[0];
  return n.slice(0, -1).join(", ") + " and " + n[n.length - 1];
}

/* ---------- the daily plan ---------- */

export function buildPlan(sub) {
  const s = sub.stay, h = sub.home;
  const all = eachDay(s.start, s.end);
  const visitMode = !s.services.some(k => k === "overnight" || k === "house") && s.visits.length > 0;
  return all.map((date, i) => {
    const dow = parseDate(date).getDay();
    const tasks = [];
    const add = (time, kind, text, pet = "") => tasks.push({ id: [date, kind, pet, time || "any", tasks.length].join("|"), time, kind, text, pet });
    if (visitMode) for (const t of s.visits) add(t, "visit", "Visit");
    for (const p of sub.pets) {
      const food = [p.food.amount, p.food.brand].filter(Boolean).join(" of ");
      for (const t of p.food.times) add(t, "feed", "Feed " + p.name + (food ? ": " + food : ""), p.name);
      for (const m of p.meds) {
        const label = "Give " + p.name + " " + m.name + (m.dose ? " (" + m.dose + ")" : "") + (m.how ? ", " + m.how : "");
        if (m.times.length) for (const t of m.times) add(t, "med", label, p.name);
        else add("", "med", label + ". Time not given, check with the client", p.name);
      }
      for (const t of p.walks.times) add(t, "walk", (p.species === "dog" ? "Walk " : "Play and check on ") + p.name, p.name);
      if (!p.food.times.length && p.species !== "other") add("", "feed", "Feed " + p.name + ". Feeding times not given", p.name);
      add("", "water", "Fresh water for " + p.name, p.name);
    }
    if (h.plantDays.includes(dow)) add("", "plants", "Water plants" + (h.plants ? ": " + h.plants : ""));
    if (h.trashDays.length) {
      const tomorrow = (dow + 1) % 7;
      if (h.trashNightBefore && h.trashDays.includes(tomorrow) && i < all.length - 1) add("19:00", "trash", "Bins out to the curb tonight, pickup tomorrow");
      if (!h.trashNightBefore && h.trashDays.includes(dow)) add("07:00", "trash", "Bins out to the curb for pickup today");
      if (h.trashDays.includes(dow)) add("18:00", "trash", "Bring the bins back in");
    }
    if (h.mail) add("", "mail", "Mail and packages: " + h.mail);
    if (h.lights) add("", "lights", "Lights: " + h.lights);
    if (i === 0) add(s.startTime || "", "arrive", "Arrive" + (h.access ? ": " + h.access : "") + ". Check the door and alarm codes work");
    if (i === all.length - 1) add(s.endTime || "", "leave", "Checkout: run the checkout list and send the wrap-up text");
    let kept = tasks;
    if (i === 0 && s.startTime) kept = kept.filter(t => !t.time || t.time >= s.startTime || t.kind === "arrive");
    if (i === all.length - 1 && s.endTime) kept = kept.filter(t => !t.time || t.time <= s.endTime || t.kind === "leave");
    kept.sort((a, b) => (a.time || "99") < (b.time || "99") ? -1 : (a.time || "99") > (b.time || "99") ? 1 : order(a.kind) - order(b.kind));
    return { date, tasks: kept };
  });
}
const ORDER = ["arrive", "visit", "feed", "med", "walk", "water", "trash", "plants", "mail", "lights", "leave"];
const order = k => ORDER.indexOf(k);

/* ---------- what's missing, before the stay, and checkout ---------- */

export function findGaps(sub) {
  const g = [];
  const s = sub.stay;
  if (!s.start) g.push("stay dates");
  if (!sub.client.phone) g.push("their phone number");
  if (!sub.emergency.contact.name || !sub.emergency.contact.phone) g.push("a local emergency contact");
  if (!sub.pets.length) g.push("their pets' details");
  for (const p of sub.pets) {
    if (!p.vet.phone) g.push(p.name + "'s vet and vet phone");
    if (!p.food.times.length) g.push(p.name + "'s feeding times");
    for (const m of p.meds) if (!m.times.length) g.push("when to give " + p.name + "'s " + m.name);
  }
  if (!sub.home.access) g.push("how to get in the house");
  if (!sub.emergency.authorize) g.push("whether you can take a pet to the vet in an emergency, and a spending limit");
  if (s.services.some(k => k === "dropin" || k === "walk") && !s.visits.length) g.push("visit times");
  return [...new Set(g)];
}

export function buildPrep(sub) {
  const c = firstName(sub.client.name) || "the client";
  const out = [];
  const add = (key, text) => out.push({ id: "prep|" + key, text });
  add("confirm", "Confirm dates and times with " + c + ": " + fmtRange(sub.stay));
  add("meet", "Meet and greet: meet " + petNames(sub.pets) + " and walk through the house");
  add("access", "Get the key or code and try it: " + (sub.home.access || "ask how to get in"));
  if (sub.home.alarmCode || sub.home.alarmNotes) add("alarm", "Practice the alarm: " + (sub.home.alarmNotes || "ask how to arm and disarm it"));
  for (const p of sub.pets) {
    add("food|" + p.name, "Find " + p.name + "'s food" + (p.food.where ? " (" + p.food.where + ")" : "") + " and check there's enough for the stay");
    for (const m of p.meds) add("med|" + p.name + "|" + m.name, "Check " + p.name + " has enough " + m.name + " to last the stay");
    if (p.species === "dog") add("gear|" + p.name, "Find " + p.name + "'s leash" + (p.walks.gear ? ": " + p.walks.gear : "") + " and poop bags");
    if (p.vet.name || p.vet.phone) add("vet|" + p.name, "Save " + p.name + "'s vet in your phone: " + [p.vet.name, p.vet.phone].filter(Boolean).join(", "));
  }
  if (sub.emergency.contact.name) add("ec", "Save the emergency contact: " + [sub.emergency.contact.name, sub.emergency.contact.phone].filter(Boolean).join(", "));
  if (sub.emergency.erVet.name || sub.emergency.erVet.phone) add("er", "Save the emergency vet: " + [sub.emergency.erVet.name, sub.emergency.erVet.phone].filter(Boolean).join(", "));
  add("cal", "Add the stay's reminders to your calendar");
  add("msg", "Send " + c + " the confirmation text");
  const gaps = findGaps(sub);
  if (gaps.length) add("gaps", "Ask " + c + " for: " + gaps.join("; "));
  return out;
}

export function buildCheckout(sub) {
  const h = sub.home;
  const out = [];
  const add = (key, text) => out.push({ id: "out|" + key, text });
  add("pets", "Pets fed, watered and settled; litter or yard picked up");
  add("photo", "Take a last photo of " + petNames(sub.pets) + " for the wrap-up text");
  if (h.thermostat) add("temp", "Thermostat: " + h.thermostat);
  if (h.lights) add("lights", "Lights: " + h.lights);
  if (h.trashDays.length) add("bins", "Bins back in from the curb");
  if (h.mail) add("mail", "Mail and packages inside");
  add("doors", "Windows closed, doors locked, garage down");
  if (h.alarmCode || h.alarmNotes) add("alarm", "Alarm set");
  add("key", "Key: " + (h.leaveKey || "leave it where the client asked"));
  add("wrap", "Send the wrap-up text");
  return out;
}

/* ---------- messages Brooke can send (drafts she edits and sends herself) ---------- */

export function buildMessages(sub, profile) {
  const c = firstName(sub.client.name) || "there";
  const pets = petNames(sub.pets);
  const me = firstName(profile.name) || "Brooke";
  const sign = profile.signoff ? "\n" + profile.signoff : "";
  const s = sub.stay;
  const first = s.start ? fmtDate(s.start, true) + (s.startTime ? " at " + fmtTime(s.startTime) : "") : "the first day";
  const last = s.end ? fmtDate(s.end, true) + (s.endTime ? " around " + fmtTime(s.endTime) : "") : "the last day";
  const gaps = findGaps(sub);
  return {
    confirm: "Hi " + c + ", it's " + me + ". Thanks for sending " + pets + "'s details! You're all set: I'll start " + first + " and finish " + last + "." +
      (gaps.length ? " Can you also send me " + gaps.join(", ") + "?" : " I have everything I need.") + sign,
    dayBefore: "Hi " + c + "! Just checking in before tomorrow. I'll be there " + first + ". Anything new with " + pets + " or the house I should know?" + sign,
    arrival: "Hi " + c + ", I'm here and " + pets + (sub.pets.length > 1 ? " are" : " is") + " doing great. I'll send updates as we go. Enjoy your trip!" + sign,
    wrapUp: "All done, " + c + "! " + pets + (sub.pets.length > 1 ? " were" : " was") + " wonderful. Everything's fed and locked up" +
      (sub.home.leaveKey ? ", and the key is " + sub.home.leaveKey : "") + ". Thank you for trusting me with them!" + sign,
    review: "Thanks again for having me watch " + pets + ", " + c + "! If you have a minute, a quick review would mean a lot" +
      (profile.reviewLink ? ": " + profile.reviewLink : ".") + sign
  };
}

export function buildReport(sub, report, profile) {
  const c = firstName(sub.client.name) || "there";
  const lines = [];
  for (const p of sub.pets) {
    const r = (report.pets || {})[p.name] || {};
    const bits = [];
    if (r.ate) bits.push(r.ate === "all" ? "ate everything" : r.ate === "some" ? "ate some of the food" : "skipped a meal");
    if (r.potty) bits.push("potty " + r.potty);
    if (r.walk) bits.push("had a " + r.walk);
    if (r.meds) bits.push("took meds on time");
    if (r.play) bits.push("played");
    if (r.mood) bits.push("is " + r.mood);
    if (bits.length) lines.push(p.name + " " + listJoin(bits) + ".");
  }
  const note = str(report.note, 600);
  const me = profile.signoff ? "\n" + profile.signoff : "";
  return "Update for " + c + (report.when ? " (" + report.when + ")" : "") + ": " + (lines.join(" ") || "All good here.") + (note ? " " + note : "") + me;
}
const listJoin = a => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];

export function smsLink(phone, body) {
  const num = String(phone || "").replace(/[^\d+]/g, "");
  return "sms:" + num + "?&body=" + encodeURIComponent(body);
}
export function mailLink(email, subject, body) {
  return "mailto:" + encodeURIComponent(email || "").replace(/%40/g, "@") + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
}

/* ---------- care sheet as plain text (for a backup sitter or a printout) ---------- */

export function careSheetText(sub, { secrets = false } = {}) {
  const L = [];
  const row = (k, v) => { if (v) L.push(k + ": " + v); };
  const s = sub.stay, h = sub.home, e = sub.emergency;
  L.push("CARE SHEET: " + (sub.client.name || "Client") + " (" + petNames(sub.pets) + ")");
  row("Stay", fmtRange(s));
  row("Services", s.services.map(k => SERVICES[k]).join(", "));
  row("Visit times", s.visits.map(fmtTime).join(", "));
  row("Client", [sub.client.name, sub.client.phone, sub.client.email].filter(Boolean).join(", "));
  row("Also reach", [sub.client.partner.name, sub.client.partner.phone].filter(Boolean).join(", "));
  row("Emergency contact", [e.contact.name, e.contact.relation, e.contact.phone].filter(Boolean).join(", "));
  row("Emergency vet", [e.erVet.name, e.erVet.phone].filter(Boolean).join(", "));
  row("Vet care OK", e.authorize === "yes" ? "Yes, take them in" + (e.limit ? " (up to " + e.limit + ")" : "") : e.authorize === "call" ? "Call the client first" + (e.limit ? " (limit " + e.limit + ")" : "") : "");
  for (const p of sub.pets) {
    L.push("", p.name.toUpperCase() + " (" + [p.species, p.breed, p.age, p.weight].filter(Boolean).join(", ") + ")");
    row("Food", [p.food.amount, p.food.brand].filter(Boolean).join(" of "));
    row("Feeding times", p.food.times.map(fmtTime).join(", "));
    row("Food is kept", p.food.where); row("Feeding notes", p.food.notes);
    row("Treats", p.treats); row("Allergies", p.allergies);
    for (const m of p.meds) row("Medication", [m.name, m.dose, m.how, m.times.map(fmtTime).join(", ")].filter(Boolean).join(", "));
    row("Walks", p.walks.times.map(fmtTime).join(", ")); row("Leash and gear", p.walks.gear); row("Walk notes", p.walks.notes);
    row("Potty", p.potty); row("Behavior", p.behavior); row("Fears", p.fears); row("Escape risk", p.escape);
    row("Sleeps", p.sleep); row("Allowed", p.allowed);
    row("Vet", [p.vet.name, p.vet.phone, p.vet.address].filter(Boolean).join(", "));
    row("Microchip", p.microchip); row("Notes", p.notes);
  }
  L.push("", "HOME");
  const sec = v => (v ? (secrets ? v : "(ask Brooke)") : "");
  row("Address", h.address); row("Getting in", h.access);
  row("Lockbox code", sec(h.lockboxCode)); row("Door code", sec(h.doorCode)); row("Garage code", sec(h.garageCode));
  row("Alarm code", sec(h.alarmCode)); row("Alarm", h.alarmNotes);
  row("Wi-Fi", [h.wifiName, sec(h.wifiPass)].filter(Boolean).join(" / "));
  row("Thermostat", h.thermostat);
  row("Trash", (h.trashDays.length ? "pickup " + h.trashDays.map(d => WEEKDAYS[d]).join(", ") + (h.trashNightBefore ? ", out the night before" : "") : "") + (h.trashNotes ? ". " + h.trashNotes : ""));
  row("Mail", h.mail);
  row("Plants", (h.plantDays.length ? h.plantDays.map(d => WEEKDAYS[d]).join(", ") + ": " : "") + h.plants);
  row("Lights", h.lights); row("Off limits", h.offLimits); row("Parking", h.parking);
  row("Water and breaker", h.shutoffs); row("House quirks", h.quirks); row("When leaving, the key goes", h.leaveKey);
  if (s.notes) L.push("", "STAY NOTES", s.notes);
  if (sub.extras) L.push("", "ANYTHING ELSE", sub.extras);
  L.push("", "Emergency: call 911 for people. For a pet emergency, call the emergency vet above, then the client.");
  return L.join("\n");
}

/* ---------- calendar file ---------- */

const icsEsc = v => String(v).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
function fold(line) {
  const bytes = te.encode(line);
  if (bytes.length <= 75) return line;
  const out = [];
  let cur = "", n = 0;
  for (const ch of line) {
    const len = te.encode(ch).length;
    if (n + len > (out.length ? 74 : 75)) { out.push(cur); cur = ""; n = 0; }
    cur += ch; n += len;
  }
  out.push(cur);
  return out.join("\r\n ");
}
const icsDT = (d, t) => d.replace(/-/g, "") + "T" + t.replace(":", "") + "00";
const addMin = (t, m) => { const [h, mm] = t.split(":").map(Number); const x = Math.min(h * 60 + mm + m, 23 * 60 + 59); return String(Math.floor(x / 60)).padStart(2, "0") + ":" + String(x % 60).padStart(2, "0"); };

const DENVER_TZ = [
  "BEGIN:VTIMEZONE", "TZID:America/Denver",
  "BEGIN:DAYLIGHT", "TZOFFSETFROM:-0700", "TZOFFSETTO:-0600", "TZNAME:MDT", "DTSTART:19700308T020000", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU", "END:DAYLIGHT",
  "BEGIN:STANDARD", "TZOFFSETFROM:-0600", "TZOFFSETTO:-0700", "TZNAME:MST", "DTSTART:19701101T020000", "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU", "END:STANDARD",
  "END:VTIMEZONE"
];

export function buildCalendarEvents(sub, { reminders = true } = {}) {
  const plan = buildPlan(sub);
  const who = firstName(sub.client.name) || "client";
  const pets = petNames(sub.pets);
  const ev = [];
  for (const day of plan) {
    const byTime = new Map();
    for (const t of day.tasks) if (t.time) { if (!byTime.has(t.time)) byTime.set(t.time, []); byTime.get(t.time).push(t); }
    for (const [time, tasks] of byTime) {
      const kinds = new Set(tasks.map(t => t.kind));
      const title = kinds.has("arrive") ? "Start: " + pets + " (" + who + ")" : kinds.has("leave") ? "Checkout: " + pets + " (" + who + ")" :
        (kinds.has("med") ? "Meds + care: " : "Care: ") + pets;
      ev.push({ date: day.date, start: time, end: addMin(time, kinds.has("visit") ? 30 : 15), title, desc: tasks.map(t => "- " + t.text).join("\n"), alarm: 10 });
    }
  }
  if (reminders && sub.stay.start) {
    ev.push({ date: plusDays(sub.stay.start, -1), start: "17:00", end: "17:15", title: "Text " + who + " the day-before check-in", desc: "Open the stay in Stay Desk, then Messages.", alarm: 0 });
    for (const day of plan) ev.push({ date: day.date, start: "19:30", end: "19:40", title: "Send " + who + " today's update", desc: "Stay Desk: Today, then Send an update.", alarm: 0 });
    ev.push({ date: plusDays(sub.stay.end, 1), start: "10:00", end: "10:10", title: "Ask " + who + " for a review", desc: "Stay Desk: Messages, then Review.", alarm: 0 });
    ev.push({ date: plusDays(sub.stay.end, 7), start: "10:00", end: "10:10", title: "Wipe " + who + "'s door and alarm codes", desc: "Stay Desk: open the stay, then Wipe codes.", alarm: 0 });
  }
  return ev;
}

export function buildICS(sub, opts = {}) {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const uidBase = (opts.id || "stay") + "@brooke-stay-desk";
  const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Brooke Stay Desk//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:" + icsEsc("Stay: " + (sub.client.name || "client")), ...DENVER_TZ];
  buildCalendarEvents(sub, opts).forEach((e, i) => {
    L.push("BEGIN:VEVENT", "UID:" + i + "-" + e.date + "-" + e.start.replace(":", "") + "-" + uidBase, "DTSTAMP:" + stamp,
      "DTSTART;TZID=America/Denver:" + icsDT(e.date, e.start), "DTEND;TZID=America/Denver:" + icsDT(e.date, e.end),
      "SUMMARY:" + icsEsc(e.title), "DESCRIPTION:" + icsEsc(e.desc));
    if (opts.location !== false && sub.home.address) L.push("LOCATION:" + icsEsc(sub.home.address));
    L.push("BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + icsEsc(e.title), "TRIGGER:-PT" + e.alarm + "M", "END:VALARM", "END:VEVENT");
  });
  L.push("END:VCALENDAR");
  return L.map(fold).join("\r\n") + "\r\n";
}

/* ---------- stays in Brooke's vault ---------- */

export function newId() {
  return b64u(globalThis.crypto.getRandomValues(new Uint8Array(9)));
}

/* Returns the stay a new submission should replace: same client and overlapping dates. */
export function findMatch(stays, sub) {
  const key = x => (x.client.email || "").toLowerCase() || (x.client.phone || "").replace(/\D/g, "") || (x.client.name || "").toLowerCase();
  const k = key(sub);
  if (!k) return null;
  return stays.find(st => key(st.data) === k && st.data.stay.start && sub.stay.start &&
    st.data.stay.start <= sub.stay.end && sub.stay.start <= st.data.stay.end) || null;
}

export function addStay(stays, sub, now = new Date()) {
  const clean = cleanSubmission(sub);
  const match = findMatch(stays, clean);
  if (match) {
    match.data = clean; match.receivedAt = now.toISOString(); match.wipedAt = "";
    return { stay: match, replaced: true };
  }
  const stay = { id: newId(), receivedAt: now.toISOString(), data: clean, checks: {}, notes: "", wipedAt: "" };
  stays.push(stay);
  return { stay, replaced: false };
}

export function wipeStay(stay, now = new Date()) {
  stay.data = stripSecrets(stay.data);
  stay.wipedAt = now.toISOString();
  return stay;
}

export function staleSecrets(stays, today, days = 7) {
  return stays.filter(st => hasSecrets(st.data) && st.data.stay.end && plusDays(st.data.stay.end, days) <= today);
}

export function sortStays(stays, today) {
  const rank = { now: 0, upcoming: 1, draft: 2, done: 3 };
  return [...stays].sort((a, b) => {
    const sa = stayStatus(a.data.stay, today), sb = stayStatus(b.data.stay, today);
    if (rank[sa] !== rank[sb]) return rank[sa] - rank[sb];
    const da = a.data.stay.start || "", db = b.data.stay.start || "";
    return sa === "done" ? (db < da ? -1 : 1) : (da < db ? -1 : 1);
  });
}
