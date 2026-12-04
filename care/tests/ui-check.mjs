import { JSDOM } from "jsdom";
import fs from "node:fs";
import { webcrypto } from "node:crypto";
// Run: npm i jsdom (in any folder on NODE_PATH), then node tests/ui-check.mjs
const DIR = process.argv[2] || new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const html = fs.readFileSync(DIR + "/index.html", "utf8").replace(/<script type="module"[^>]*><\/script>/, "");
let dom, clipboard = "", errors = [];
function boot(hash = "", ls) {
  dom = new JSDOM(html, { url: "https://behaviordoc.github.io/brooke-aguilera-site/care/" + hash, pretendToBeVisual: true });
  const w = dom.window;
  if (ls) for (const [k, v] of Object.entries(ls)) w.localStorage.setItem(k, v);
  Object.defineProperty(w, "crypto", { value: webcrypto });
  w.CompressionStream = globalThis.CompressionStream; w.DecompressionStream = globalThis.DecompressionStream;
  w.Element.prototype.scrollIntoView = () => {}; w.scrollTo = () => {};
  Object.defineProperty(w.navigator, "clipboard", { value: { writeText: async t => { clipboard = t; } }, configurable: true });
  w.URL.createObjectURL = () => "blob:x"; w.URL.revokeObjectURL = () => {};
  w.addEventListener("error", e => errors.push(e.message));
  for (const k of ["window", "document", "location", "history", "localStorage", "navigator", "HTMLElement", "Event", "Blob", "Image"])
    Object.defineProperty(globalThis, k, { value: w[k], configurable: true, writable: true });
}
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 20000) { const t = Date.now(); while (Date.now() - t < ms) { try { const v = fn(); if (v) return v; } catch {} await wait(25); } throw new Error("timeout: " + fn); }
const $ = s => dom.window.document.querySelector(s), $$ = s => [...dom.window.document.querySelectorAll(s)];
const click = s => { const el = typeof s === "string" ? $(s) : s; if (!el) throw new Error("missing " + s); el.click(); };
const submit = s => $(s).dispatchEvent(new dom.window.Event("submit", { cancelable: true, bubbles: true }));
const h1 = () => $("h1")?.textContent;
const toast = () => $("#toast").textContent;
let n = 0; const ok = (c, m) => { n++; if (!c) { console.log("FAIL", m); process.exitCode = 1; } else console.log("ok", m); };
let v = 0; const imp = () => import(DIR + "/app.js?v=" + (++v));
process.on("unhandledRejection", e => { errors.push("rejection: " + (e && e.message)); });

