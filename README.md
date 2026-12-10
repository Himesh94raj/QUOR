# QUOR

**A clip marketplace with an escrow ledger you can follow from campaign budget to payout.**

Creators fund a campaign and set a price per 1,000 views. Clippers submit a published video link. The creator reviews it, and approved work can earn a share of the campaign budget. The local demo shows all three roles without a gateway account, social API keys or real money.

[Run the demo](#run-the-demo) · [Walkthrough](#four-minute-walkthrough) · [Architecture](#architecture) · [Test the ledger](#tests)

## Run the demo

Use Node.js 22+ and npm. These commands work in Windows PowerShell, macOS and Linux:

```sh
git clone --branch quor-demo-workflow https://github.com/Himesh94raj/QUOR.git
cd QUOR
npm ci
npm run demo
```

Open **http://127.0.0.1:3000**. No `.env` is needed. If port 3000 is busy, use `$env:PORT=3100; npm run demo` in PowerShell or `PORT=3100 npm run demo` in a Unix shell.

| Role | Demo sign-in |
| --- | --- |
| Creator | `creator@quor.demo` |
| Clipper | `clipper@quor.demo` |
| Admin | `admin@quor.demo` |

All three use `quor-local-demo`. They are synthetic accounts for the loopback-only demo, never credentials for a public deployment. The demo saves its state in `.quor-demo/database.json`, separate from the existing app. To start over, stop the demo and rename `.quor-demo` before restarting.

## Four-minute walkthrough

1. **Creator:** open the wallet, add ₹2,000 in demo funds, and launch a YouTube campaign for ₹1,500 with a ₹1,000 CPM. The campaign locks ₹1,500 and the wallet keeps ₹500.
2. **Clipper:** find the campaign and submit a YouTube Shorts URL such as `https://www.youtube.com/shorts/DEFabc12345`. The demo checks the URL format; it does not fetch or publish the clip. The seeded clipper is already demo-verified.
3. **Creator:** open the campaign and approve the submission. Approval alone does not award money.
4. **Admin:** select **Record 1,000 demo views per approved clip**. That credits ₹800 to the clipper, records ₹200 as the platform share, and leaves ₹500 in escrow. Running the action again does not pay the clip twice.
5. **Clipper → Admin:** request a ₹500 withdrawal from the clipper dashboard, then mark it complete in the admin payout queue. The clipper has ₹300 available. No bank or UPI transfer takes place.

## Architecture

```mermaid
flowchart LR
    C["Creator"] --> A["React dashboard"]
    B["Clipper"] --> A
    D["Admin"] --> A
    A --> E["Express API • JWT and role checks"]
    E --> F["Campaign and submission workflow"]
    F --> G["Escrow and payout ledger"]
    G --> H[("Isolated local JSON in demo mode")]
```

- **Client:** React, TypeScript, Vite and Tailwind CSS.
- **API:** Express, Zod request validation and role-checked routes. Creators see their own submissions; clippers see their own earnings.
- **Ledger:** Records wallet funding, escrow locks, 80/20 view allocation and withdrawal transitions. The dashboard displays recorded earnings rather than estimating them from a fixed CPM.
- **Storage:** The demo uses a single process and a local JSON file. The existing hosted code includes Supabase repositories and Razorpay checkout; those integrations are not required or exercised by this local workflow.

## Tests

```sh
npm run lint
npm run build
npm run test:workflow
```

The workflow test starts a real local HTTP server and writes to a temporary synthetic database. It checks rejection of an unfunded campaign, duplicate clip submission, role restrictions, the 80/20 split, escrow limits on two approved submissions, replay protection, and simultaneous withdrawal requests against the same balance.

## Deployment status

This branch is a portfolio demo, not a live payments launch. The demo uses simulated views, credits and payouts, and must remain on loopback. Keep real identity documents and banking details out of it. A real deployment needs authenticated platform metrics, a persistent transactional ledger for all money movements, a payout provider, privacy controls, and a separate review of existing data and credentials.

Hosted configuration uses Supabase server credentials, a strong `JWT_SECRET`, and a privately provisioned owner account. See [the environment template](.env.example); never commit populated values.

**Copyright © 2026 QUOR. All rights reserved.**
