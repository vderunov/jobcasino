# Jobcasino

The job market is a casino. Let's make the odds fair.

Jobcasino is satire about hiring and has nothing to do with gambling. There are no bets, no money and nothing to buy. The "roulette" is a joke about how random hiring already feels: candidates and companies get matched by a fair draw instead of CV filters and ranking.

![Landing page](docs/landing.jpg)
![Job roulette](docs/roulette.jpg)

## How a spin works

1. Hard conditions build the pool: same profession, a work format both sides accept, salary in range, nobody blocked. Experience, profile polish and account age don't count. The rules live in one SQL view, [`eligible_pairs`](db/migrations/0010_blocks_reports.sql).
2. The server picks one of N with `crypto.randomInt`, so everyone in the pool has the same 1/N chance. The browser only animates the result.
3. The pick becomes an intro request. Once the other side accepts, both see each other's contacts.

Every spin goes into a public log at `/en/spins`: time, N, the picked slot and a hash of the pool. There are no names in it. A single spin can't be verified from outside, but the code is open ([`src/domain/roulette.ts`](src/domain/roulette.ts)) and the log shows over time whether picks spread evenly.

## Run locally

Needs Node 24+, pnpm and PostgreSQL.

```bash
pnpm install
cp .env.example .env.local   # set DATABASE_URL
pnpm db:migrate
pnpm dev
```

Without `RESEND_API_KEY`, sign-in links are printed to the server console. `pnpm check` runs lint, types and tests (the coverage gate is 100%).

## Stack

Next.js 16, React 19, TypeScript, plain CSS, PostgreSQL (Neon) with plain SQL migrations, Better Auth (magic links), PixiJS for the wheel. Dependencies are kept to a minimum on purpose.
