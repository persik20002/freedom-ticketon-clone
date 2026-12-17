# SPEC_MVP — small private demo: crypto portfolio dashboard

## Context

This is my own private UI/UX prototype. It is a demo: all users, balances, payouts, testimonials, and performance figures are sample data. No real payments are processed. Keep it small. Build only what is listed here.

## Stack

- Next.js 15 (App Router) + TypeScript + Tailwind CSS.
- Prisma + SQLite (`DATABASE_URL`), one migration and a small seed.
- pnpm. One repository.

## Pages and features

### 1. Landing (`/`)

- Hero: "Crypto portfolio dashboard — demo", subheadline, "Open a demo account" CTA.
- Sample performance chart (SVG or recharts) with 12 months of sample data.
- "Sample payouts today" ticker (demo number).
- Demo countdown timer.
- 6 sample testimonials with names and local SVG avatars.
- Footer: "Demo project — sample data, not investment advice".

### 2. Signup and login

- Email + password signup (bcrypt), no email confirmation.
- HTTP-only cookie session (JWT or iron-session).
- On signup, create a 0 demo balance and a referral code.
- Pages `/login`, `/register`, `/logout`.

### 3. User dashboard (`/dashboard`)

- Balance and sample accrued profit for today/week/month.
- Transactions table (deposit, accrual, withdrawal) with dates and statuses.
- "Withdraw" button creates a withdrawal request (`PENDING`); the balance is not debited until an admin approves.
- Referral link `/register?ref=CODE`; on signup via a referral, credit the referrer 5% of the first demo deposit.

### 4. Deposit (`/deposit`)

- Clearly labeled demo USDT TRC-20 address placeholder from `NEXT_PUBLIC_USDT_TRC20_ADDRESS`; QR code generated locally.
- "I have paid (demo)" form creates a deposit request with `PENDING` status and an amount.

### 5. Admin (`/admin`)

- Access only for a user with `role = ADMIN` (seed: `admin@demo.local` / password from `.env`).
- User list: email, balance, signup date.
- Manual demo balance credit/debit (`/credit`), written to the transaction history.
- Approve/reject withdrawal and deposit requests.

## Seed

- 1 admin user, 3 demo users, 10 transactions, 2 withdrawal requests, 2 deposit requests.
- `prisma/seed.ts` is idempotent.

## Code requirements

- Every file in full; no `TODO`, no `...`, no stub in logic.
- Validate forms with zod; errors must be clear and must not crash.
- No external APIs; everything local.
- `.env.example` with every variable; `README.md` with `pnpm install`, `pnpm prisma migrate dev`, `pnpm prisma db seed`, `pnpm dev`.
- Verify that `pnpm build` passes; if not, fix it completely.
- First output the plan and file tree, then generate every file in full. Do not stop halfway.
