# CloudPulse

CloudPulse is an internal DevOps operations console built with MongoDB, Express, React, Vite and Node.js. It provides authenticated service and deployment tracking, incident lifecycle management, monthly cloud-cost recording/import, and a DORA metrics API with a small responsive dashboard.

## Architecture

- `server/` is an Express ES-module API. Routes validate requests with Zod and call controllers, services and Mongoose models.
- `client/` is a React/Vite single-page application. Axios calls the `/api/v1` API and attaches the session JWT.
- MongoDB stores users, services, deployments, incidents and cost records.
- `docker-compose.yml` runs MongoDB, the API and the built client. The MongoDB named volume persists across ordinary `docker compose down` / `up` cycles.
- `.github/workflows/ci.yml` installs the two npm lockfiles, runs both test suites and builds the client on pushes and pull requests.

See [docs/EXPLAINED.md](docs/EXPLAINED.md) for implemented models, API flow, security and metric formulas.

## Prerequisites

- Node.js 22 or later and npm
- MongoDB 7+ for local server development, or Docker Desktop with Docker Compose v2
- Git

The test suites use MongoMemoryServer and test-only credentials. They do not connect to a production database.

## Environment configuration

Copy the example file and replace the placeholders locally:

```sh
cp .env.example .env
```

Set `MONGODB_URI`, `JWT_SECRET` (at least 32 characters), and optionally `DEPLOYMENT_WEBHOOK_API_KEY` (at least 32 characters), `COST_ANOMALY_THRESHOLD_PERCENT`, `PORT`, and `NODE_ENV`. Generate private values locally, for example with `openssl rand -base64 32`. Never commit `.env` or use example values in a deployed environment. The Compose server uses the internal hostname `mongo`, not `localhost`.

The client uses `/api/v1` by default. For local Vite development, its proxy sends `/api` and `/healthz` to `http://localhost:3000`; set `VITE_BACKEND_URL` to override that development proxy target.

## Local development

Start MongoDB locally, then:

```sh
npm ci --prefix server
npm ci --prefix client
npm run dev --prefix server
npm run dev --prefix client
```

The API listens on `http://localhost:3000` and the Vite development server prints its local URL (normally `http://localhost:5173`). Configure the server `.env` before starting it.

Optional demo data and a sample Admin can be seeded against the `MONGODB_URI` in `.env`. Registration remains member-only; the seed command hashes the Admin password with bcrypt. It preserves the password of an existing Admin account, and stops without changing an existing non-admin account that uses the configured email.

```sh
export ADMIN_EMAIL=admin@example.test
export ADMIN_PASSWORD="$(openssl rand -base64 24)"
npm run seed --prefix server
```

Keep the generated password in your local shell/session and use it to sign in at the normal login page. Do not commit it, put it in shared logs, or use these instructions against a production database. The seed command is manual and idempotent; it does not print the password.

## Docker Compose

Ensure `.env` contains a private `JWT_SECRET` (and, if using the deployment webhook, a private `DEPLOYMENT_WEBHOOK_API_KEY`) before starting the application stack. Then run:

```sh
docker compose config -q
docker compose build
docker compose up -d --build
```

Open the frontend at `http://localhost:8080`; the server is available at `http://localhost:3000`. Nginx serves the client, forwards `/api/` requests to the `server` Compose service, and proxies `/healthz` to the API health check. MongoDB data is stored in the `mongo-data` named volume. Stop the services without deleting persisted records with:

```sh
docker compose down
```

Do not use `docker compose down -v` unless you intend to delete the database. To seed the Compose database, export `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the shell (you can generate the latter with `openssl rand -base64 24`) and run:

```sh
docker compose run --rm -e ADMIN_EMAIL -e ADMIN_PASSWORD server npm run seed
```

## API overview

All API routes are under `/api/v1`. Successful responses use a `data` property; paginated lists also include `pagination`. Errors use `{ "error": { "code": "...", "message": "...", "details": [] }, "requestId": "..." }` (the details property is present when available).

| Route | Purpose | Access |
|---|---|---|
| `POST /auth/register`, `POST /auth/login`, `GET /auth/me` | Register a member, log in, inspect current account | Registration/login public; `/me` JWT |
| `/services` and `/services/:serviceId` | Create/list/read/update/deactivate services | JWT; members see owned services, admins can see all |
| `POST /services/:serviceId/deployments` | Create a manual deployment | JWT and service ownership/admin |
| `/deployments`, `/deployments/:deploymentId` | Filter/list/read deployments | JWT and owning service/admin |
| `POST /webhooks/deployments` | Record a CI deployment | `x-api-key` |
| `/incidents`, `/incidents/:incidentId` | Create/list/read/update incidents | JWT and owning service/admin |
| `/costs`, `/costs/:costId` | Create/list/update cost records | JWT and owning service/admin |
| `POST /costs/import` | Upload a CSV as multipart field `file` | JWT; validates each row and returns row errors |
| `/costs/monthly`, `/costs/anomalies` | Aggregate costs and compare adjacent months | JWT and service ownership/admin |
| `GET /metrics/dora?from=<ISO>&to=<ISO>` | DORA metrics for a date range; optional `serviceId` | JWT and service ownership/admin |
| `GET /healthz` | API health and MongoDB connectivity | Public |

Use the route validators and [docs/EXPLAINED.md](docs/EXPLAINED.md) as the authoritative contract details. Deployment status updates are received through the protected webhook; the UI's deployment detail view is read-only.

## Seed data caution

The seed script writes a demo admin and sample services/deployments/incidents/costs into the selected database. It requires explicit `ADMIN_EMAIL` and `ADMIN_PASSWORD` credentials, hashes the password, and must only be used with a local or disposable database. Do not pass real production credentials or seed a production database.

## Tests and build

```sh
npm test --prefix server
npm test --prefix client
npm run build --prefix client
```

Validate Compose and optionally run the stack with the commands in the Docker section. MongoMemoryServer may download a MongoDB test binary the first time backend tests run.
## Application Screenshots

### 1. Login
![CloudPulse Login](Frigga_Screenshots/01-login.png)

### 2. Dashboard
![CloudPulse Dashboard](Frigga_Screenshots/02-dashboard.png)

### 3. Services
![CloudPulse Services](Frigga_Screenshots/03-services.png)

### 4. Deployments
![CloudPulse Deployments](Frigga_Screenshots/04-deployments.png)

### 5. Incident — Open
![Open Incident](Frigga_Screenshots/05-incident-open.png)

### 6. Incident — Acknowledged
![Acknowledged Incident](Frigga_Screenshots/06-incident-acknowledged.png)

### 7. Incident — Resolved
![Resolved Incident](Frigga_Screenshots/07-incident-resolved.png)

### 8. Cloud Costs
![Cloud Costs](Frigga_Screenshots/08-cloud-costs.png)