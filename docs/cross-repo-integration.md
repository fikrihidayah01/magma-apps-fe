# Find My CUAK: Cross-Repo Integration Guide (Mobile <-> Go BE <-> Web FE)

This document describes the end-to-end runtime configuration, CORS/`Origin`/cookie mechanics, and data contracts across the three Find My CUAK repositories:

- **Web Command Center (Next.js 16 BFF + React 19):** `magma-apps-fe`
- **Backend API (Go Fiber v3 + PostGIS + Redis/Asynq, OpenAPI SSOT):** `magma-apps-be` (`docs/openapi.yaml`)
- **Mobile App (Flutter + Riverpod):** `magma-apps-mobile`

---

## 1. Running Mobile + BE + Web FE Together

All browser calls from the Web FE go through same-origin Next.js BFF Route Handlers (`/api/*`), which forward server-to-server requests to `BACKEND_API_URL` via `lib/api/server.ts`. Never expose `BACKEND_API_URL` or private keys via `NEXT_PUBLIC_*`.

### 1.1 Local Development (`http://localhost:3000` <-> `http://localhost:8080`)

**Go Backend (`magma-apps-be/config/.env`):**
```env
APP_ENV=development
HTTP_ADDR=:8080
DEMO_MODE=true
OPERATOR_WEB_ORIGIN=http://localhost:3000
MOBILE_JWT_SECRET=<at-least-32-character-random-secret>
```
- `APP_ENV=development` disables the `Secure` attribute on the `cuak_operator` cookie (allowing HTTP on `localhost`) and enables `DEMO_MODE=true` (simulated regions/hazards + `demo_token` mobile auth).
- `MOBILE_JWT_SECRET` (>= 32 bytes) is required for mobile JWT signing and HMAC-SHA256 phone hashing in `POST /api/v1/operator/broadcasts/preview`.

**Web FE (`magma-apps-fe/.env.local`):**
```env
BACKEND_API_URL=http://localhost:8080
OPERATOR_WEB_ORIGIN=http://localhost:3000
AI_DATA_MODE=live
AI_PROVIDER=gemini
AI_ENABLED=true
GEMINI_API_KEY=<server-only-key>
```
- Leaving `BACKEND_API_URL` empty keeps the Web FE in local simulation fallback mode.
- Setting `AI_DATA_MODE=live` switches `getDataContextAdapter()` to `BackendDataAdapter` (PII-safe aggregate snapshot from `/api/v1/operator/dashboard` + `/api/v1/operator/hazard-layers`).

**Mobile (`magma-apps-mobile`):**
- Point the mobile API base URL to `http://10.0.2.2:8080` (Android emulator) or `http://localhost:8080` / LAN IP (iOS simulator / physical device).

### 1.2 Staging / Production (`https://dolpin-fourthree.bccdev.id`)

**Go Backend (`magma-apps-be`):**
```env
APP_ENV=production
DEMO_MODE=false
OPERATOR_WEB_ORIGIN=https://your-fe-domain.example
MOBILE_JWT_SECRET=<at-least-32-character-random-secret>
```
- When `APP_ENV != "development"`, BE sets `cuak_operator` with `Secure=true` (HTTPS required) and automatically disables `DEMO_MODE` (`demoMode = cfg.DemoMode && cfg.AppEnv == "development"`).

**Web FE (`magma-apps-fe`):**
```env
NODE_ENV=production
BACKEND_API_URL=https://dolpin-fourthree.bccdev.id
OPERATOR_WEB_ORIGIN=https://your-fe-domain.example
AI_DATA_MODE=live
```
- When `NODE_ENV=production`, `lib/api/server.ts` rejects non-`https://` `BACKEND_API_URL` values, and FE BFF cookies set `Secure=true`.
- `OPERATOR_WEB_ORIGIN` on FE and BE must match **character-for-character** without a trailing `/`.

---

## 2. `Origin`, CORS, `Idempotency-Key`, and `cuak_operator` Cookie Mechanics

