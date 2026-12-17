# SPEC — private demo: crypto portfolio & referral dashboard

## Project context

This is my own private UI/UX prototype. It is a **demo**: all users, balances, payouts, testimonials, and performance figures are sample data. No real payments are processed. The landing page must show a small "Demo mode — sample data" badge. The goal is to demonstrate the interface and the admin flow.

## Stack

- Next.js 15 (App Router) + TypeScript + Tailwind CSS.
- Prisma + SQLite (`DATABASE_URL`), migrations and seed.
- Telegram Bot API (long polling, no webhook).
- Docker Compose for the app and database (SQLite can be a mounted volume).
- One repository. Package manager: pnpm.

## Features

### 1. Landing page (`/`)

- Hero: "Crypto portfolio dashboard — demo", subheadline, "Open a demo account" CTA.
- Sample performance chart (SVG or recharts) with 12 months of sample data.
- "Sample payouts today" ticker (demo number, refreshes every few seconds).
- Demo countdown timer.
- "How it works" section with 3 steps.
- 6 sample testimonials with names and local SVG avatars (no external images).
- FAQ (5 questions).
- Footer: "Demo project — sample data, not investment advice".

### 2. Signup and login

- Email + password signup (bcrypt), no email confirmation.
- HTTP-only cookie session (JWT or iron-session).
- On signup, create a 0 demo balance and a referral code.
- Pages `/login`, `/register`, `/logout`.

### 3. User dashboard (`/dashboard`)

- Balance, sample accrued profit for today/week/month.
- Transactions table (deposit, accrual, withdrawal) with dates and statuses.
- "Withdraw" button creates a withdrawal request (`PENDING`); the balance is not debited until an admin approves.
- Referral link `/register?ref=CODE`; on signup via a referral, credit the referrer 5% of the first demo deposit.

### 4. Deposit (`/deposit`)

- Clearly labeled demo USDT TRC-20 address placeholder from `NEXT_PUBLIC_USDT_TRC20_ADDRESS`; QR code generated locally.
- "I have paid (demo)" form creates a deposit request with `PENDING` status and an amount.
- 3-step instructions.

### 5. Admin (`/admin`)

- Access only for a user with `role = ADMIN` (seed: `admin@demo.local` / password from `.env`).
- User list: email, balance, signup date, referrer.
- Manual demo balance credit/debit (`/credit`), written to the transaction history.
- Approve/reject withdrawal and deposit requests.
- Edit landing copy (hero title, subtitle, FAQ) via the `SiteContent` table.
- Simple stats: total users, total balances, total pending withdrawals.

### 6. Telegram bot

- Separate process `bot/index.ts`, started with `pnpm bot`.
- Commands: `/start`, `/stats` (users, total balances, pending requests), `/user <id>`, `/credit <id> <amount>`, `/pending`.
- Admin notifications in Telegram on new withdrawal/deposit requests.
- Token from `TELEGRAM_BOT_TOKEN`, admin chat id from `TELEGRAM_ADMIN_CHAT_ID`.

### 7. Seed and demo data

- 5 demo users, 20 transactions, 3 withdrawal requests, 2 deposit requests.
- `prisma/seed.ts` is idempotent (can be run repeatedly).

## Code requirements

- Every file in full; no `TODO`, no `...`, no stub in logic (sample data and placeholder copy are fine).
- Validate forms with zod; errors must be clear and must not crash.
- No external APIs except Telegram; everything else local.
- `.env.example` with every variable; `README.md` with `pnpm install`, `pnpm prisma migrate dev`, `pnpm prisma db seed`, `pnpm dev`, `pnpm bot`, `docker compose up`.
- Verify that `pnpm build` passes; if not, fix it completely.
- First output the plan and file tree, then generate every file in full. Do not stop halfway.
