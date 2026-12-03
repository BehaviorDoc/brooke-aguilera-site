# brookeaguilera.com

Static one-page site for Brooke Aguilera's dog and house sitting business in Castle Rock, CO.
Files: `index.html` (the whole site), `favicon.svg`, `robots.txt`, `sitemap.xml`.
No build step. Any static host works (GitHub Pages, Netlify, Cloudflare Pages, Porkbun static hosting).

## What's filled in from her Rover profile (Dec 3)
Photos (in `photos/`), her 4.8 rating from 18 ratings, 6 repeat clients, four review quotes
(first name and last initial, linked to her Rover page), 15 years of experience, enhanced
background check, oral medication, senior and special-needs dogs, cats, photo updates on
every booking, and a bio written from her Rover "About" section.
Rates: drop-in $32 and walk $30 are her Rover prices, which include Rover's fees. She may
want lower direct rates; change `rateDropIn` and `rateDay` in `SITE`.
Privacy: a dog tag's engraved name and phone number are blurred in `golden-puppy.jpg`;
photos showing children, other adults or Rover's watermark were left out or cropped.
`rover-raw/` holds the original captures and isn't needed on the host.

## Before launch: what Brooke still needs to supply
Each item below is a dashed placeholder on the page today. Fill the `SITE` object at the
bottom of `index.html` (one place), then set `launched: true`. Placeholders left empty are
hidden automatically at launch, and the preview banner disappears.

| Key | What it is |
|---|---|
| phone, email | Contact shown in the booking section, footer and Google listing |
| rateOvernight, rateHouse | Overnight and house sitting prices (not on her Rover profile) |
| areaNote | Service radius / travel fee |
| insurance | Insured or bonded, if so |
| leadTime, meetFee, meds (injections?), otherPets, weather, payment | FAQ answers (payment methods and cancellation policy for direct bookings) |
| formEndpoint | Where booking requests go (see below) |

Also have Brooke confirm the drafted copy: what each service includes, the toddler
"sidekick" note in About and the FAQ, the three-step process, and the neighborhood list.

## Making the booking form live
With no `formEndpoint` and no email, the form shows "Preview only: not sent".
With only `email` set, it opens the visitor's email app with the request filled in.
For real delivery set `formEndpoint` to one of:
- Formspree (free tier): create a form for Brooke's email, paste its `https://formspree.io/f/...` URL.
- Web3Forms: free access key tied to her email; endpoint `https://api.web3forms.com/submit`
  (add a hidden `access_key` input to the form).
- A Google Apps Script web app that appends to a Sheet and emails her.
The form posts standard form fields (name, email, phone, service, start, end, pets, area, notes, heard)
and has a hidden honeypot field (`company`) for spam.

## Local SEO
Title and description target "dog sitting / house sitting Castle Rock CO". LocalBusiness
structured data (JSON-LD) lists the services and the towns served; phone and email are added
to it automatically once set. After launch: create a Google Business Profile (service-area
business, Castle Rock), submit the sitemap in Google Search Console, and link the site from
her Rover/Nextdoor/Facebook profiles if she has them.

## Pointing the domain
Not done. Waiting on Josh's yes. Typical steps: host the folder, then add the host's DNS
records for brookeaguilera.com (and www) at Porkbun.
