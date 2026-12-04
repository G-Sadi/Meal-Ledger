# MessLedger — Real-Time Mess & Meal Matrix Terminal

MessLedger is a production-grade, real-time mess & meal management web application built with **Next.js (App Router)**, **TypeScript (`strict: true`)**, **Tailwind CSS**, **TanStack Table (`@tanstack/react-table`)**, **Recharts**, **Firebase Authentication**, and **Cloud Firestore**.

It replaces manual monthly mess spreadsheets (`Person / L / D / 1..31 / Total Daily Cost / Deposits / Utility Bills`) with a live, transparent financial terminal featuring strict **Meal Manager vs. Meal Member** role separation.

---

## Key Features

- **Decimal-Safe Financial Engine (`src/lib/meal-math.ts`):** Uses integer minor units (paisa/cents) and Hamilton largest-remainder proportional allocation to eliminate floating-point drift and guarantee zero discrepancy between member totals and total bazar/utility costs.
- **31-Day Interactive Meal Matrix:** Powered by **TanStack Table** with sticky left (`Person`, `L/D`) and sticky right (`Meals`, `Meal Cost`, `Bills`, `Total Cost`, `Deposits`, `Remaining`) columns, weekend & today highlights, inline Manager editing with 1-click Undo Toast, and dynamic `28/29/30/31`-day month support.
- **Mobile-First Dual Experience:** Automatically switches on narrow screens to **My Personal Summary Card**, **Today's Meal Checklist**, **Daily Bazar Feed**, and expandable member balance cards.
- **Daily Bazar, Multi-Installment Deposits & Utility Splits:** Log itemized bazar trips (`"biriyani, dim"`), track unlimited installment deposits (`1st`, `2nd`, `3rd`...), and split Gas / Khala / Other bills equally across active members or via custom per-member overrides.
- **Smart CSV Spreadsheet Importer & Exporter:** Import existing paired `L`/`D` mess spreadsheets with validation warnings, or export full CSV & printable PDF monthly statements.
- **Interactive Analytics & Immutable Audit Log:** Recharts trajectory charts (Daily Bazar vs. Live Meal Rate, Member Deposits vs. Total Cost, Lunch vs. Dinner volume) plus an append-only audit trail (`logs` subcollection where `update` and `delete` are denied in `firestore.rules`).
- **Dual-Portal Authentication (Phone OTP + Email/Google):** Dedicated **Manager Login** and **Member Login** portals, supporting both Sign In and Create Account via **Phone Number (Firebase SMS OTP)** or **Email/Password & Google**, with strict zero-client-escalation role verification against Cloud Firestore.
- **Monthly Manager Rotation & Permission-Based Handover:** Track `Managed by: [Name]` per month (`MonthDocument`), nominate an incoming Manager by joined account, Email, or Phone (`HM-XXXXXX` one-time handover code), and execute an **atomic Firestore transaction** that promotes the new Manager and immediately demotes the previous Manager to Read-Only Member.
- **Interactive Demo Sandbox Mode:** Instant in-browser evaluation with live **Sadi / Rafiq** persona switching so you can test the 31-day matrix AND the Monthly Manager Handover / demotion flow before connecting Firebase.

---

## Project Structure