| Mechanism | Go BE Behavior | Web FE BFF Behavior |
|---|---|---|
| `Origin` guard | `RequireOperatorOrigin()` checks `Origin == OPERATOR_WEB_ORIGIN` (403 on mismatch) on 4 POST routes: `/operator/auth/login`, `/operator/auth/logout`, `/operator/broadcasts/preview`, `/operator/broadcasts`. | `lib/api/server.ts` (`resolveBackendOrigin`) explicitly sets `Origin` from `process.env.OPERATOR_WEB_ORIGIN` (trimmed of trailing `/`) or the incoming request origin on server-to-server operator POSTs. |
| CORS | Mounted on `/api/v1/operator` only when `OPERATOR_WEB_ORIGIN` is non-empty (`AllowCredentials: true`, `AllowHeaders: Content-Type, Accept, Origin, X-Request-ID, Idempotency-Key`). | Browser calls same-origin `/api/*` Next.js BFF routes; BFF enforces `assertSameOrigin(request)` before forwarding to BE. |
| `cuak_operator` cookie | BE sets `cuak_operator` (`Path=/api/v1/operator`, `HttpOnly`, `SameSite=Lax`, `Secure: APP_ENV != "development"`, 8h TTL). Mobile Bearer JWTs are rejected (`401`) on operator routes. | FE BFF extracts `cuak_operator` from BE `Set-Cookie`, re-sets `cuak_operator` on browser response (`Path=/`, `httpOnly: true`, `sameSite: "lax"`, `secure: NODE_ENV === "production"`), and forwards `Cookie: cuak_operator=<token>` to BE. `Cache-Control: no-store, no-cache, must-revalidate, private` is set on all auth/monitoring/families/broadcast routes. |
| `Idempotency-Key` | Required (`1..128` bytes) on `POST /api/v1/operator/broadcasts` (returns `202` or `409` on key/preview conflict) and on mobile `/checkins`, `/sos`, `/sos/{id}/resolve`. | `POST /api/broadcast` validates/generates `Idempotency-Key` (1..128 chars) and forwards it to BE `POST /api/v1/operator/broadcasts`. |

---

## 3. End-to-End Contract Matrix (`Mobile -> Go BE -> Web FE`)

### 3.1 Mobile Write Flows & BE Side Effects

| Flow | Mobile Endpoint & Payload | Go BE Effect | Web FE Visibility Impact |
|---|---|---|---|
| Create Family | `POST /api/v1/families` (`{ name }`) | Creates `families` + `family_members` (`role='coordinator'`), copying `users.sharing_mode`. | Appears in `/api/operator/families` once at least one member passes visibility gates. |
| Join Family | `POST /api/v1/families/join` (`{ invite_code }`) | Rate-limited (12/min); adds `family_members` (`role='member'`), copying `users.sharing_mode`. | Updates `visible_members` and `coverage_complete` in `/families` and `/families/{id}`. |
| Upload GPS | `POST /api/v1/locations` (`{ client_event_id, lat, lng, accuracy_m, battery_pct?, recorded_at }`) | Monotonically upserts `member_last_location` (`ST_MakePoint(lng, lat)`, SRID 4326) when `(recorded_at, client_event_id)` is newer. | **Prerequisite** for operator visibility in `/dashboard`, `/map`, `/families`, and `/families/{id}`. |
| Safe Check-in | `POST /api/v1/families/{id}/checkins` (`Idempotency-Key`, `{ lat?, lng?, message?, context_id? }`) | Inserts `checkins` row (`201`). **Does not close active `sos_events`.** | Marks member `safe` for 6 hours if no unresolved SOS exists. |
| Trigger SOS | `POST /api/v1/families/{id}/sos` (`Idempotency-Key`, `{ lat?, lng? }`) | Inserts/reuses active `sos_events` (`resolved_at IS NULL`) + enqueues FCM outbox. Mobile runs 1-min SOS GPS tick to `/locations`. | Immediately elevates member and family `safety_status` to `sos` (assuming visibility gates pass). |
| Resolve SOS | `POST /api/v1/sos/{id}/resolve` (`Idempotency-Key`) | Coordinator-only lock; sets `sos_events.resolved_at = clock_timestamp()`. | Clears `sos` status; member reverts to `safe` (if recent checkin < 6h) or `unconfirmed`. |
| Update Sharing | `PATCH /api/v1/me` (`{ display_name?, emergency_contact?, sharing_mode? }`) | Atomically updates `users.sharing_mode` and all `family_members.sharing_mode` rows (`always` \| `emergency_only` \| `paused`). | `always`: always visible; `emergency_only`: visible only during active SOS; `paused`: hidden even during SOS. |

