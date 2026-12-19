# CloudPulse implementation explained

This note describes the implementation currently in the repository. It does not describe planned costs features, deployment mutation UI, or other unimplemented behavior.

## Request architecture

The Express application in `server/src/app.js` configures request IDs, Pino HTTP logging, Helmet, CORS, JSON parsing and the central error handler. It exposes `/healthz` and mounts API routers at `/api/v1`.

API requests follow the project layers:

1. **Routes** select the endpoint, add authentication/API-key middleware, and validate params, query or body with Zod.
2. **Controllers** read validated request data, invoke a service, and return the HTTP status and JSON envelope.
3. **Services** implement data access, ownership checks and business rules.
4. **Models** persist records through Mongoose.

The shared error handler returns an HTTP status and `{ error: { code, message, details? }, requestId }`. Successful responses generally use `{ data: ... }`; list endpoints use `{ data: [...], pagination: { page, limit, total, totalPages } }`.

## Models and relationships

- **User** stores a unique lower-cased email, bcrypt `passwordHash` (excluded from ordinary queries), and `admin` or `member` role.
- **Service** has an owner reference to User, descriptive fields, active state and timestamps.
- **Deployment** references a Service and optionally the creating User; it records environment, version, commit SHA, external ID, status, start/finish times and whether the record came from a manual request or webhook.
- **Incident** references a Service and its creator/acknowledger/resolver. It stores severity, status, lifecycle timestamps and status history with actor references.
- **CostRecord** references a Service and entering User and stores year, month, amount, ISO-style three-letter currency and cost category.

These are references rather than embedded service-owned collections. Service ownership drives visibility of related deployment, incident, cost and metric data.

## Authentication and authorization

Registration creates a `member`; it does not issue a token. Login verifies a bcrypt hash and returns a one-hour bearer JWT. `/auth/me` resolves the current user without returning a password hash. The authentication middleware verifies the token signature and its subject/role claims. The server applies service ownership scoping to members; admins may access data across owners. A frontend role display is only UI behavior—the server is the authorization authority.

The deployment webhook is separate from JWT-authenticated routes. It requires `x-api-key`, compares the provided/configured value using a timing-safe comparison, and refuses use if a valid configured key is absent. Never put API keys or JWT signing values in source or container image layers.

Helmet, JSON size limits, request validation, structured logging and a common JSON error response are configured centrally. Pino redacts common credential fields. CORS is enabled by the existing application; this project has not configured a production origin allowlist.

## API flows

- **Services:** authenticated create/list/read/update and soft-deactivation; list endpoints support paging and search/active filtering.
- **Deployments:** authenticated manual creation is nested under a service; list/detail endpoints support owner-aware visibility and filters. CI webhook creation uses `/api/v1/webhooks/deployments`. There is no client feature to update deployment status.
- **Incidents:** authenticated create/list/detail/update. Status can only advance `open → acknowledged → resolved`; invalid transitions return 409. Acknowledgement and resolution store actor IDs/timestamps and append history.
- **Costs:** authenticated create/list/update, monthly category/currency aggregation, previous-month anomaly detection, and bounded CSV import. CSV import uses exact ordered headers `serviceId,year,month,amount,currency,category`, a 1 MiB file limit, up to 1,000 data rows and row-specific validation/access errors. Currency totals are not combined.
- **Health:** `GET /healthz` returns 200 with database state `connected` when Mongoose is connected and 503 otherwise.

## DORA metric definitions in this implementation

`GET /api/v1/metrics/dora` requires ISO date-time `from` and `to` values (`from < to`); it optionally accepts `serviceId`. The query is inclusive at both date boundaries.

- **Deployment frequency:** count of successful deployments whose `finishedAt` is in the range, divided by range duration in days. Failed and still-started deployments do not contribute to the numerator.
- **Lead time for changes:** average `finishedAt - startedAt` in completed (`succeeded` or `failed`) deployments in the range. This is explicitly a deployment-duration proxy: the schema has no commit timestamp, so it is not commit-to-production lead time. Records missing valid ordered timestamps are counted as skipped.
- **Change failure rate:** failed completed deployments divided by all completed (`succeeded` plus `failed`) deployments, times 100. Empty denominator returns 0.
- **Mean time to restore:** average `resolvedAt - createdAt` for resolved incidents in the range. Legacy incidents with no `resolvedAt` use `createdAt` for range selection, but missing/invalid duration timestamps are skipped and reported in counts.

The API returns each value with counts and units/limitations. Empty datasets produce zero-valued averages/rates and zero counts; this should not be read as evidence of actual operational performance.

## Configuration and runtime

Environment validation is in `server/src/config/env.js`. The server needs `MONGODB_URI` and a JWT secret of at least 32 characters. `PORT` defaults to 3000, `NODE_ENV` defaults to development, and the anomaly threshold defaults to 30 percent. Compose uses its Mongo service hostname (`mongo`) for the server connection and stores database files in a named volume.

The client Docker image uses Nginx to serve the Vite build, forward `/api/` to the API service and proxy `/healthz`. For local Vite development, `/api` and `/healthz` are proxied to `VITE_BACKEND_URL` (default `http://localhost:3000`).

## Tests

Backend tests use Supertest with MongoMemoryServer, isolated test records and test-only signing/webhook values. Frontend tests use Vitest and Testing Library with mocked endpoint responses. CI installs dependencies from each package lockfile, runs `npm test --prefix server`, `npm test --prefix client`, and `npm run build --prefix client`.
