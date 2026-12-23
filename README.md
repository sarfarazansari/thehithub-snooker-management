# THE HIT HUB — Snooker Club Management

THE HIT HUB is a web-based management system for running the club's snooker operations.

## Features

- Snooker table and live-session management
- Session history and deferred billing
- Customer records and customer ledger
- Payments, transactions and receipts
- Pricing packages
- Food and beverage menu and POS workflows
- Club reporting and analytics

## Stack

- Next.js 15, React 19 and TypeScript
- PostgreSQL with Drizzle ORM
- NextAuth authentication
- Docker for local and hosted web deployment

## Local development

1. Install dependencies with Bun:
   ```bash
   bun install
   ```
2. Configure the required environment variables in `.env.local`.
3. Start the development server:
   ```bash
   bun run dev
   ```

Open http://localhost:3000.

### Run the web app with Docker Compose

Configure the required values in the Compose environment (`.env`), then build and start the web application:

```bash
docker compose --profile default up --build -d
```

To stop the application without deleting database volumes:

```bash
docker compose --profile default down
```

## Production deployment

The application is deployed through Vercel and uses the configured Neon PostgreSQL database. Set `NEXT_PUBLIC_APP_URL` to the canonical public application URL when using a custom domain.

## Database safety

Do not reset, seed, or recreate the production database as part of routine development. Apply reviewed migrations only when explicitly required.

## Attribution and license

This repository is a customized fork of the open-source Chalkboard.id project. The upstream MIT license and required copyright notices are retained in [LICENSE](./LICENSE).