### 3.2 Domain Rules, Coordinates, Freshness & Region Scope

| Domain Concept | Go BE Rule (`magma-apps-be`) | Web FE Mapping & Contract (`magma-apps-fe`) |
|---|---|---|
| `user_consents` prerequisite | Operator monitoring requires `user_consents.allow_monitoring = true` and `ST_Covers(district.boundary, member_last_location.point)`. Broadcast SMS additionally requires `allow_sms = true`, valid E.164 `phone_e164`, and `fresh` GPS (`<= 30m`). Firebase login creates `users` without `user_consents`, so non-seeded mobile users need consent rows provisioned before appearing in operator views. | FE never receives `phone_e164` or `allow_sms` (`json:"-"` in BE). Broadcast preview receives only aggregate exclusion counts (`stale_gps`, `no_sms_consent`, `missing_phone`, `invalid_phone`, `duplicate_phone`) and `masked_numbers`. |
| `safety_status` | Exact enum: `"sos" \| "safe" \| "unconfirmed"`. Priority: unresolved `sos_events` (`sos`) > `checkins` within `6h` (`safe`) > `unconfirmed`. Family rollup is `safe` only when `coverage_complete === true` and all visible members are `safe`. | Validated in `lib/validation/operatorSchemas.ts` and mapped 1:1 in `lib/api/mappers/operatorMappers.ts`. `/families` status filter is applied in FE BFF with cursor pagination because BE `/operator/families` has no `status` query param. |
| GPS & GeoJSON coordinates | `/operator/families/{id}` returns `{ lat, lng }`; `/operator/map` returns GeoJSON `Point` `coordinates: [lng, lat]` (only when `zoom >= 12`) and `regions[].boundary` GeoJSON `MultiPolygon` `[lng, lat]`. `bbox` format is `"west,south,east,north"`. | `operatorMappers.ts` maps `{ lat, lng }` directly and unpacks `[lng, lat]` from GeoJSON `Point` and `Polygon`/`MultiPolygon` boundaries. `HazardMapCanvas.tsx` formats `bbox` as `west,south,east,north` and `useOperatorConsoleData.ts` queries `/operator/map` with `zoom >= 12`. |
| `location_freshness` | BE computes `"fresh"` if `recorded_at >= as_of - 30m`, else `"stale"`. | `mapLocationFreshness` maps `"fresh" -> "current"`, `"stale" -> "stale"`, and unknown/missing -> `"unavailable"`. |
| City vs District scope | `/operator/regions` returns only assigned districts (`s.region_id = r.id OR s.region_id = r.parent_id`), while `ListScopedRegions` on `/dashboard`, `/map`, `/families`, `/families/{id}`, `/broadcasts/preview` accepts the parent `city_id` (`200 OK`) as well as assigned `district_id`. | `operatorMappers.ts` synthesizes parent `KabupatenOption` entries when only child districts are returned. `broadcastBackendUtils.ts` (`buildBackendMonitoringFilter`) and `backendDataMappers.ts` (`buildMonitoringFilterParams`) allow `city_id` for scoped parent regions (with `BackendDataAdapter` `403 -> district_id` retry for parentless district IDs). `regionCenterHelpers.ts` resolves live `allowedRegions` GeoJSON centroids. |
| Hazard feeds & WMS | `/operator/hazard-layers` and `/operator/map` return `volcanoes`, `earthquakes`, and `ground-movements` with nullable `lat`/`lng`/`level`/`magnitude`/`tsunami`/`occurred_at` and `wms: { status: "unavailable" }`. | Null-coordinate items are retained for hazard feed status/AI summaries and skipped for map marker pins (`operatorMappers.ts`). |