```text
src/
  app/
    globals.css          # Tailwind v4 + color-scheme & print styles
    layout.tsx           # Fonts, FOUC-free theme & workspace providers
    page.tsx             # Auth / Onboarding / Dashboard orchestrator
  components/
    analytics/           # Recharts visualizations
    audit/               # Immutable audit log viewer
    auth/                # Dual-Portal Phone OTP & Google/Email auth + Portal Guard + onboarding
    bazar/               # Daily bazar ledger & modal form
    dashboard/           # Top Bento KPI cards & main shell
    deposits/            # Multi-installment deposits & utility split editor
    matrix/              # TanStack Table 31-day L/D matrix
    mobile/              # Mobile-first summary, today's checklist & feed
    modals/              # CSV Importer & Printable PDF Statement dialogs
    settings/            # Member roster, email/phone invites, Manager handover & theme
    theme/               # System / Light / Dark tri-state theme manager
    ui/                  # Reusable UI primitives & Undo Toast provider
  hooks/
    use-auth.tsx         # Firebase Auth (Phone OTP, Email, Google), invite & transfer discovery
    use-mess-workspace.tsx # Real-time Firestore onSnapshot workspace, self-sync & handover actions
  lib/
    meal-math.ts         # Decimal-safe financial engine
    phone.ts             # E.164 phone normalization (auto +880 for BD local numbers)
    handover-logic.ts    # Pure single-manager rotation state transition & validation logic
    csv-parser.ts        # Mess spreadsheet CSV parser & template generator
    csv-exporter.ts      # Monthly CSV exporter (includes month Manager attribution)
    schemas.ts           # Zod validation schemas (meals, bazar, phones, OTP, handover)
    firebase.ts          # Safe Firebase Web SDK initialization
    firestore-service.ts # Atomic batched writes, runTransaction Manager handover & audit logs
    demo-seed.ts         # Realistic 31-day Demo Sandbox data
    __tests__/           # Vitest unit tests (meal-math, csv-parser, phone & handover governance)
  types/
    mess.ts              # Strict TypeScript domain models
firestore.rules          # Production-grade Cloud Firestore Security Rules
firestore.indexes.json   # Firestore collectionGroup index definitions
firebase.json            # Firebase CLI config & local emulator ports
```

---

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```
   *(On Windows PowerShell with script execution restricted, use `npm.cmd install`.)*

2. **Configure environment variables (optional for Demo Sandbox, required for live Firebase):**
   ```bash
   cp .env.example .env.local
   ```
   Fill in your Firebase Web App credentials in `.env.local`:
   ```env
   NEXT_PUBLIC_FIREBASE_API_KEY=...
   NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...
   NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
   NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=...
   NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
   NEXT_PUBLIC_FIREBASE_APP_ID=...
   ```

3. **Run development server & unit tests:**
   ```bash
   npm run dev
   npm run test:run
   npm run typecheck
   npm run lint
   npm run build
   ```

---

## Firebase Setup & Deploying Security Rules

1. **Create or select a Firebase Project** in the [Firebase Console](https://console.firebase.google.com/).
2. **Enable Authentication Providers (Phone OTP, Email/Password & Google):**
   - Go to **Authentication → Sign-in method** and enable **Phone**, **Google**, and **Email/Password**.
   - **Phone Auth Testing without SMS costs:** Under **Authentication → Sign-in method → Phone → Phone numbers for testing**, add test pairs such as `+8801712345678` → `123456` and `+8801722222222` → `654321` for fast local & Vercel QA.
   - Under **Authentication → Settings → Authorized domains**, ensure `localhost` is listed for local development (required for Phone Auth invisible reCAPTCHA & Google popup).
3. **Create a Cloud Firestore database** (Native / Standard mode).
4. **Register a Web App** under **Project Settings → Your apps** and copy the config values into `.env.local`.
5. **Deploy `firestore.rules` and `firestore.indexes.json`:**
   ```bash
   npx -y firebase-tools@latest login
   npx -y firebase-tools@latest use <YOUR_FIREBASE_PROJECT_ID>
   npx -y firebase-tools@latest deploy --only firestore:rules,firestore:indexes
   ```

---

## Deploying to Vercel

1. Push this repository to GitHub/GitLab/Bitbucket.
2. Import the repository in **Vercel** (`Framework Preset: Next.js`).
3. Add all six `NEXT_PUBLIC_FIREBASE_*` environment variables in **Vercel → Project Settings → Environment Variables**.
4. Deploy.
5. **CRITICAL — Authorize Your Vercel Domain in Firebase Auth:**
   - Copy your production domain (e.g., `messledger-app.vercel.app` and any custom domain — **without** `https://`).
   - Add it to **Firebase Console → Authentication → Settings → Authorized domains** so Google Sign-In works cleanly in production.
