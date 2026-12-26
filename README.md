# Healtheasy

Healthcare and nutrition store with CMS and CRM. Start with the [project status](docs/PROJECT_STATUS.md) and [decision log](docs/DECISION_LOG.md).

| Folder | Purpose | Local address |
|---|---|---|
| `healthcare-storefront` | Customer website | http://localhost:3000 |
| `healthcare-admin-panel` | Admin, CMS and CRM | http://localhost:3001 |
| `healthcare-api` | API, business rules and database | http://localhost:4000 |
| `docs` | Requirements, design and contracts | |

## Run it

Needs Node.js 26 (22.12 or later also works) and Docker Desktop, which must be open.

First time only, from this folder:

```powershell
node scripts/setup-local.mjs
npm ci --prefix healthcare-api
npm ci --prefix healthcare-storefront
npm ci --prefix healthcare-admin-panel
docker compose up -d --wait
cd healthcare-api
npm run db:generate
npm run db:deploy
npm run staff:create-superadmin -- --email you@example.com --name "Your Name"
cd ..
```

The last command prints a link for choosing the first Superadmin's password. Open it once the apps are running.

To try the store with sample products, run `npm run db:sample` in `healthcare-api`. It only works while the database has no products.

After pulling a new version, run `node scripts/setup-local.mjs` for new settings, then `npm ci`, `npm run db:generate` and `npm run db:deploy` in `healthcare-api`. If `db:deploy` asks for it, also run `node scripts/upgrade-local-database.mjs`.

Every time:

```powershell
node scripts/dev.mjs
```

Component samples are at http://localhost:3000/design-system while developing.

No real emails or SMS are sent yet. Each message, including login links and codes, is saved as a text file in `healthcare-api/.local/messages`.

## Check it

| Command | What it runs |
|---|---|
| `node scripts/check.mjs` | Contrast, types, lint and tests for all apps |
| `node scripts/check.mjs --build` | The same, plus production builds |
| `node scripts/load-test.mjs` | Speed of the catalogue with 100 visitors |
| `node scripts/check-restore.mjs` | Backs up the local database, restores a copy and compares every table |
| `npm run test:integration` in `healthcare-api` | Tests against a separate local test database and Redis |

After changing an API route, run `npm run openapi` in `healthcare-api`, then `npm run api:types` in both websites.
