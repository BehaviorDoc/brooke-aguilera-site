# Stay Desk

A small app for Brooke's dog sitting and house sitting. Clients fill in their pet and home details once. Brooke gets everything organized for each stay.

Planned address: `https://behaviordoc.github.io/brooke-aguilera-site/care/` (not live yet).

## What it does

**For clients** (the link Brooke sends them):
- One form covers the stay dates, services, each pet (food, mealtimes, meds, walks, vet, habits), the home (getting in, codes, alarm, Wi-Fi, trash days, plants, mail, lights, parking) and emergency contacts.
- Pressing "Lock it and get my link" makes a link that only Brooke's Stay Desk can open. They text or email it to her.
- Answers are saved on their phone for next time, except door, lockbox, garage and alarm codes and the Wi-Fi password.

**For Brooke** (Stay Desk, on her own phone):
- **Today:** that day's checklist, plus an update composer. She taps what happened (ate, potty, walk, meds, mood) and it writes the text to the client.
- **Daily plan:** every feeding, med, walk, visit, trash night, plants and mail task for each day of the stay.
- **Before and after:** a pre-stay checklist (meet and greet, key, gaps to ask about) and a checkout list.
- **Care sheet:** everything in one place. Codes stay hidden until she taps Show. "Copy for a backup sitter" leaves the codes out.
- **Texts:** editable drafts for confirming, the day before, arrival, wrap-up and a review ask.
- **Calendar:** one file that adds every reminder (feedings, meds, walks, bins night, nightly update, review ask, and a nudge to wipe codes). Codes never go in the calendar.
- **Notes:** private notes, wipe the codes, or delete the stay.
- The desk warns her when a finished stay still holds codes a week after it ends.

## Privacy

- There is no server and no account. Nothing about a client is stored on GitHub or anywhere else online.
- When Brooke sets up, her phone makes a key pair. Her client form link carries only the public half.
- The client's answers are compressed and encrypted to Brooke's public key (ECDH P-256, HKDF-SHA256, AES-GCM). They travel in the part of the link after `#`, which browsers never send to a server.
- On Brooke's phone, all stays and her private key are encrypted with her passphrase (PBKDF2-SHA256, 310,000 rounds, then AES-GCM). The app locks after 20 minutes idle.
- The page has `noindex` and `no-referrer`.
- The passphrase can't be reset. If she forgets it, she erases and starts over, and clients need her new link.
- Anyone who gets a client's link can't read it without Brooke's passphrase and phone (or her backup and passphrase).

## Setting it up (Brooke)

1. Open the address above on her phone and add it to the home screen.
2. Tap "Set up my Stay Desk", fill in her name, business, phone, email, review link and sign-off, and choose a passphrase she writes down.
3. Copy "a ready-to-send message" and send it to each client, or after each Rover booking.
4. When a client's link arrives, tap it (or paste it into "Add a stay") and unlock.
5. Settings, then "Save a backup file", now and then. The backup opens her desk on another device.

"Try a sample stay" shows a made-up stay (Dana Whitfield, Juniper and Pickle) to try every tab.

## Files

- `index.html`, `style.css`: the page, styled to match her website.
- `app.js`: the screens.
- `core.js`: encryption, the vault, plans, checklists, texts and calendar. No page code.
- `sample.js`: the made-up sample stay.
- `tests/core.test.mjs`: 13 unit tests. Run `node --test tests/core.test.mjs`.
- `tests/ui-check.mjs`: 42 end-to-end checks in a simulated browser (jsdom). Run `npm i jsdom` somewhere Node can find it, then `node tests/ui-check.mjs`.

## Not done yet

- Not published. Pushing this folder to the site repo and linking it from her website waits on Josh's yes.
- Not checked in a real phone browser. The simulated browser checks pass, but how it looks on her phone hasn't been seen.
- Her phone, email and review link are typed in by Brooke at setup, not built in.