// 1. Fresh start -> welcome -> setup
boot(); await imp();
ok(h1() === "Stay Desk", "welcome shows");
click("#new"); ok(h1().includes("Set up"), "setup view");
$("[data-p=phone]").value = "720-555-0100"; $("[data-p=email]").value = "brooke@example.com"; $("[data-p=business]").value = "Brooke's Pet Care";
$("#p1").value = "short"; $("#p2").value = "short"; submit("#sf"); ok(toast().includes("8 characters"), "short passphrase refused");
$("#p1").value = "correct horse"; $("#p2").value = "correct horse"; submit("#sf");
await until(() => h1()?.startsWith("Hi Brooke"));
ok(true, "desk after setup");
const vault = localStorage.getItem("bsd.vault"); ok(vault && !vault.includes("Brooke's Pet Care"), "vault stored encrypted");
const clientLink = $(".linkbox").textContent; ok(/#to=/.test(clientLink), "client link shown: " + clientLink.length + " chars");

// 2. Sample stay and every tab
click("#sample"); await until(() => $("[data-tab]"));
ok(h1().includes("Dana Whitfield"), "sample stay opens");
for (const t of ["today", "plan", "before", "sheet", "msgs", "cal", "notes"]) {
  click(`[data-tab=${t}]`); await wait(10);
  ok($("#pane").innerHTML.length > 100, "tab " + t + " renders");
}
click("[data-tab=sheet]"); ok(!$("#pane").textContent.includes("4821"), "door code masked");
click("[data-reveal=doorCode]"); ok($("#pane").textContent.includes("4821"), "door code shown on tap");
click("#cs1"); await wait(10); ok(!clipboard.includes("4821") && clipboard.includes("Juniper"), "backup sitter copy has no codes");
click("[data-tab=cal]"); click("#icsCopy"); await wait(10); ok(clipboard.startsWith("BEGIN:VCALENDAR") && !clipboard.includes("4821"), "ics copied, no codes");
click("[data-tab=today]");
const chk = $("[data-check]"); chk.checked = true; chk.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
ok($(".day h3 small").textContent.startsWith("1 of"), "checking a task updates count");
const radio = $("[data-rp] [data-rc=ate] input"); radio.checked = true; radio.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
ok($("#rout").value.length > 20, "update text written: " + JSON.stringify($("#rout").value.slice(0, 120)));
click("[data-tab=plan]"); click("[data-tab=today]");
ok(!!$("#rout").value && $("[data-check]").checked, "today tab rerenders and keeps the check");
click("[data-tab=notes]"); click("#wipe");
await until(() => $("#pane") && /wiped/.test($("#pane").textContent));
ok(true, "codes wiped");
await wait(400);

// 3. Client side: open form link in a fresh browser (no vault)
const deskLS = { "bsd.vault": localStorage.getItem("bsd.vault") };
boot(clientLink.slice(clientLink.indexOf("#"))); await imp();
ok(h1().includes("for Brooke"), "client form shows Brooke's name");
submit("#f"); ok($$(".bad").length >= 5, "required fields flagged: " + $$(".bad").length);
const { SAMPLE } = await import(DIR + "/sample.js");
window.__stayDesk.fillForm(SAMPLE);
ok($$("#pets [data-scope=pet]").length === SAMPLE.pets.length, "pets filled");
submit("#f"); await until(() => h1() === "Locked and ready to send");
const stayLink = $(".linkbox").textContent; ok(stayLink.includes("#stay=BSD1."), "stay link made, " + stayLink.length + " chars");
await wait(500);
const draft = localStorage.getItem("bsd.draft"); ok(draft && !draft.includes("4821") && draft.includes("Juniper"), "draft saved without codes");
click("#edit"); ok($(".note")?.textContent.includes("Welcome back"), "return visit prefilled");

// 4. Brooke opens the stay link on her device
boot(stayLink.slice(stayLink.indexOf("#")), deskLS); await imp();
ok(h1() === "Unlock Stay Desk" && $(".note")?.textContent.includes("client sent"), "unlock prompt with pending stay");
ok(location.hash === "", "stay code cleared from address bar");
$("#pw").value = "wrong pass"; submit("#uf"); await until(() => toast() && !$("#uf button").disabled);
ok(h1() === "Unlock Stay Desk", "wrong passphrase refused: " + toast());
$("#pw").value = "correct horse"; submit("#uf");
await until(() => h1()?.includes("Dana Whitfield:"));
ok(true, "client's stay imported: " + h1());
click("[data-tab=sheet]"); click("[data-reveal=alarmCode]"); ok($("#pane").textContent.includes("1357"), "alarm code decrypts");
click("#back"); await wait(10); ok($$("[data-open]").length === 2, "desk lists 2 stays: " + $$("[data-open]").length);
$("#paste").value = stayLink; click("#add"); await until(() => toast().startsWith("Updated"));
click("#back"); ok($$("[data-open]").length === 2, "same client re-send replaces");
$("#paste").value = "garbage"; click("#add"); await wait(300); ok(h1().startsWith("Hi"), "bad paste stays on desk: " + toast());

// 5. settings: backup + change passphrase, lock
click("#tSettings"); ok(h1() === "Settings", "settings");
clipboard = ""; click("#bkc"); await until(() => clipboard.startsWith("{")); const bk = clipboard;
$("#n1").value = "new passphrase 2"; $("#n2").value = "new passphrase 2"; submit("#cp"); await until(() => toast() === "Passphrase changed");
ok(true, "passphrase changed");
click("#tLock"); await until(() => h1() === "Unlock Stay Desk"); ok(true, "locked");
$("#pw").value = "new passphrase 2"; submit("#uf"); await until(() => h1()?.startsWith("Hi")); ok(true, "unlock with new passphrase");

// 6. restore backup on a new device
boot(""); await imp(); click("#restore");
$("#bt").value = bk; $("#bpw").value = "correct horse"; click("#load"); await until(() => h1()?.startsWith("Hi"));
ok($$("[data-open]").length === 2, "backup restored with 2 stays");

ok(errors.length === 0, "no page errors " + errors.join(" | "));
console.log(n, "checks");
process.exit();
