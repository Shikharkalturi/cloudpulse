# CloudPulse: End-to-End Technical Guide

> **Source of truth:** This guide describes the checked-out implementation, including current uncommitted Admin-seeding changes. It distinguishes implemented behavior from limitations and recommendations. It contains no local environment values or credentials.

## Table of contents

1. [Project Overview](#1-project-overview)
2. [System Architecture](#2-system-architecture)
3. [Repository Structure](#3-repository-structure)
4. [Application Startup: Complete Execution Flow](#4-application-startup-complete-execution-flow)
5. [Authentication: Registration and Login](#5-authentication-registration-and-login)
6. [Authorization and Roles](#6-authorization-and-roles)
7. [Feature-by-Feature Technical Explanation](#7-feature-by-feature-technical-explanation)
8. [Important Programming Concepts Used](#8-important-programming-concepts-used)
9. [Complete API Reference](#9-complete-api-reference)
10. [Complete Execution Traces](#10-complete-execution-traces)
11. [Business Logic and Formulas](#11-business-logic-and-formulas)
12. [Testing](#12-testing)
13. [Docker and CI/CD](#13-docker-and-cicd)
14. [Security](#14-security)
15. [Troubleshooting](#15-troubleshooting)
16. [Interview and Viva Preparation](#16-interview-and-viva-preparation)
17. [Feature-to-File Mapping](#17-feature-to-file-mapping)
18. [Glossary](#18-glossary)

---

## 1. Project Overview

CloudPulse is an internal DevOps operations console. It gives engineering teams one place to maintain a service catalog, inspect releases, coordinate incidents, record monthly cloud costs, and view delivery and reliability metrics.

### Problem and users

Without a shared view, deployment events, incident timelines, and cloud-spend records are fragmented across CI tools and spreadsheets. CloudPulse provides service-linked records and APIs for collecting these operational facts. The implemented roles are:

- **Member:** registers publicly and works with services and related records visible to that member.
- **Admin:** is bootstrapped through the seed script and can access service data across owners under the current ownership rules.

There is no public Admin-registration flow. The backend remains the authorization authority regardless of the role displayed by the client.

### Implemented features

- JWT-based login and member-only public registration.
- Service create, list, read, update, and soft deactivation.
- Manual deployment creation, deployment history and detail, plus a CI API-key webhook.
- Incident creation, filtering, and the `open → acknowledged → resolved` lifecycle.
- Manual monthly cost entry/update, CSV import with row-level feedback, aggregation, and anomaly detection.
- A date-range DORA metrics endpoint and a React dashboard that displays those metrics and operational summaries.
- A manual, idempotent seed script that creates a configured Admin and demo services, deployments, incidents, and costs.

### Technology stack

| Technology | Purpose in this implementation |
|---|---|
| Node.js, ES modules | Runtime and module format for the Express API and seed script. |
| Express 5 | HTTP application, routers, middleware, and JSON responses. |
| MongoDB and Mongoose | Persisted records, schemas, indexes, references, queries, and aggregation pipelines. |
| Zod | Environment, request, and CSV row validation. |
| bcrypt | Password hashing and login comparison. |
| JSON Web Token (`jsonwebtoken`) | Signed, expiring bearer access tokens. |
| Pino and `pino-http` | Structured application and HTTP request logging. |
| Helmet and CORS | HTTP security headers and cross-origin middleware. |
| React 18 and Vite | Client UI and development/production bundling. |
| React Router | Login/register routes, protected workspace navigation, and page routing. |
| Axios | API calls, bearer-token request interceptor, and normalized errors. |
| Recharts | Dashboard cloud-cost line chart. |
| Multer and `csv-parse` | Bounded in-memory CSV upload and synchronous CSV parsing. |
| Jest, Supertest, MongoDB Memory Server | Isolated backend/API tests. |
| Vitest and Testing Library | Client component, workflow, and API-contract tests. |
| Docker Compose, Nginx | Local multi-container execution, static frontend hosting, and API proxying. |
| GitHub Actions | Dependency installation, test execution, and frontend production build on pushes and pull requests. |

---

## 2. System Architecture

```mermaid
flowchart LR
    Browser["Browser: React SPA"] -->|"HTTP in local Compose; /api/v1 + Bearer JWT"| Nginx["Nginx client container"]
    Nginx -->|"Static assets and SPA fallback"| Browser
    Nginx -->|"/api/* and /healthz proxy"| Express["Express API"]
    DevBrowser["Vite dev server"] -->|"/api and /healthz proxy"| Express
    CI["External CI pipeline"] -->|"POST /api/v1/webhooks/deployments + x-api-key"| Express
    Express -->|"Mongoose queries / aggregation"| Mongo[("MongoDB")]
    Compose["Docker Compose"] -. "starts, orders, health-checks" .-> Nginx
    Compose -. "starts, orders, health-checks" .-> Express
    Compose -. "persistent mongo-data volume" .-> Mongo
    Actions["GitHub Actions"] -->|npm ci, tests, Vite build| Repo["Repository"]
```

### Frontend-to-backend communication

The browser renders the React application. `client/src/api/client.js` creates one Axios client with the base URL `VITE_API_URL || "/api/v1"`. A request interceptor reads `cloudpulse_token` from `window.localStorage` and attaches `Authorization: Bearer ...` when a token exists. `client/src/api/endpoints.js` groups calls by feature and unwraps the API response shape as needed.

In local development, `client/vite.config.js` proxies `/api` and `/healthz` to `VITE_BACKEND_URL`, defaulting to the local API address. In the Compose deployment, `client/nginx.conf` serves the compiled static app, proxies `/api/` to the Compose service named `server`, and proxies `/healthz` to that service.

### Backend-to-database communication

`server/src/server.js` loads dotenv, validates configuration with `loadConfig()`, calls `connectDatabase(config.MONGODB_URI)`, and only then listens. `server/src/config/database.js` connects Mongoose. Route handlers call controllers, controllers call services, and services query or aggregate Mongoose models. Compose provides the MongoDB DNS name `mongo`; the server container must not use `localhost` to reach its sibling container.

### Main request path

```mermaid
sequenceDiagram
    participant B as Browser
    participant R as React page
    participant A as Axios API module
    participant X as Express route/middleware
    participant C as Controller
    participant S as Service
    participant M as Mongoose model
    participant D as MongoDB
    B->>R: User action
    R->>A: Call feature API function
    A->>A: Attach JWT when stored
    A->>X: HTTP request
    X->>X: Authenticate and validate (where required)
    X->>C: Invoke async controller
    C->>S: Pass validated input and user context
    S->>M: Read/write/aggregate
    M->>D: Database operation
    D-->>M: Result
    M-->>S: Documents/result
    S-->>C: Business result
    C-->>B: JSON response envelope
```

---

## 3. Repository Structure

This tree lists important, project-owned files only. It excludes dependencies, generated build output, ignored local environment files, and CodeZero task metadata.

```text
cloudpulse/
├── .env.example
├── .github/
│   └── workflows/
│       └── ci.yml
├── AI_LOG.md
├── README.md
├── EndtoEnd.md
├── docker-compose.yml
├── docs/
│   └── EXPLAINED.md
├── client/
│   ├── .dockerignore
│   ├── Dockerfile
│   ├── index.html
│   ├── nginx.conf
│   ├── package.json
│   ├── package-lock.json
│   ├── vite.config.js
│   └── src/
│       ├── App.jsx
│       ├── main.jsx
│       ├── api/
│       │   ├── client.js
│       │   ├── client.test.js
│       │   ├── endpoints.js
│       │   └── endpoints.test.js
│       ├── components/
│       │   ├── ProtectedRoute.jsx
│       │   └── States.jsx
│       ├── context/
│       │   ├── AuthContext.jsx
│       │   └── AuthContext.test.jsx
│       ├── hooks/
│       │   └── useLoad.js
│       ├── pages/
│       │   ├── AuthPage.jsx
│       │   ├── CostsPage.jsx
│       │   ├── CostsPage.test.jsx
│       │   ├── DashboardPage.jsx
│       │   ├── DashboardPage.test.jsx
│       │   ├── DeploymentsPage.jsx
│       │   ├── DeploymentsPage.test.jsx
│       │   ├── IncidentsPage.jsx
│       │   ├── IncidentsPage.test.jsx
│       │   ├── ServicesPage.jsx
│       │   └── ServicesPage.test.jsx
│       ├── styles.css
│       └── testSetup.js
└── server/
    ├── .dockerignore
    ├── Dockerfile
    ├── package.json
    ├── package-lock.json
    ├── scripts/
    │   └── seed.js
    ├── src/
    │   ├── app.js
    │   ├── server.js
    │   ├── config/
    │   │   ├── database.js
    │   │   ├── env.js
    │   │   └── logger.js
    │   ├── controllers/
    │   │   ├── authController.js
    │   │   ├── costController.js
    │   │   ├── deploymentController.js
    │   │   ├── incidentController.js
    │   │   ├── metricsController.js
    │   │   └── serviceController.js
    │   ├── middleware/
    │   │   ├── authenticate.js
    │   │   ├── csvUpload.js
    │   │   ├── errorHandler.js
    │   │   ├── requireRole.js
    │   │   ├── requireWebhookKey.js
    │   │   └── validateRequest.js
    │   ├── models/
    │   │   ├── CostRecord.js
    │   │   ├── Deployment.js
    │   │   ├── Incident.js
    │   │   ├── Service.js
    │   │   └── User.js
    │   ├── routes/
    │   │   ├── authRoutes.js
    │   │   ├── costRoutes.js
    │   │   ├── deploymentRoutes.js
    │   │   ├── incidentRoutes.js
    │   │   ├── metricsRoutes.js
    │   │   ├── serviceRoutes.js
    │   │   └── webhookRoutes.js
    │   ├── services/
    │   │   ├── adminSeedService.js
    │   │   ├── authService.js
    │   │   ├── costService.js
    │   │   ├── deploymentService.js
    │   │   ├── incidentService.js
    │   │   ├── metricsService.js
    │   │   └── serviceService.js
    │   ├── utils/
    │   │   ├── AppError.js
    │   │   └── asyncHandler.js
    │   └── validators/
    │       ├── authSchemas.js
    │       ├── costSchemas.js
    │       ├── deploymentSchemas.js
    │       ├── incidentSchemas.js
    │       ├── metricsSchemas.js
    │       └── serviceSchemas.js
    └── tests/
        ├── auth.test.js
        ├── costs.test.js
        ├── incidents.test.js
        ├── metrics.test.js
        └── servicesDeployments.test.js
```

### Directory and file responsibilities

| Location | Responsibility |
|---|---|
| `server/src/app.js` | Express middleware, health endpoint, route mounting, not-found and error handling. |
| `server/src/server.js` | Process entry point, configuration check, database connection, listen and graceful shutdown. |
| `server/src/config/` | Environment parsing, Mongo connection, structured logger. |
| `server/src/routes/` | URL/method mapping and middleware composition. |
| `server/src/controllers/` | HTTP-level request/response functions. |
| `server/src/services/` | Business logic, data access, access scoping, aggregation. `adminSeedService.js` owns seed Admin validation/creation. |
| `server/src/models/` | Mongoose schemas and MongoDB indexes. |
| `server/src/validators/` | Zod schemas for request bodies, params, query strings, and CSV rows. |
| `server/src/middleware/` | Authentication, role guard, request validation, webhook key validation, file upload, and centralized errors. |
| `server/scripts/seed.js` | Manual Admin and demo-data seeding command. |
| `server/tests/` | Jest/Supertest tests against MongoDB Memory Server. |
| `client/src/api/` | Shared Axios instance and feature API wrappers. |
| `client/src/context/AuthContext.jsx` | Session initialization and login/register/logout state. |
| `client/src/components/` | Protected route and reusable loading/error/empty states. |
| `client/src/hooks/useLoad.js` | Page data-loading, retry, loading, and error state helper. |
| `client/src/pages/` | Authentication, dashboard, service, deployment, incident, and cost screens with focused tests. |
| `client/src/App.jsx`, `main.jsx` | Workspace navigation/routes and top-level React/browser-router setup. |
| `client/nginx.conf`, `client/Dockerfile` | Production static hosting, API proxy, and multi-stage client image. |
| `server/Dockerfile` | Production Node server image. |
| `docker-compose.yml` | MongoDB, API, client, dependencies, health checks, ports, and persistent volume. |
| `.github/workflows/ci.yml` | CI install, test, and client-build steps. |
| `.env.example` | Placeholder names/examples only; not a runtime secret source. |
| `README.md`, `docs/EXPLAINED.md`, `AI_LOG.md` | Setup/API overview, implementation explanation, and recorded AI/testing history. |

---

## 4. Application Startup: Complete Execution Flow

### Docker Compose startup

1. Run `docker compose up -d --build` from the repository root.
2. Compose starts `mongo` from `mongo:8.0`; its `mongosh` ping health check must pass.
3. The `server` container waits for Mongo's healthy state. It uses `MONGODB_URI` with hostname `mongo`, not `localhost`.
4. `server/src/server.js` loads dotenv, runs `loadConfig()`, calls `connectDatabase()`, then starts Express listening on its configured port.
5. The API health check calls `GET /healthz`. `server/src/app.js` returns 200 only when Mongoose state is connected; otherwise it returns 503.
6. The `client` container waits for the server health check. Its Nginx server serves the Vite build on port 8080.
7. The browser requests the single-page app from Nginx. Nginx serves static assets, forwards `/api/` and `/healthz` to `server:3000`, and falls back to `index.html` for client-side routes.

The server validates `MONGODB_URI` and `JWT_SECRET` before it listens. `DEPLOYMENT_WEBHOOK_API_KEY` is optional at API startup, but the webhook endpoint returns a configuration error until a sufficiently long key is set. Compose defaults the JWT value to empty when unset, so startup fails validation until a local value is supplied.

### Relevant source and commands

- `docker-compose.yml`: container ordering, ports, environment mapping, named MongoDB volume.
- `server/Dockerfile`: production Node image and `npm start`.
- `client/Dockerfile`: build stage and unprivileged Nginx runtime.
- `server/src/server.js`, `server/src/config/env.js`, `server/src/config/database.js`: API process boot.
- `server/src/app.js`: Express middleware and endpoint registration.
- `client/nginx.conf`: frontend serving and reverse proxy.
- `client/vite.config.js`: local development proxy.

```sh
docker compose config -q
docker compose build
docker compose up -d --build
docker compose ps
docker compose logs -f server
docker compose logs -f client
docker compose logs -f mongo
curl --fail http://localhost:3000/healthz
curl --fail http://localhost:8080/healthz
docker compose down
```

`docker compose down` preserves the named `mongo-data` volume. `docker compose down -v` removes it and deletes persisted MongoDB data.

---

## 5. Authentication: Registration and Login

### Registration sequence

1. `client/src/pages/AuthPage.jsx` controls the email/password form and calls `register(form)` from `useAuth()`.
2. `client/src/context/AuthContext.jsx` calls `authApi.register(details)`, then signs the same user in via the standard `login()` flow.
3. `client/src/api/endpoints.js` sends `POST /auth/register` through the Axios client. The server mount makes this `/api/v1/auth/register`.
4. `server/src/routes/authRoutes.js` applies `validateRequest(registerSchema)`.
5. `server/src/validators/authSchemas.js` requires a valid email and a password of at least 8 characters and at most 72 UTF-8 bytes. The strict object schema rejects extra fields such as `role`.
6. `server/src/controllers/authController.js` calls `authService.register()` with only validated body data.
7. `server/src/services/authService.js` hashes the password using bcrypt with 12 salt rounds and explicitly writes `role: "member"`.
8. `User` in `server/src/models/User.js` persists `email`, `passwordHash`, and `role`. The hash has `select: false`, excluding it from ordinary Mongoose reads.
9. The controller returns HTTP 201 with `{ data: { user: { id, email, role } } }`; it does not return the password hash or issue a token during this endpoint.
10. The frontend context then performs normal login and stores the access token.

Relevant source excerpts:

```js
// server/src/services/authService.js
const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
user = await User.create({ email, passwordHash, role: "member" });
```

```js
// server/src/validators/authSchemas.js
export const registerSchema = z.object({
  email: z.string().email().max(254).transform((value) => value.trim().toLowerCase()),
  password: passwordSchema,
}).strict();
```

### Login sequence

1. `AuthPage.jsx` submits credentials to `AuthContext.login()`.
2. `authApi.login()` posts to `/auth/login`.
3. The route applies `loginSchema`, which normalizes the email and rejects malformed/empty credentials.
4. `authController.login()` calls `authService.login()`.
5. `authService.login()` looks up the user by normalized email and explicitly selects `+passwordHash`.
6. bcrypt compares the supplied password with the stored hash. Missing user and password mismatch both return `401 INVALID_CREDENTIALS`.
7. `createAccessToken()` signs a JWT with the user's `role`, `sub` set to the user ID, and a one-hour expiry using `getJwtSecret()`.
8. The login response is `{ data: { accessToken, tokenType: "Bearer", expiresIn: 3600, user: { id, email, role } } }`.
9. `AuthContext.login()` stores the token under `cloudpulse_token` in local storage and sets the current user in React state.
10. `ProtectedRoute` waits for session restoration and redirects a visitor without a user to `/login`.
11. On subsequent Axios requests, `client/src/api/client.js` attaches the bearer token. The backend `authenticate` middleware verifies the signature and claims.

```js
// server/src/services/authService.js
function createAccessToken(user) {
  return jwt.sign({ role: user.role }, getJwtSecret(), {
    subject: user.id,
    expiresIn: "1h",
  });
}
```

### Session restoration and logout

On mount, `AuthProvider` checks local storage. With a saved token it calls `GET /auth/me`; a valid response restores the user. If it fails, the context removes the token and clears the user. Logout removes `cloudpulse_token`, clears React state, and `App.signOut()` navigates to `/login` using `window.location.assign`.

The token is stored in browser local storage. The current implementation does not use an HttpOnly cookie or a refresh-token flow.

---

## 6. Authorization and Roles

### JWT authentication

`server/src/middleware/authenticate.js` reads the `Authorization` header and expects `Bearer <token>`. It verifies the JWT using the configured secret, then checks that `sub` is a string and `role` is `admin` or `member`. The middleware sets `req.user = { id, role }`. Missing, malformed, expired, or invalid tokens produce a 401 error.

### Role and ownership access

- `server/src/middleware/requireRole.js` is a reusable guard that checks `req.user.role`; it returns 401 without a user and 403 if the role is not permitted.
- The current feature routers generally use `authenticate` and delegate role-aware visibility to services. There is no separate route that registers Admin-only CRUD operations. The generic `requireRole` middleware exists, but it is not attached to the feature routes in the current route files.
- `serviceService.accessFilter()` returns no owner filter for an Admin and `{ owner: user.id }` for a member.
- `deploymentService`, `incidentService`, `costService`, and `metricsService` first select services visible to the requesting user, then scope related data to those service IDs.
- A member trying to access another member's service or service-linked record normally sees 404, avoiding disclosure that the inaccessible record exists.
- An Admin may view service-linked data across owners. Tests cover service/deployment/cost/incident/metrics access patterns.

### Why public registration cannot create Admins

Registration's Zod schema is strict and has no `role` field. `authService.register()` independently writes `role: "member"`. Sending `role: "admin"` to the public endpoint is rejected as a validation error, not trusted as user input.

### Admin seed and demo data

**The current checked-out seed code reads `ADMIN_EMAIL` and `ADMIN_PASSWORD`.** `server/scripts/seed.js` passes `process.env` to `parseAdminSeedCredentials()` in `server/src/services/adminSeedService.js`, whose Zod schema and `getOrCreateSeedAdmin()` destructure those exact names. `server/src/config/env.js` validates general server configuration (`MONGODB_URI`, `JWT_SECRET`, optional `DEPLOYMENT_WEBHOOK_API_KEY`, and other runtime settings); it does not define either pair of seed credential variables. Seed credentials are validated separately by `adminSeedService.js`.

The earlier successful Docker seed operation used `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`. That records the names used by that earlier operation; those names are **not supported by the current checked-out seed code**. Use the current names below with the current source. The historical command is included only to accurately record what was previously run.

The seed path is:

1. `server/scripts/seed.js` loads dotenv, calls `loadConfig()`, and calls `parseAdminSeedCredentials(process.env)`.
2. `adminSeedService.js` validates an email and password length of at least 12 characters and no more than 72 UTF-8 bytes (bcrypt's input limit).
3. `getOrCreateSeedAdmin()` looks up the normalized email. An existing Admin is returned unchanged, so a rerun does not reset its password. An existing member causes a clear error and is not promoted.
4. If no account exists, bcrypt hashes the configured password with 12 rounds before the User record is created.
5. If concurrent seed processes race to create the same email, a duplicate-key response is handled by re-reading the account and accepting it only if its role is Admin.
6. The script upserts two named demo services, three deployments, three cost records, and two incidents. Stable lookup keys and `upsert` operations make repeated seeding update/retain the sample records rather than intentionally append duplicates.
7. The script logs a success message without credentials. Errors are reported without printing the Admin password.

It uses the regular User model, login route, bcrypt/JWT implementation, and admin ownership behavior; there is no alternate authentication system or Admin-registration endpoint.

For a local/disposable database, set the two variables in the shell and run:

```sh
read -r -p "Admin email: " ADMIN_EMAIL
read -r -s -p "Admin password: " ADMIN_PASSWORD
printf '\n'
export ADMIN_EMAIL ADMIN_PASSWORD
npm run seed --prefix server
unset ADMIN_PASSWORD
```

For the Compose database with the current checked-out source, export those variables and run this one-off seed container:

```sh
docker compose run --rm -e ADMIN_EMAIL -e ADMIN_PASSWORD server npm run seed
```

The earlier successful Docker seed command used:

```sh
docker compose run --rm -e SEED_ADMIN_EMAIL -e SEED_ADMIN_PASSWORD server npm run seed
```

That command documents the prior run, not the current source contract. The current code does not consume `SEED_ADMIN_EMAIL` or `SEED_ADMIN_PASSWORD`.

`server/scripts/seed.js` also requires the normal database/JWT configuration through `loadConfig()`. Do not seed a production database. No real credentials or secret values are included in this guide.

---

## 7. Feature-by-Feature Technical Explanation

Each feature section traces its actual UI, API module, route, controller, service, validator, model, and tests. Where no separate service or UI exists, that limitation is stated.

### 7.1 Service Management

1. **Frontend:** `client/src/pages/ServicesPage.jsx`.
2. **API module:** `servicesApi.list/create/update/remove` in `client/src/api/endpoints.js`.
3. **Routes:** `server/src/routes/serviceRoutes.js`; mounted at `/api/v1/services`.
4. **Controller:** `server/src/controllers/serviceController.js`.
5. **Business logic:** `server/src/services/serviceService.js`.
6. **Validation:** `server/src/validators/serviceSchemas.js`.
7. **Model:** `server/src/models/Service.js`; `owner` references `User`.
8. **Tests:** `server/tests/servicesDeployments.test.js`, `client/src/pages/ServicesPage.test.jsx`.

Execution: a member submits a validated service form; the service is created with `owner: req.user.id`, never an owner supplied by the browser. Listing supports `page`, `limit`, `active`, and `search`; results are sorted newest-first and include pagination. Updates only apply validated service fields. `DELETE /services/:serviceId` sets `isActive` false; it does not delete the MongoDB document or its deployment history. Normal service lookup hides inactive services, while existing deployment records remain readable through deployment detail/list rules tied to the service.

Errors include validation errors for malformed fields, 404 for inaccessible/missing service IDs, and pagination bounds enforced by Zod.

### 7.2 Deployment Management

1. **Frontend:** `client/src/pages/DeploymentsPage.jsx`; read-only list and detail dialog.
2. **API module:** `deploymentsApi.list/get/create` in `client/src/api/endpoints.js`.
3. **Routes:** `server/src/routes/deploymentRoutes.js` and nested creation in `server/src/routes/serviceRoutes.js`.
4. **Controller:** `server/src/controllers/deploymentController.js`.
5. **Business logic:** `server/src/services/deploymentService.js`.
6. **Validation:** `server/src/validators/deploymentSchemas.js`.
7. **Model:** `server/src/models/Deployment.js`, referencing `Service` and optionally `User` via `createdBy`.
8. **Tests:** `server/tests/servicesDeployments.test.js`, `client/src/pages/DeploymentsPage.test.jsx`.

Manual creation is `POST /api/v1/services/:serviceId/deployments`; it verifies an active, accessible service. `deploymentTimes()` defaults `startedAt` to now and sets `finishedAt` to null for `started`, or now for a completed status unless a timestamp is supplied. The schema accepts `dev`, `staging`, or `prod`; `started`, `succeeded`, or `failed`; and validates timestamp order when both timestamps are provided. A partial unique index on `{ service, externalId }` prevents duplicate external deployment IDs.

List filters include page/limit, service, environment, status, and an inclusive `startedAt` date range. Detail reads verify access through the related Service. Deployment status has no update endpoint or edit UI; status is supplied at creation, including through the webhook.

### 7.3 CI/CD Webhook

1. **Frontend:** no UI submits CI webhooks; an external CI system calls the API.
2. **API module:** no browser endpoint wrapper is used for this server-to-server webhook.
3. **Route:** `POST /api/v1/webhooks/deployments` in `server/src/routes/webhookRoutes.js`.
4. **Controller:** `deploymentController.createFromWebhook`.
5. **Business logic:** `deploymentService.createWebhookDeployment()`.
6. **Validation:** `createWebhookDeploymentSchema` in `deploymentSchemas.js`.
7. **Model:** `Deployment`.
8. **Tests:** `server/tests/servicesDeployments.test.js`.

The caller sends `x-api-key` and a JSON payload containing `serviceId`, `environment`, `version`, and optional deployment fields. `requireWebhookKey.js` refuses when the configured key is absent/too short, rejects missing/wrong keys, and uses `timingSafeEqual` after checking equal buffer lengths. `requireWebhookService()` only accepts active services. A duplicate external ID maps to 409 `DEPLOYMENT_EXISTS`; malformed payloads map to 400. The secret is not returned in the deployment response.

### 7.4 Incident Management

1. **Frontend:** `client/src/pages/IncidentsPage.jsx`.
2. **API module:** `incidentsApi` in `client/src/api/endpoints.js`.
3. **Route:** `server/src/routes/incidentRoutes.js`, mounted at `/api/v1/incidents`.
4. **Controller:** `server/src/controllers/incidentController.js`.
5. **Business logic:** `server/src/services/incidentService.js`.
6. **Validation:** `server/src/validators/incidentSchemas.js`.
7. **Model:** `server/src/models/Incident.js`; references service and lifecycle actors.
8. **Tests:** `server/tests/incidents.test.js`, `client/src/pages/IncidentsPage.test.jsx`.

Creation verifies service ownership, starts at `open`, assigns `createdBy`, and appends the first `statusHistory` entry. The allowed transitions are strictly `open → acknowledged → resolved`; each stores actor, timestamp, and history. A conditional `findOneAndUpdate` guards against concurrent lifecycle changes. Invalid, repeated, reversed, or terminal transitions return 409 `INVALID_INCIDENT_TRANSITION`.

List supports service/status/severity/date filters and pagination. Date filters use `createdAt` inclusively. The client exposes only the next allowed lifecycle button for a record's current status, but the backend remains authoritative.

### 7.5 Cloud Cost Management

1. **Frontend:** `client/src/pages/CostsPage.jsx`.
2. **API module:** `costsApi` in `client/src/api/endpoints.js`.
3. **Route:** `server/src/routes/costRoutes.js`.
4. **Controller:** `server/src/controllers/costController.js`.
5. **Business logic:** `server/src/services/costService.js`.
6. **Validation:** `server/src/validators/costSchemas.js`.
7. **Model:** `server/src/models/CostRecord.js`, referencing Service and entering User.
8. **Tests:** `server/tests/costs.test.js`, `client/src/pages/CostsPage.test.jsx`.

Manual record creation requires service, year, month, amount, three-letter currency, and one of `compute`, `storage`, `network`, `database`, `other`. Amounts are finite, nonnegative, and limited to two decimal places. The service validates ownership and stores `enteredBy`. List supports pagination plus service/year/month/currency/category filters. Update changes cost fields but not the linked service or entering user.

`GET /costs/monthly` aggregates a required year by month, currency, and category and includes total and record count. Currency is deliberately retained in the group key so USD and EUR are not added together.

### 7.6 CSV Import

1. **Frontend:** file picker and row errors in `CostsPage.jsx`.
2. **API module:** `costsApi.importCsv(file)` builds multipart form data in `endpoints.js`.
3. **Route:** authenticated `POST /api/v1/costs/import` in `costRoutes.js`.
4. **Controller:** `costController.importCsv`.
5. **Business logic:** `costService.importCosts()` and `parseCsv()`.
6. **Validation:** Multer limits in `middleware/csvUpload.js`; `csvCostRowSchema` in `costSchemas.js`.
7. **Model:** valid rows become `CostRecord` documents via `insertMany`.
8. **Tests:** `server/tests/costs.test.js`, `client/src/pages/CostsPage.test.jsx`.

The request uses multipart field `file`. Multer stores one file in memory, allows at most 1 MiB, accepts `.csv` filenames, and rejects additional fields/parts. `csv-parse/sync` requires exactly these headers, in this order:

```text
serviceId,year,month,amount,currency,category
```

The parser permits up to 1,000 data rows. Each row is validated and its service must be active and accessible to the caller. Valid rows are inserted; invalid or inaccessible rows are reported with the original CSV row number (header is row 1) and field/message entries. Response: `{ data: { createdCount, rejectedCount, errors } }`. Bad file type, missing file, oversized file, invalid headers, parse errors, and too many rows produce request-level errors instead of row errors.

### 7.7 Cost Anomaly Detection

1. **Frontend:** Dashboard and `CostsPage.jsx`.
2. **API module:** `costsApi.anomalies()` in `client/src/api/endpoints.js`.
3. **Route/controller:** authenticated `GET /api/v1/costs/anomalies` and `costController.anomalies`.
4. **Logic/validator/model:** `detectCostAnomalies()` in `costService.js`; `costAnomaliesQuerySchema`; `CostRecord`.
5. **Tests:** `server/tests/costs.test.js`, `client/src/pages/DashboardPage.test.jsx`.

The request selects year/month and optionally a visible service. Records are grouped by service, year, month, and currency. Current-month totals are compared with the immediately previous calendar month, including year rollover. If there is no previous total, the result has `previousTotal: null`, `percentageChange: null`, `isAnomaly: false`, and reason `no_previous_month`. If the baseline is zero, a positive current total is an anomaly with reason `previous_month_zero`; percentage change remains null. Otherwise:

```text
percentageChange = ((currentTotal - previousTotal) / previousTotal) × 100
isAnomaly = percentageChange >= COST_ANOMALY_THRESHOLD_PERCENT
```

The threshold defaults to 30. The response is `{ data: [anomaly...], thresholdPercent }`. On the browser client, `costsApi.anomalies()` returns this envelope object; `DashboardPage` correctly filters `anomalies.data`. This was fixed after the dashboard previously treated the envelope as an array.

### 7.8 DORA Metrics

1. **Frontend:** `DashboardPage.jsx` calls `metricsApi.dora()`.
2. **API module:** `metricsApi` in `client/src/api/endpoints.js`.
3. **Route/controller:** authenticated `GET /api/v1/metrics/dora` in `metricsRoutes.js`, handled by `metricsController.dora`.
4. **Logic:** `metricsService.getDoraMetrics()`.
5. **Validation:** `doraQuerySchema` requires offset-aware ISO datetimes `from` and `to` with `from < to`; optional `serviceId` must be a Mongo ObjectId string.
6. **Models:** `Deployment` fields `status`, `startedAt`, `finishedAt`; `Incident` fields `status`, `createdAt`, `resolvedAt`; `Service` determines visibility.
7. **Tests:** `server/tests/metrics.test.js`, including hand-calculated values, empty/missing timestamp cases, access boundaries, and inclusive boundaries.

The range matches timestamps with `$gte` and `$lte`, so both endpoints are included. `serviceId`, if provided, must be visible to the caller. Members only include their own services; Admins include all services.

| Metric | Implemented calculation |
|---|---|
| Deployment Frequency | Successful completed deployments whose `finishedAt` is in the range ÷ exact range duration in days. |
| Lead Time for Changes | Average `finishedAt - startedAt` for completed `succeeded` or `failed` deployments selected by `finishedAt` in range. This is a deployment-duration proxy, not commit-to-production time. |
| Change Failure Rate | `failed` completed deployments ÷ all completed (`succeeded` + `failed`) deployments × 100. Empty denominator returns zero. |
| Mean Time to Restore | Average `resolvedAt - createdAt` for resolved incidents selected by `resolvedAt` in range. Legacy resolved incidents with null `resolvedAt` may be selected by `createdAt`, but their duration is skipped because there is no valid resolution timestamp. |

Duration records with absent, invalid, or reversed timestamps are skipped and counted. Empty collections return zero-valued averages/rates and counts. API output includes units, included/skipped counts, completed deployment counts, resolved incident counts, and period boundaries.

### 7.9 Dashboard

1. **Frontend:** `client/src/pages/DashboardPage.jsx`.
2. **API functions:** `metricsApi.dora`, `deploymentsApi.list`, `incidentsApi.list`, `servicesApi.list`, `costsApi.monthly`, `costsApi.anomalies`.
3. **Backend endpoints:** `/metrics/dora`, `/deployments`, `/incidents`, `/services`, `/costs/monthly`, `/costs/anomalies`.
4. **Controllers/services/models:** respective feature controllers and services; DORA uses Deployment/Incident/Service, cloud spend uses CostRecord/Service.
5. **Validation:** each endpoint's existing query schema.
6. **Tests:** `client/src/pages/DashboardPage.test.jsx`; backend contracts in `metrics.test.js`, `costs.test.js`, and `servicesDeployments.test.js`.

`useLoad()` loads all six resources concurrently. The selected period changes DORA range only; the summary also requests the recent deployments, open incidents, service page, monthly costs for the current year, and current-month anomalies. The page renders metric cards, cost lines using Recharts, workspace health counts, and recent deployments. It shows shared loading/error/retry states and empty states when cost/deployment data is absent. The backend service-list request does not set `active=true`, so `serviceCount` is the total of visible services including inactive records even though the UI label says “Active services.”

Response distinctions matter:

- Paginated list APIs return `{ data: [...], pagination }`; the dashboard reads `.data`.
- Monthly costs return `{ data: [...] }`; `costsApi.monthly()` unwraps the array.
- Anomalies return `{ data: [...], thresholdPercent }`; `costsApi.anomalies()` preserves this envelope, so the dashboard reads `anomalies.data`.
- DORA returns `{ data: metricsObject }`; `metricsApi.dora()` unwraps the metrics object.

---

## 8. Important Programming Concepts Used

| Concept | CloudPulse example |
|---|---|
| Node.js and Express | `server.js` runs the API process; `app.js` composes middleware and routers. |
| REST API | Resources use HTTP verbs and paths such as `POST /services`, `GET /deployments`, and `PATCH /incidents/:incidentId`. |
| Middleware/request lifecycle | `authenticate`, `validateRequest`, and route handlers run before controllers; `asyncHandler` forwards rejected promises to `errorHandler`. |
| JWT | Login signs claims with `jsonwebtoken`; `authenticate` verifies the token and creates `req.user`. |
| bcrypt | `authService.register()` hashes plaintext input; login compares it with a selected hash. Only the hash is persisted. |
| Zod | Schemas validate and transform body/query/params before controller execution. Strict schemas reject unexpected fields. |
| Mongoose schema/model | `Service.js` defines required fields, references, timestamps, and indexes, then exports the `Service` model. |
| MongoDB references | `Deployment.service`, `Incident.service`, and `CostRecord.service` refer to a Service document; user refs capture owners and actors. |
| Async/await and errors | Services await database calls; `asyncHandler()` catches promise rejection and `errorHandler()` maps it to JSON. |
| React components/props/hooks/state | `CostsPage` is a page component with `useState` form/filter state; shared `Loading` receives its label as a prop. |
| React Router | `main.jsx` declares login/register and protected workspace routes; `App.jsx` maps workspace pages. |
| Axios interceptor | `client.js` reads local storage and attaches a bearer header to every API request. |
| CSV parsing/upload | `csvUpload.js` bounds multipart upload; `costService.parseCsv()` checks ordered headers; row Zod validation reports row errors. |
| Aggregation/date math | `monthlyCosts()` uses Mongo aggregation stages; DORA and anomaly logic compare stored timestamps/months. |
| Docker/Compose | Node server, static Nginx client, and MongoDB run as separate services on a Compose network. |
| Health checks | Mongo ping, API `/healthz`, and Nginx `/healthz` checks gate service readiness. |
| Environment variables | `loadConfig()` validates server runtime settings; seed credentials are separately validated by `parseAdminSeedCredentials()`. |

---

## 9. Complete API Reference

All API paths below include the `/api/v1` prefix except `/healthz`. JSON success responses generally use `{ data: ... }`; list responses also have `pagination`. Errors use `{ error: { code, message, details? }, requestId }`.

| Method | Endpoint | Purpose | Authentication | Authorization | Request / response / notable statuses |
|---|---|---|---|---|---|
| `GET` | `/healthz` | Liveness/database connectivity check. | None | None | 200 `{ data: { status: "ok", database: "connected" } }`; 503 `{ data: { status: "unavailable", database: "disconnected" } }` if disconnected. |
| `POST` | `/api/v1/auth/register` | Register a member. | None | Public role is fixed to member. | JSON `{ email, password }`; 201 `{ data: { user: { id, email, role } } }`; 400 invalid fields/extra role; 409 duplicate email. |
| `POST` | `/api/v1/auth/login` | Authenticate and issue access JWT. | None | User must have valid credentials. | JSON `{ email, password }`; 200 `{ data: { accessToken, tokenType, expiresIn, user } }`; 400 invalid input; 401 bad credentials. |
| `GET` | `/api/v1/auth/me` | Resolve current authenticated user. | Bearer JWT | Token subject must resolve to a User. | 200 `{ data: { user: { id, email, role } } }`; 401 missing/invalid token or missing account. |
| `POST` | `/api/v1/services` | Create service. | Bearer JWT | Owner assigned from token; member/admin. | JSON `{ name, description?, repositoryUrl? }`; 201 `{ data: service }`; 400 validation. |
| `GET` | `/api/v1/services` | List visible services. | Bearer JWT | Member sees owned; Admin sees all. | Query `page`, `limit`, `active`, `search`; 200 `{ data: [service], pagination: { page, limit, total, totalPages } }`; 400 invalid query. |
| `POST` | `/api/v1/services/:serviceId/deployments` | Create a manual deployment. | Bearer JWT | Service must be active and visible. | Body: `environment`, `version`, optional `commitSha`, `externalId`, `status`, `startedAt`, `finishedAt`; 201 `{ data: deployment }`; 404 inaccessible service; 400 invalid data; 409 duplicate external ID. |
| `GET` | `/api/v1/services/:serviceId` | Read service. | Bearer JWT | Member owner or Admin; inactive services are hidden. | 200 `{ data: service }`; 404 missing/inaccessible/inactive. |
| `PATCH` | `/api/v1/services/:serviceId` | Update service descriptive fields. | Bearer JWT | Member owner or Admin. | Body may include `name`, `description`, `repositoryUrl`; 200 `{ data: service }`; 400 invalid/empty update; 404 inaccessible. |
| `DELETE` | `/api/v1/services/:serviceId` | Soft-deactivate service. | Bearer JWT | Member owner or Admin. | No request body; sets `isActive:false`; 200 `{ data: service }`; 404 inaccessible. |
| `GET` | `/api/v1/deployments` | List deployments. | Bearer JWT | Service ownership scoping; Admin sees all. | Query `page`, `limit`, `serviceId`, `environment`, `status`, `from`, `to`; range applies inclusively to `startedAt`; 200 list envelope; 400 invalid query; 404 inaccessible service filter. |
| `GET` | `/api/v1/deployments/:deploymentId` | Read deployment detail. | Bearer JWT | Access checked through related service. | 200 `{ data: deployment }`; 404 missing/inaccessible. |
| `POST` | `/api/v1/webhooks/deployments` | Record CI deployment. | `x-api-key` | Key must match configured value; service must be active. | JSON `serviceId`, `environment`, `version`, optional deployment fields; 201 `{ data: deployment }`; 400 invalid; 401 wrong/missing key; 503 webhook key not configured; 404 unavailable service; 409 duplicate ID. |
| `POST` | `/api/v1/incidents` | Open incident. | Bearer JWT | Service must be visible and active. | Body `serviceId`, `title`, optional `description`, `severity`; 201 `{ data: incident }`; 400 validation; 404 inaccessible service. |
| `GET` | `/api/v1/incidents` | List incidents. | Bearer JWT | Member's services or Admin's visible services. | Query `page`, `limit`, `serviceId`, `status`, `severity`, `from`, `to`; dates filter `createdAt`; 200 list envelope; 400 invalid query. |
| `GET` | `/api/v1/incidents/:incidentId` | Read incident. | Bearer JWT | Access checked via service; inactive service is allowed for historical incident reads. | 200 `{ data: incident }`; 404 missing/inaccessible. |
| `PATCH` | `/api/v1/incidents/:incidentId` | Edit incident fields or advance lifecycle. | Bearer JWT | Access checked via service. | Body: optional `title`, `description`, `severity`, `status`; 200 `{ data: incident }`; 400 invalid body; 404 inaccessible; 409 invalid lifecycle transition or concurrent change. |
| `POST` | `/api/v1/costs` | Create monthly cost. | Bearer JWT | Service must be visible and active. | Body `serviceId`, `year`, `month`, `amount`, `currency`, `category`; 201 `{ data: costRecord }`; 400 invalid values; 404 inaccessible service. |
| `GET` | `/api/v1/costs` | List cost records. | Bearer JWT | Related service must be visible. | Query `page`, `limit`, `serviceId`, `year`, `month`, `currency`, `category`; 200 list envelope; 400 invalid query; 404 inaccessible service filter. |
| `POST` | `/api/v1/costs/import` | Import CSV costs. | Bearer JWT | Each row's service must be visible/active. | Multipart field `file`; 200 `{ data: { createdCount, rejectedCount, errors } }`; 400 missing/wrong/malformed file or headers; 413 over 1 MiB. |
| `GET` | `/api/v1/costs/monthly` | Aggregate costs for a year. | Bearer JWT | Optional service filter is ownership-scoped. | Query required `year`, optional `serviceId`; 200 `{ data: [{ month, currency, category, total, recordCount }] }`; 400/404 invalid or inaccessible service. |
| `GET` | `/api/v1/costs/anomalies` | Compare selected month to previous month. | Bearer JWT | Optional service filter is ownership-scoped. | Query required `year`, `month`, optional `serviceId`; 200 `{ data: [anomaly], thresholdPercent }`; 400/404 invalid or inaccessible service. |
| `PATCH` | `/api/v1/costs/:costId` | Update cost fields. | Bearer JWT | Record's service must be visible. | Body may include year/month/amount/currency/category; 200 `{ data: costRecord }`; 400 invalid/empty; 404 missing/inaccessible. |
| `GET` | `/api/v1/metrics/dora` | Calculate DORA metrics. | Bearer JWT | Optional service filter must be visible; Admin sees cross-owner data. | Query required offset-aware ISO `from`, `to`, optional `serviceId`; 200 `{ data: metrics }`; 400 invalid range; 404 inaccessible service. |

### Query and body details

- Pagination defaults in schemas are `page=1`, `limit=20`; maximum limit is 100 (pages such as Dashboard may explicitly request another limit).
- Date strings require an explicit timezone offset. Where listed as an inclusive range, backend comparison uses `$gte` and `$lte`.
- Currency input is normalized to uppercase three-letter codes.
- Body schemas are strict. Unknown keys are rejected instead of silently accepted.
- A 404 for an inaccessible service-linked record is deliberate ownership behavior, not proof that the record does not exist.

---

## 10. Complete Execution Traces

### 10.1 Registration → login → JWT → dashboard

1. `AuthPage.submit()` passes form data to `AuthContext.register()`.
2. `authApi.register()` posts to `/auth/register`.
3. `authRoutes.js` validates with `registerSchema`; `authController.register()` invokes `authService.register()`.
4. `authService.register()` bcrypt-hashes the password and creates a member `User`.
5. The context calls `AuthContext.login()`, which calls `authApi.login()`.
6. `authService.login()` compares the password, signs an expiring JWT and returns safe user data.
7. The context stores the token; `ProtectedRoute` allows entry after the user state is set.
8. `DashboardPage` starts its data requests; `client.js` attaches the JWT to each request.
9. The dashboard renders metrics and summaries from the API responses.

### 10.2 Authenticated request → database → response

1. A page calls a function from `client/src/api/endpoints.js`.
2. `client/src/api/client.js` attaches the token.
3. The matching router in `server/src/routes/` applies `authenticate` and, where applicable, `validateRequest`.
4. `asyncHandler()` wraps the controller and forwards rejections.
5. The controller passes validated data and `req.user` to a service.
6. The service checks ownership and calls Mongoose.
7. The controller returns a status code and JSON `data`/`pagination` envelope.
8. Errors reach `errorHandler()`, which emits a stable error envelope and request ID.

### 10.3 Service creation

1. `ServicesPage` submits its form to `servicesApi.create()`.
2. `POST /api/v1/services` authenticates and validates `createServiceSchema`.
3. `serviceController.create()` calls `createService(data, req.user)`.
4. `serviceService.createService()` adds the authenticated user ID as `owner`.
5. `Service.create()` persists the record; response is 201 with `{ data: service }`.

### 10.4 CI webhook → deployment

1. CI posts deployment metadata to `/api/v1/webhooks/deployments`.
2. `requireWebhookKey` validates `x-api-key` with a timing-safe comparison.
3. `createWebhookDeploymentSchema` validates service ID and deployment fields.
4. `deploymentController.createFromWebhook()` calls `createWebhookDeployment()`.
5. The service confirms the service is active, applies timestamp defaults, writes `source: "webhook"`, and creates the Deployment.
6. A duplicate `externalId` for a service produces 409; success returns the deployment record without the API key.

### 10.5 Incident open → acknowledge → resolve → MTTR

1. `IncidentsPage` submits a new incident through `incidentsApi.create()`.
2. The route validates `createIncidentSchema`; `createIncident()` verifies service ownership and writes status `open` with creator and initial history.
3. An authorized user selects Acknowledge. `updateIncident()` validates the transition, writes actor/time, appends history, and conditionally updates only an open incident.
4. An authorized user selects Resolve. The service similarly requires acknowledged state and records `resolvedBy`, `resolvedAt`, and history.
5. `metricsService.getDoraMetrics()` selects resolved incidents by `resolvedAt` (or legacy `createdAt` fallback for null resolution timestamps).
6. It averages valid `resolvedAt - createdAt` durations; invalid or missing durations are skipped and counted.

### 10.6 Manual cost → aggregation → anomaly detection

1. `CostsPage` submits cost fields via `costsApi.create()`.
2. `createCostSchema` validates input; `createCost()` checks service access and writes CostRecord with `enteredBy`.
3. `costsApi.monthly()` requests `/costs/monthly`; `monthlyCosts()` groups by month/currency/category and sums amounts.
4. `costsApi.anomalies()` requests the selected year/month; `detectCostAnomalies()` reads current and previous month totals per service/currency.
5. The controller returns `{ data, thresholdPercent }`; the client page marks anomaly rows and the dashboard counts `anomalies.data` items where `isAnomaly` is true.

### 10.7 CSV upload → parsing → validation → insert

1. `CostsPage.upload()` takes the selected file and calls `costsApi.importCsv(file)`.
2. The API module creates `FormData` with field name `file`.
3. `csvUpload` uses Multer memory storage and enforces extension, file size, and single-file limits.
4. `costService.parseCsv()` checks ordered headers and row count using `csv-parse/sync`.
5. Each row is checked against `csvCostRowSchema`, then its service is checked for visibility and active state.
6. Accepted records are inserted; rejected rows are returned with original row numbers and field errors.
7. `CostsPage` displays the summary and row-level rejection details.

### 10.8 DORA metrics calculation

1. Dashboard builds the selected period's `from` and `to` values.
2. `metricsApi.dora()` sends them to `/metrics/dora`.
3. `doraQuerySchema` validates datetime format, order, and optional service ID.
4. `getDoraMetrics()` finds service IDs visible to the caller.
5. It queries completed deployments by `finishedAt` and resolved incidents by resolution range/fallback.
6. It calculates frequency, deployment-duration proxy, failure percentage, and restore duration; invalid timestamp pairs are skipped.
7. The structured response contains values, units, range, and relevant counts.

### 10.9 Admin seed → login → cross-user access

1. Operator sets `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the environment and runs the seed script.
2. `loadConfig()` validates base server settings; `parseAdminSeedCredentials()` validates Admin inputs.
3. `getOrCreateSeedAdmin()` finds or creates a bcrypt-hashed Admin; existing Admin password is preserved; member collision fails safely.
4. The remainder of `seed.js` idempotently upserts demo services, deployments, cost records, and incidents owned by that Admin.
5. The Admin signs in through the same `/api/v1/auth/login` used by members.
6. `authenticate` sets `req.user.role = "admin"` from signed token claims.
7. Feature services omit the owner filter for Admin, so cross-owner data is visible; a member's service filter remains restricted to their own ID.

---

## 11. Business Logic and Formulas

### Service ownership

```text
member-visible services = Service documents where owner == authenticated user ID
admin-visible services  = all Service documents
```

Creation always uses the authenticated ID; clients cannot choose ownership. Related records are filtered using visible service IDs.

### Deployment processing

- Manual deployments require an active, visible service.
- Webhook deployments require a valid API key and an active service.
- If `startedAt` is absent, it defaults to creation time.
- If `finishedAt` is absent, it defaults to null for `status: started`; otherwise it defaults to current time.
- External deployment IDs are unique per service when present.
- List date bounds apply to `startedAt`; DORA selection uses `finishedAt`.
- Deactivating a service does not delete deployment history.

### Incident lifecycle

```text
open → acknowledged → resolved
```

No reverse, skipped, repeated, or post-resolution transition is allowed. Each accepted status change captures a status, change time, and actor in `statusHistory`; acknowledgment/resolution also populate dedicated actor/timestamp fields.

### Cost aggregation

For each group `(year, month, currency, category[, service])`:

```text
total = sum(amount)
recordCount = number of cost records in the group
```

Different currencies never share an aggregation group. Amounts are validated to at most two decimal places.

### Anomaly detection

For each `(service, currency)` and selected current month:

```text
changePercent = (currentTotal - previousTotal) / previousTotal × 100
anomaly = changePercent >= configured threshold
```

Edge cases:

- No previous-month group → not anomalous, no percentage.
- Previous total zero and current positive → anomalous, no percentage (division by zero avoided).
- Previous total zero and current zero → not anomalous.
- Negative changes are not flagged by a positive increase threshold.
- January compares against December of the previous year.

### DORA formulas

Let `D = (to - from) / 86,400,000` exact days. The API requires `from < to` and both query boundaries are inclusive for timestamp matching.

```text
Deployment Frequency = successful completed deployments / D
Lead Time proxy       = average(finishedAt - startedAt) for completed deployments
Change Failure Rate   = failed completed deployments / completed deployments × 100
MTTR                  = average(resolvedAt - createdAt) for valid resolved incidents
```

“Completed” deployments for lead time/failure rate have status `succeeded` or `failed` and `finishedAt` in the range. Frequency counts only successful deployments. Lead time is **not** commit-to-production: the Deployment schema has `commitSha` but no commit timestamp. For MTTR, a legacy resolved incident with null `resolvedAt` can be included by `createdAt` for the query but does not contribute a valid duration. Missing/reversed/non-finite timestamp pairs are skipped and included in skipped counts. Empty averages/rates are zero.

---

## 12. Testing

### Backend

- **Runner:** Jest, invoked by the `server` package script with `--runInBand`.
- **HTTP integration:** Supertest makes requests directly against the Express app.
- **Database isolation:** each test file creates a MongoDB Memory Server and clears relevant collections between tests; no production database or credentials are required.
- **Coverage focus:** auth registration/login/role injection/seed idempotence; service/deployment ownership and webhook; incident lifecycle; cost validation/CSV/aggregation/anomalies; hand-calculated DORA and date/access edges.
- Current files: `server/tests/auth.test.js`, `servicesDeployments.test.js`, `incidents.test.js`, `costs.test.js`, `metrics.test.js`.

### Frontend

- **Runner:** Vitest with jsdom; `client/src/testSetup.js` loads jest-dom matchers.
- **Components:** Testing Library renders pages and drives forms/buttons.
- **API boundaries:** tests mock endpoint functions or use a custom Axios adapter to verify contracts and bearer-token attachment.
- Current files: `AuthContext.test.jsx`, `api/client.test.js`, `api/endpoints.test.js`, and page test files for Dashboard, Services, Deployments, Incidents, and Costs.

### Current test/build results

The test suites were run while preparing this guide:

| Command | Result |
|---|---|
| `npm test --prefix server` | 5 suites passed; 30 tests passed. |
| `npm test --prefix client` | 8 test files passed; 15 tests passed. |
| `npm run build --prefix client` | Vite production build succeeded. |
| `docker compose config -q` | Succeeded with exit code 0 during documentation preparation. |

Run them again with:

```sh
npm test --prefix server
npm test --prefix client
npm run build --prefix client
```

These are implementation test results, not a claim that CI has run against a hosted repository. During documentation preparation, the commands above and `docker compose config -q` were run; a live Compose startup and health-check curl were not repeated then. In an earlier Docker verification, the first startup attempt failed because the required JWT secret was missing. A later successful verification reported MongoDB, server, and client containers healthy, and both `/healthz` curls returned HTTP 200. This historical result does not assert that the stack is running now.

---

## 13. Docker and CI/CD

### Dockerfiles and Compose

- `server/Dockerfile` uses Node 22 Bookworm Slim, installs production dependencies, copies `src` and `scripts`, runs as the `node` user, exposes port 3000, and starts with `npm start`.
- `client/Dockerfile` builds the Vite app in a Node stage and copies `dist` into `nginxinc/nginx-unprivileged`; Nginx listens on 8080.
- `docker-compose.yml` defines `mongo`, `server`, and `client`. The MongoDB `mongo-data` named volume persists `/data/db`.
- Compose uses health-based dependencies: server waits for Mongo; client waits for server.
- Images use standard Node/Nginx/Mongo base images and no architecture-specific binary is pinned in the Dockerfiles. No explicit platform is configured. A complete Compose stack was previously verified healthy on this workstation, but an Apple Silicon/ARM-specific image build was not separately recorded.

### Nginx and health checks

`client/nginx.conf` serves static content and SPA fallback, proxies `/api/` to `server:3000`, and proxies `/healthz` to the API. Mongo uses `mongosh` ping. Server's health check calls its `/healthz`. Nginx's health check requests its `/healthz` proxy.

### GitHub Actions

`.github/workflows/ci.yml` triggers on pushes and pull requests. It uses `ubuntu-latest`, Node 22, npm caching, `npm ci` for server/client, backend tests, frontend tests, and client production build. It does not currently build Docker images or require production secrets.

### Useful commands

```sh
docker compose config -q
docker compose build
docker compose up -d --build
docker compose ps
docker compose logs -f server
docker compose logs -f client
docker compose logs -f mongo
docker compose down
```

To seed the already-configured Compose MongoDB using the current source, export `ADMIN_EMAIL` and `ADMIN_PASSWORD`, then use:

```sh
docker compose run --rm -e ADMIN_EMAIL -e ADMIN_PASSWORD server npm run seed
```

---

## 14. Security

### Implemented

- Public registration has strict input validation and hardcodes role to member.
- Passwords are bcrypt-hashed; hashes are excluded from normal User queries and never returned in API response objects.
- JWTs expire after one hour and require a configured secret of at least 32 characters.
- Protected routes verify token signature, subject, and role claim.
- Feature services enforce service ownership; Admin access is based on the verified role.
- Webhook API keys are compared timing-safely and never included in the response.
- Zod schemas validate body, query, path, and CSV fields; JSON bodies are limited to 16 KiB.
- CSV upload is bounded to one in-memory `.csv` file of at most 1 MiB, no additional fields/parts, and no more than 1,000 rows.
- Helmet is enabled, Express hides `x-powered-by`, and Pino/Pino HTTP provide structured logs with redaction configured for authorization/password/token fields.
- Errors use a consistent JSON envelope; unexpected server errors are logged without exposing the internal error message to the caller.
- Environment examples use placeholders; `.env` is ignored. The seed validates Admin input and does not print passwords.

### Configuration caveats and possible improvements

- `cors()` is enabled without an origin allowlist in `app.js`; deployment-specific origin restrictions are a future hardening option.
- The JWT is kept in local storage; an HttpOnly-cookie/session design and refresh/revocation strategy are not implemented.
- `requireRole` exists but current feature routers primarily enforce access through service ownership logic; no explicit Admin-only product endpoint is currently mounted.
- The seed is a manual operation against whichever Mongo URI is configured. Operators must guard against targeting production.
- Rate limiting and a password reset workflow are not present in the inspected implementation.

---

## 15. Troubleshooting

| Symptom | Root cause | Resolution and relevant code |
|---|---|---|
| Compose server becomes unhealthy at startup. | `server/src/config/env.js` requires `JWT_SECRET` to be at least 32 characters. Compose supplies an empty default if the variable is missing. | Set a private local value in the ignored environment file before `docker compose up`. Check `docker compose logs server`; see `docker-compose.yml`, `env.js`, and `server.js`. The first recorded startup attempt failed for this reason. A later Docker verification succeeded with MongoDB, server, and client healthy and both health endpoints returning HTTP 200. Neither historical result says whether the containers are running now; current status must be checked with `docker compose ps` and health requests. |
| Deployment webhook responds with service unavailable. | The API can start without `DEPLOYMENT_WEBHOOK_API_KEY`, but `requireWebhookKey.js` refuses the endpoint if it is absent or shorter than 32 characters. | Configure a private key of sufficient length and restart the API. This key is optional for general API startup, required for webhook operation. |
| Dashboard used to render blank with `TypeError: d.filter is not a function`. | The anomalies endpoint returns `{ data: [...], thresholdPercent }`, but the dashboard had treated the whole object as an array. | `DashboardPage.jsx` now filters `anomalies.data`; `DashboardPage.test.jsx` covers the actual envelope. |
| Costs page used to receive a validation error with `serviceId=`. | “All services” was passed as an empty string, while backend validation accepts only a 24-character ObjectId. | `CostsPage.jsx` only adds `serviceId` for a valid specific ObjectId; its test checks both all-services and selected-service requests. Backend validation remains strict. |
| Admin seed rejects old variable names or reports missing inputs. | The earlier successful Docker seed used `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`, but the current checked-out service schema reads `ADMIN_EMAIL` and `ADMIN_PASSWORD`; `server/src/config/env.js` does not parse seed variables. | With the current source, export `ADMIN_EMAIL` and `ADMIN_PASSWORD`. The `SEED_ADMIN_*` command is historical and will not satisfy current seed validation. See `server/src/services/adminSeedService.js` and `server/scripts/seed.js`. |
| Seed refuses an existing email. | That address belongs to a member. The script intentionally does not promote users. | Choose an unused Admin email or resolve the account outside the seed workflow after verifying ownership. Existing Admins are kept and their password is not reset. |
| `/healthz` reports database disconnected or 503. | Mongoose is not in connected ready state, commonly because MongoDB is still starting or `MONGODB_URI` resolves incorrectly. | Check Mongo health and server logs; use Compose service hostname `mongo` from inside the server container. `connectDatabase()` runs before `app.listen()`. |
| Browser API request fails in local development. | Vite proxy defaults to the local API target; runtime API base defaults to `/api/v1`. The dev proxy target variable and Axios API base variable are distinct. | Check `VITE_BACKEND_URL` in `vite.config.js` for proxy destination; `VITE_API_URL` in `client/src/api/client.js` changes Axios base URL. Nginx provides the Compose `/api/` proxy. |

### Existing documentation discrepancies

- The prior successful Docker seed operation used `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`; current checked-out source and updated README use `ADMIN_EMAIL` and `ADMIN_PASSWORD`. These represent different revisions/contracts, so the historical command is labeled separately from the current command.
- The existing `docs/EXPLAINED.md` documents the main model/API/security/DORA behavior but does not yet describe the recently added Admin seed service and demo seeding in detail.
- `README.md` says frontend pages are small and gives a high-level API overview; this guide expands the actual route contracts. The frontend API base uses `VITE_API_URL`, while the local Vite proxy target is configured by `VITE_BACKEND_URL`; these have different purposes.
- The Dashboard health label says “Active services,” but the Dashboard fetches its service list without the `active=true` filter; its total can include inactive services.
- An initial Stage 8 startup attempt did not reach healthy API/client state because the local configuration lacked a valid JWT secret; a later verification did reach healthy MongoDB/server/client containers and received HTTP 200 from both health endpoints. These are historical outcomes. The current task did not check whether any containers are running.

---

## 16. Interview and Viva Preparation

### 16.1 Technical questions (30)

1. **What does CloudPulse solve?** It centralizes service/deployment history, incident lifecycle, cost records, and operational metrics behind one API and dashboard.
2. **What does MERN mean here?** MongoDB, Express, React, and Node.js; Vite is used to develop/build React.
3. **Why separate routes, controllers, and services?** Routes compose HTTP concerns; controllers map HTTP to calls/responses; services keep business and persistence rules out of route declarations.
4. **What is a Mongoose model?** A schema-backed interface to a MongoDB collection; `Service.js` defines validation and indexes then exports `Service`.
5. **How are relationships modeled?** Related records hold ObjectId references, e.g. `Deployment.service` points to `Service`.
6. **What is middleware?** A request-processing function called before/after route logic, such as `authenticate` or `validateRequest`.
7. **How does CloudPulse validate requests?** Zod schemas are applied in routes and normalized values are put in `res.locals.validated`.
8. **Why use `.strict()` in schemas?** Unexpected properties such as a registration `role` are rejected rather than silently trusted.
9. **How are errors handled?** `asyncHandler` forwards rejections to `errorHandler`, which maps errors to JSON with code/message/request ID.
10. **How are passwords stored?** bcrypt hash from `authService.register`; User's `passwordHash` is excluded by default.
11. **How does login avoid revealing if an email exists?** Both missing user and password mismatch return the same invalid-credentials response.
12. **What is in the JWT?** Role claim and subject user ID, signed with a configured secret and expiring in one hour.
13. **How does the frontend attach tokens?** Axios request interceptor reads `cloudpulse_token` from local storage.
14. **What does `ProtectedRoute` do?** It waits for session restoration and redirects unauthenticated visitors to login.
15. **Is client-side protection sufficient?** No; backend middleware and service-level ownership checks enforce access.
16. **How does pagination work?** Query schema bounds page/limit; service uses skip/limit and returns total counts/pages.
17. **What is soft deletion here?** Service deletion sets `isActive:false`; the record and related history remain stored.
18. **How are duplicate webhook deployments prevented?** A partial unique index on service/externalId plus a translated 409 error.
19. **How does incident transition history work?** The service permits only forward transitions and stores actor/time in history.
20. **How does the backend prevent concurrent incident transition races?** It conditionally updates only if the stored old status still matches.
21. **What does Multer do?** Parses multipart upload and stores the bounded CSV in memory.
22. **What does csv-parse do?** Parses CSV bytes into row objects using expected column headers.
23. **How are CSV errors reported?** Each invalid/inaccessible row includes the source row number and field/message entries.
24. **Why aggregate costs by currency?** Adding unlike currencies would produce an invalid total; currency is part of the grouping key.
25. **How does anomaly detection handle zero previous spend?** It avoids division by zero and flags a positive current total.
26. **What is the DORA lead-time caveat?** It measures startedAt-to-finishedAt deployment duration because commit timestamps are not stored.
27. **How is MTTR measured?** Average `resolvedAt - createdAt` for eligible resolved incidents with valid timestamps.
28. **What does Docker Compose provide?** Service DNS, startup dependencies, health checks, ports, and persistent Mongo volume.
29. **How does Nginx support the SPA?** It serves assets and falls back to `index.html` for client-side routes.
30. **What does CI check?** Installs server/client packages, runs both test suites, and builds the client on pushes and pull requests.

### 16.2 Architecture questions (15)

1. **Why a layered backend?** It separates HTTP mapping from business rules and storage, making behavior testable.
2. **Why model services as an ownership boundary?** Deployments, incidents, costs, and metrics can all derive visibility from one service relationship.
3. **Why does the browser use `/api/v1`?** It gives one versioned API base and works through either Vite proxy or Nginx proxy.
4. **Why have both Vite and Nginx proxies?** Vite serves local development; Nginx routes production-container traffic.
5. **Why use a shared Axios client?** Base URL, auth header, and response error normalization are consistent across pages.
6. **Why use an AuthContext?** Login/session state is shared by routing, navigation, and pages without prop-drilling.
7. **Why separate page data loading from APIs?** `useLoad` standardizes loading/error/retry behavior while endpoints remain feature-specific.
8. **Why MongoDB references instead of embedding all records?** Services, deployments, incidents, and costs are independently queried and have distinct lifecycles.
9. **Why keep MongoDB behind Compose service DNS?** Container addresses are dynamic; the service name is stable on the Compose network.
10. **Why gate services on health, not just start order?** A started Mongo process may not yet accept database connections.
11. **Why use a named volume?** MongoDB data survives container recreation and ordinary Compose down/up.
12. **Why are CI tests separate per package?** Backend and frontend have independent dependencies/runners and can report failures separately.
13. **Why use MongoMemoryServer?** Integration tests can use real Mongo behavior without production credentials or a shared database.
14. **Why does dashboard load concurrently?** Independent dashboard datasets are requested together with `Promise.all`.
15. **What are the most important limitations?** Lead time is a deployment-duration proxy; CORS is open by default; JWT uses local storage; live Compose startup is not verified by the current test/build run.

### 16.3 Code-level questions (15)

1. **Where does the API start listening?** `startServer()` in `server/src/server.js`, after config and DB connection.
2. **Where are routers mounted?** `server/src/app.js` under `/api/v1/...`.
3. **Where is registration forced to member?** `authService.register()` explicitly sets `role: "member"`.
4. **Where is the role injection rejected?** Strict `registerSchema` in `authSchemas.js`.
5. **Where does login select the hash?** `User.findOne({ email }).select("+passwordHash")` in `authService.login()`.
6. **Where is the JWT subject assigned?** `createAccessToken()` uses `subject: user.id`.
7. **Where is owner scoping applied to services?** `accessFilter()` in `serviceService.js`.
8. **Where is deployment timestamp defaulting?** `deploymentTimes()` in `deploymentService.js`.
9. **Where is webhook key comparison?** `requireWebhookKey.js`, `timingSafeEqual`.
10. **Where are incident transitions defined?** `TRANSITIONS` and `assertTransition()` in `incidentService.js`.
11. **Where are CSV headers enforced?** `parseCsv()` in `costService.js`.
12. **Where does CSV row-level validation occur?** `csvCostRowSchema.safeParse(row)` in `importCosts()`.
13. **Where does cost monthly grouping happen?** Mongo aggregation `$group` in `monthlyCosts()`.
14. **Where is the dashboard anomaly envelope handled?** `DashboardPage` counts `anomalies.data`.
15. **Where are error responses normalized?** `errorHandler` in `server/src/middleware/errorHandler.js`.

### 16.4 Security questions (10)

1. **Why hash passwords?** A database read should not disclose the original password; bcrypt stores a slow salted hash.
2. **Why does the User schema hide passwordHash?** Prevents accidental exposure in normal query serialization.
3. **Why validate JWT role claims?** Prevents malformed claims from becoming trusted request identity.
4. **Why can users not assign their own role?** Strict registration schema excludes role and service hardcodes member.
5. **How are cross-user records protected?** Service ownership determines which service IDs the caller may query.
6. **Why use timing-safe webhook comparison?** Reduces timing leakage while comparing shared API-key bytes.
7. **What happens when webhook key is absent?** The webhook fails closed with 503; no unauthenticated deployment is created.
8. **How are upload risks reduced?** One CSV, 1 MiB maximum, no extra parts, 1,000-row cap, strict headers and field schemas.
9. **What is a remaining security improvement?** Configure a restrictive CORS allowlist and consider HttpOnly cookies/refresh strategy.
10. **Why not show server exceptions to users?** The central handler returns generic 500 messages and logs the exception for operators.

### 16.5 Testing and deployment questions (10)

1. **What runs backend tests?** Jest and Supertest.
2. **How does the backend test database work?** MongoDB Memory Server creates isolated in-memory MongoDB instances.
3. **What runs frontend tests?** Vitest, jsdom, and Testing Library.
4. **How are API responses tested in the client?** Endpoint mocks and Axios adapter tests check envelopes and token attachment.
5. **How are test users isolated?** Tests clear collections before cases and use test-only tokens/database instances.
6. **What is the current backend test result?** 30 tests across five suites passed during documentation preparation.
7. **What is the current frontend test result?** 15 tests across eight test files passed during documentation preparation.
8. **What does the production build command do?** Vite compiles and bundles the client into `client/dist`.
9. **How can operators inspect Compose health/logs?** Use `docker compose ps` and `docker compose logs -f <service>`.
10. **What does CI omit?** It tests/builds the application but does not build/publish Docker images or perform a live Compose deployment.

---

## 17. Feature-to-File Mapping

| Feature | Frontend page/component | Frontend API | Backend route | Controller | Service | Model | Validator | Tests |
|---|---|---|---|---|---|---|---|---|
| Authentication | `AuthPage.jsx`, `AuthContext.jsx`, `ProtectedRoute.jsx` | `authApi` | `authRoutes.js` | `authController.js` | `authService.js` | `User.js` | `authSchemas.js` | `auth.test.js`, `AuthContext.test.jsx` |
| Admin bootstrap/demo data | No UI; regular login UI | Standard `authApi.login` after seeding | Admin seed is CLI, not an API route | None for seed | `adminSeedService.js`; `scripts/seed.js` | User, Service, Deployment, Incident, CostRecord | Seed Zod schema in `adminSeedService.js` | `auth.test.js`, `servicesDeployments.test.js` |
| Services | `ServicesPage.jsx` | `servicesApi` | `serviceRoutes.js` | `serviceController.js` | `serviceService.js` | `Service.js` | `serviceSchemas.js` | `servicesDeployments.test.js`, `ServicesPage.test.jsx` |
| Deployments/manual | `DeploymentsPage.jsx` | `deploymentsApi` | `deploymentRoutes.js`, nested service deployment route | `deploymentController.js` | `deploymentService.js`, `serviceService.js` | `Deployment.js`, `Service.js` | `deploymentSchemas.js`, `serviceSchemas.js` | `servicesDeployments.test.js`, `DeploymentsPage.test.jsx` |
| CI webhook | No browser page | External CI request | `webhookRoutes.js` | `deploymentController.js` | `deploymentService.js`, `serviceService.js` | `Deployment.js`, `Service.js` | `deploymentSchemas.js`; key middleware | `servicesDeployments.test.js` |
| Incidents | `IncidentsPage.jsx` | `incidentsApi` | `incidentRoutes.js` | `incidentController.js` | `incidentService.js`, `serviceService.js` | `Incident.js`, `Service.js` | `incidentSchemas.js` | `incidents.test.js`, `IncidentsPage.test.jsx` |
| Costs/manual | `CostsPage.jsx` | `costsApi` | `costRoutes.js` | `costController.js` | `costService.js`, `serviceService.js` | `CostRecord.js`, `Service.js` | `costSchemas.js` | `costs.test.js`, `CostsPage.test.jsx` |
| CSV import | `CostsPage.jsx` | `costsApi.importCsv` | `costRoutes.js` | `costController.js` | `costService.importCosts` | `CostRecord.js` | `csvUpload.js`, `csvCostRowSchema` | `costs.test.js`, `CostsPage.test.jsx` |
| Monthly aggregation/anomaly | `CostsPage.jsx`, `DashboardPage.jsx` | `costsApi.monthly/anomalies` | `costRoutes.js` | `costController.js` | `costService.js` | `CostRecord.js`, `Service.js` | `costSchemas.js`, env threshold parser | `costs.test.js`, `DashboardPage.test.jsx` |
| DORA/dashboard | `DashboardPage.jsx` | `metricsApi`, plus deployment/incident/service/cost APIs | `metricsRoutes.js` and feature routes | `metricsController.js` and feature controllers | `metricsService.js` and feature services | `Deployment.js`, `Incident.js`, `Service.js`, `CostRecord.js` | `metricsSchemas.js` and feature query schemas | `metrics.test.js`, `DashboardPage.test.jsx` |
| Shared UI states | `States.jsx`, `useLoad.js` | N/A | N/A | N/A | N/A | N/A | N/A | Page tests |
| API client/session | `AuthContext.jsx`, `ProtectedRoute.jsx` | `client.js`, `endpoints.js` | All mounted routes | Feature controllers | Feature services | Feature models | Feature schemas | `client.test.js`, `endpoints.test.js`, `AuthContext.test.jsx` |

---

## 18. Glossary

| Term | Meaning |
|---|---|
| **API** | Application Programming Interface; here, the HTTP endpoints used by browser and CI clients. |
| **Bearer token** | HTTP authorization scheme where the caller sends a token in the `Authorization` header. |
| **CI/CD** | Continuous Integration / Continuous Delivery; the webhook accepts deployment data from an external pipeline. |
| **CORS** | Cross-Origin Resource Sharing; browser policy controlled by response headers. |
| **CRUD** | Create, Read, Update, Delete; service and cost APIs implement these patterns, with service deletion soft. |
| **DORA** | DevOps Research and Assessment metrics: deployment frequency, lead time, change failure rate, and recovery time. |
| **JWT** | JSON Web Token; signed token carrying claims used for request authentication. |
| **MERN** | MongoDB, Express, React, Node.js stack. |
| **MTTR** | Mean Time to Restore/Recovery; CloudPulse averages incident creation-to-resolution durations. |
| **Multer** | Express middleware used to receive multipart file uploads. |
| **Nginx** | Web server/reverse proxy used to serve the production client and route API requests. |
| **ObjectId** | MongoDB identifier type used for document IDs and references. |
| **RBAC** | Role-Based Access Control; CloudPulse has `admin` and `member` roles and uses role-aware service visibility. |
| **REST** | Resource-oriented HTTP API style using methods such as GET, POST, PATCH, and DELETE. |
| **SPA** | Single-Page Application; React Router handles in-browser navigation while Nginx serves the same app shell. |
| **Soft delete** | Marking a record inactive rather than physically removing it; CloudPulse uses this for services. |
| **Supertest** | Node test library used to send HTTP requests to the Express application in tests. |
| **Vite** | Frontend development server and production bundler for the React client. |
| **Vitest** | Vite-native JavaScript test runner used by the client test suite. |
| **Zod** | Schema validation library used for requests, configuration, and CSV rows. |
