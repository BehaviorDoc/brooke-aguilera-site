import test from "node:test";
import assert from "node:assert/strict";
import * as C from "../core.js";
import { SAMPLE } from "../sample.js";

const FAST = 1000; // PBKDF2 iterations for tests only; the app uses C.KDF_ITER

test("base64url round trip", () => {
  const b = new Uint8Array(300).map((_, i) => (i * 37) % 256);
  assert.deepEqual(C.unb64u(C.b64u(b)), b);
  assert.throws(() => C.unb64u("abc$"));
});

test("seal and open a stay, link survives being pasted with extra text", async () => {
  const kp = await C.makeKeyPair();
  const sub = C.cleanSubmission(SAMPLE);
  const code = await C.seal(sub, kp.pub);
  assert.match(code, /^BSD1\.[A-Za-z0-9_-]+$/);
  const link = C.stayLink("https://behaviordoc.github.io/brooke-aguilera-site/care/", code);
  const back = await C.open("Here you go! " + link + " thanks", kp.privateKey, kp.pub);
  assert.deepEqual(back, sub);
  assert.ok(link.length < 4000, "link should stay text-message sized, got " + link.length);
  assert.ok(!link.includes("4821") && !link.includes("Juniper"), "nothing readable in the link");
});

test("a stay sealed for someone else, or cut off, is refused", async () => {
  const a = await C.makeKeyPair(), b = await C.makeKeyPair();
  const code = await C.seal({ hi: 1 }, a.pub);
  await assert.rejects(C.open(code, b.privateKey, b.pub), /wasn't sent to this Stay Desk/);
  await assert.rejects(C.open(code.slice(0, -10), a.privateKey, a.pub));
  assert.throws(() => C.extractCode("no code here"), /couldn't find/);
});

test("vault: create, save, unlock, wrong passphrase, change passphrase", async () => {
  const { session, vault } = await C.createVault("correct horse", { name: "Brooke", phone: "720-555-0100" }, FAST);
  assert.equal(vault.app, "brooke-stay-desk");
  assert.ok(!JSON.stringify(vault).includes("720-555-0100"), "profile is inside the encrypted part");
  C.addStay(session.data.stays, SAMPLE);
  const saved = await C.sealVault(session);
  assert.ok(!JSON.stringify(saved).includes("4821"));
  const s2 = await C.unlockVault(saved, "correct horse");
  assert.equal(s2.data.stays.length, 1);
  assert.equal(s2.data.profile.phone, "720-555-0100");
  await assert.rejects(C.unlockVault(saved, "wrong horse"), /doesn't match/);
  const v3 = await C.changePassphrase(s2, "battery staple", FAST);
  await assert.rejects(C.unlockVault(v3, "correct horse"), /doesn't match/);
  const s3 = await C.unlockVault(v3, "battery staple");
  // the key pair survives a passphrase change, so old client links still work
  const code = await C.seal({ ok: true }, s3.pub);
  assert.deepEqual(await C.open(code, s3.privateKey, s3.pub), { ok: true });
  await assert.rejects(C.createVault("short", {}, FAST), /at least 8/);
});

test("cleanSubmission drops junk and bad values", () => {
  const s = C.cleanSubmission({ client: { name: "  A  " }, stay: { services: ["overnight", "hack"], start: "2026-12-20", end: "2026-12-18", visits: ["25:00", "09:00"] }, pets: [{ name: "<b>x</b>", species: "lizard", food: { times: ["7am", "07:00"] } }], home: { trashDays: [9, 1, "2", 1] }, emergency: { authorize: "maybe" } });
  assert.equal(s.client.name, "A");
  assert.deepEqual(s.stay.services, ["overnight"]);
  assert.equal(s.stay.start, "2026-12-18"); assert.equal(s.stay.end, "2026-12-20");
  assert.deepEqual(s.stay.visits, ["09:00"]);
  assert.equal(s.pets[0].species, "dog");
  assert.deepEqual(s.pets[0].food.times, ["07:00"]);
  assert.deepEqual(s.home.trashDays, [1, 2]);
  assert.equal(s.emergency.authorize, "");
  assert.equal(s.pets[0].name, "<b>x</b>", "kept as text; the app escapes it when showing it");
});

test("daily plan covers the stay, trims the first and last day, and handles trash night", () => {
  const sub = C.cleanSubmission(SAMPLE);
  const plan = C.buildPlan(sub);
  assert.deepEqual(plan.map(d => d.date), ["2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21"]);
  const d1 = plan[0].tasks;
  assert.equal(d1[0].kind, "arrive");
  assert.ok(!d1.some(t => t.time && t.time < "16:00" && t.kind !== "arrive"), "nothing before arrival");
  assert.ok(d1.some(t => t.text.startsWith("Feed Juniper") && t.time === "17:30"));
  const last = plan[3].tasks;
  assert.ok(!last.some(t => t.time && t.time > "11:00" && t.kind !== "leave"));
  assert.ok(last.some(t => t.kind === "leave"));
  assert.ok(last.some(t => t.kind === "med" && t.time === "07:00"));
  // pickup Saturday Dec 19: bins out Friday night Dec 18, back in Saturday
  assert.ok(plan[0].tasks.some(t => t.kind === "trash" && /tonight/.test(t.text)));
  assert.ok(plan[1].tasks.some(t => t.kind === "trash" && /back in/.test(t.text)));
  assert.ok(plan[1].tasks.some(t => t.kind === "plants"));
  // sorted by time, untimed last
  const times = plan[1].tasks.map(t => t.time || "99");
  assert.deepEqual(times, [...times].sort());
  // ids are unique and stable
  const ids = plan.flatMap(d => d.tasks.map(t => t.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(C.buildPlan(sub).flatMap(d => d.tasks.map(t => t.id)), ids);
});

test("drop-in visits show as visits", () => {
  const sub = C.cleanSubmission({ ...SAMPLE, stay: { services: ["dropin"], start: "2026-12-18", end: "2026-12-18", visits: ["08:00", "17:00"] } });
  const tasks = C.buildPlan(sub)[0].tasks;
  assert.equal(tasks.filter(t => t.kind === "visit").length, 2);
});

test("gaps, prep and checkout lists", () => {
  const full = C.cleanSubmission(SAMPLE);
  assert.deepEqual(C.findGaps(full), []);
  const thin = C.cleanSubmission({ client: { name: "Sam" }, pets: [{ name: "Rex", meds: [{ name: "Apoquel" }] }] });
  const gaps = C.findGaps(thin);
  for (const g of ["stay dates", "their phone number", "a local emergency contact", "Rex's vet and vet phone", "Rex's feeding times", "when to give Rex's Apoquel", "how to get in the house"]) assert.ok(gaps.includes(g), g);
  const prep = C.buildPrep(thin);
  assert.ok(prep.some(p => p.id === "prep|gaps" && p.text.startsWith("Ask Sam for:")));
  const out = C.buildCheckout(full);
  assert.ok(out.some(o => o.text.includes("Alarm set")));
  assert.ok(out.some(o => o.text.startsWith("Thermostat")));
});

test("messages and the daily report read naturally", () => {
  const sub = C.cleanSubmission(SAMPLE);
  const m = C.buildMessages(sub, C.cleanProfile({ name: "Brooke Aguilera", reviewLink: "https://example.com/review" }));
  assert.match(m.confirm, /^Hi Dana, it's Brooke\. .*Juniper and Pickle.*Friday, Dec 18 at 4 PM.*I have everything I need\.$/);
  assert.match(m.arrival, /Juniper and Pickle are doing great/);
  assert.match(m.review, /https:\/\/example\.com\/review$/);
  const r = C.buildReport(sub, { when: "Saturday evening", pets: { Juniper: { ate: "all", walk: "long walk", meds: true, mood: "happy and sleepy" }, Pickle: { ate: "some" } }, note: "Pickle came out to say hi!" }, C.cleanProfile({}));
  assert.equal(r, "Update for Dana (Saturday evening): Juniper ate everything, had a long walk, took meds on time and is happy and sleepy. Pickle ate some of the food. Pickle came out to say hi!");
  assert.equal(C.smsLink("(720) 555-0142", "a b&c"), "sms:7205550142?&body=a%20b%26c");
});

test("care sheet hides codes unless asked", () => {
  const sub = C.cleanSubmission(SAMPLE);
  const safe = C.careSheetText(sub);
  assert.ok(!safe.includes("4821") && !safe.includes("1357") && !safe.includes("sample-wifi-pass"));
  assert.match(safe, /Door code: \(ask Brooke\)/);
  const full = C.careSheetText(sub, { secrets: true });
  assert.match(full, /Door code: 4821/);
  assert.match(full, /Emergency: call 911/);
});

test("calendar file is valid-looking iCalendar with folded lines", () => {
  const sub = C.cleanSubmission(SAMPLE);
  const ics = C.buildICS(sub, { id: "abc" });
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n") && ics.endsWith("END:VCALENDAR\r\n"));
  const lines = ics.split("\r\n");
  for (const l of lines) assert.ok(new TextEncoder().encode(l).length <= 75, "line too long: " + l);
  const events = lines.filter(l => l === "BEGIN:VEVENT").length;
  assert.equal(events, lines.filter(l => l === "END:VEVENT").length);
  assert.ok(events > 10);
  assert.ok(ics.includes("DTSTART;TZID=America/Denver:20261218T160000"));
  assert.ok(ics.includes("SUMMARY:Text Dana the day-before check-in"));
  assert.ok(!ics.includes("4821"), "codes never go to the calendar");
  const uids = lines.filter(l => l.startsWith("UID:"));
  assert.equal(new Set(uids).size, uids.length);
});

test("stays: replace on resend, wipe codes, stale code warning, sort", () => {
  const stays = [];
  const a = C.addStay(stays, SAMPLE, new Date("2026-12-01T00:00:00Z"));
  assert.equal(a.replaced, false);
  a.stay.checks["prep|confirm"] = true;
  const b = C.addStay(stays, { ...SAMPLE, extras: "updated" });
  assert.equal(b.replaced, true); assert.equal(stays.length, 1);
  assert.equal(stays[0].data.extras, "updated");
  assert.equal(stays[0].checks["prep|confirm"], true, "checklist progress kept");
  C.addStay(stays, { ...SAMPLE, stay: { ...SAMPLE.stay, start: "2027-02-01", end: "2027-02-03" } });
  assert.equal(stays.length, 2);
  assert.equal(C.staleSecrets(stays, "2026-12-27").length, 0);
  assert.equal(C.staleSecrets(stays, "2026-12-28").length, 1);
  C.wipeStay(stays[0]);
  assert.equal(C.hasSecrets(stays[0].data), false);
  assert.equal(stays[0].data.pets[0].name, "Juniper", "pet details kept for next time");
  const sorted = C.sortStays(stays, "2026-12-19");
  assert.equal(C.stayStatus(sorted[0].data.stay, "2026-12-19"), "now");
});

test("hash parsing", () => {
  assert.deepEqual(C.parseHash("#to=AAA&n=Brooke&p=720"), { to: "AAA", name: "Brooke", phone: "720", email: "" });
  assert.deepEqual(C.parseHash("#stay=BSD1.xyz"), { stay: "BSD1.xyz" });
  assert.deepEqual(C.parseHash(""), {});
  const link = C.clientLink("https://x/care/", "PUB", { name: "Brooke A", phone: "720 555", email: "" });
  assert.deepEqual(C.parseHash(new URL(link).hash), { to: "PUB", name: "Brooke A", phone: "720 555", email: "" });
});
