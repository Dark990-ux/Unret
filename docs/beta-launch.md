# Beta launch checklist

One city, 4–5 services, 25–30 professionals signed up by hand, then invited customers.
The server side is in [beta.md](beta.md); this page is the whole list, in order.

## What the app already does for the beta

- **"Beta" label** next to the logo (website) and on the home screen (app), with the city from `BETA_CITY`.
- **"Feedback" button** on every page of the website (a tab on the right edge) and in the app under **Account**.
  Messages go to **Administration → Support**, type *Feedback*. Unhappy ones (😟) notify the team at once.
- **Beta scorecard** at the top of **Administration → Analytics**: the six numbers below, each against its target.
- **Accounts report** in **Administration → Accounts report**: clients, professionals, cities, sign-ups per day;
  owners can download every account as a spreadsheet.
- Turn all beta labels off for the public launch with `BETA_MODE=off` in the server's `.env`.

## Weeks 1–2: foundations (you)

- [ ] Company (SRL or PFA): it is the data controller under GDPR, even for a beta.
- [ ] Domain `unret.ro` and the address `beta.unret.ro` (DNS "A" record to the server).
- [ ] A Linux server with 4 GB of RAM (Hetzner, DigitalOcean, OVH…), then follow [beta.md](beta.md).
- [ ] An email service (for example Brevo, free up to 300 emails a day): fill in `SMTP_*`, see [email.md](email.md).
- [ ] Company details in `packages/shared/src/company.ts` (name, CUI, trade register number, address).
- [ ] Terms and privacy pages reviewed by a lawyer.
- [ ] Google Play developer account ($25 once) to give testers the Android app; Apple can wait.
- [ ] Choose the services: in **Administration → Categories**, turn off the ones not in the beta.

## Weeks 2–5: professionals first

- [ ] 25–30 professionals, at least 5 per service, met or called one by one.
- [ ] Fill in each profile together (photos, prices, hours) and check their identity in **Verifications**.
- [ ] Ask one thing: answer requests within a few hours.

## Weeks 5–7: closed beta (50–100 invited customers)

- [ ] Send the address and the Android app to friends, family, neighbours, colleagues.
- [ ] Every week: read the feedback, call 10 customers and 10 professionals, fix the top 3 problems.

## Weeks 7–10: open beta in the city

- [ ] Building administrators, real estate agents, local Facebook groups, a Google Business profile, flyers.

## Weeks 10–12: decide

- [ ] Card payments with Stripe on a few real jobs ([payments.md](payments.md)).
- [ ] Compare the scorecard with the targets: second city, change something, or stop.

## The numbers (Analytics → Beta scorecard)

| Number | Target |
|---|---|
| Requests with an offer within 24 hours | 80% or more |
| Typical time to the first offer | under 4 hours |
| Requests that led to a hired professional | 40% or more |
| Average rating | 4.5 or more |
| Customers who hired again within 60 days | 20% or more |
| Professionals active this week | 60% or more |

If the first two are below target, find more professionals before more customers.
