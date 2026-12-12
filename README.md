# Find My CUAK — Web Command Center (`magma-apps-fe`)

Web Command Center operator berbasis **Next.js 16 (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS v4**, **Leaflet**, dan **Zod** untuk pemantauan keselamatan warga, integrasi data bahaya geologi **MAGMA Indonesia / PVMBG / BMKG**, serta koordinasi broadcast peringatan resmi.

## Ringkasan Arsitektur

- **BFF Pattern:** Browser memanggil Next.js Route Handlers (`/api/*`) melalui `lib/api/client.ts`. Next.js server routes meneruskan permintaan ke Go Backend (`BACKEND_API_URL`) lewat server-only client `lib/api/server.ts`.
- **Dual-Mode Operation:**
  - **Live Backend Mode (`BACKEND_API_URL` terisi):** Autentikasi sesi `cuak_operator` (`HttpOnly`, `SameSite=Lax`, `Secure` di production), pemantauan live `/api/v1/operator/*`, broadcast preview/confirm/status, dan AI `BackendDataAdapter` (`AI_DATA_MODE=live`).
  - **Simulation Fallback Mode (`BACKEND_API_URL` kosong):** Menjalankan dataset simulasi lokal agar pengembangan offline dan seluruh regression suite tetap berjalan tanpa backend eksternal.

## Menjalankan Secara Lokal

1. Salin `.env.example` menjadi `.env.local` dan sesuaikan variabel lingkungan server-only (`BACKEND_API_URL`, `OPERATOR_WEB_ORIGIN`, dan `AI_DATA_MODE` sesuai kebutuhan):
   ```bash
   cp .env.example .env.local
   ```
2. Install dependencies dan jalankan dev server:
   ```bash
   npm ci
   npm run dev
   ```
3. Buka [http://localhost:3000](http://localhost:3000).

## Dokumentasi Integrasi Lintas Repo (Mobile <-> Go BE <-> Web FE)

Untuk panduan lengkap menjalankan **Mobile + Go BE + Web FE** bersama (lokal maupun ke `https://dolpin-fourthree.bccdev.id`), konfigurasi CORS/`OPERATOR_WEB_ORIGIN`/cookie `cuak_operator`, serta matriks kontrak endpoint dan domain (`safety_status`, `sharing_mode`, `user_consents`, GeoJSON `[lng,lat]` vs `{lat,lng}`, `location_freshness`, dan wilayah city/district-scoped), baca:

- [docs/cross-repo-integration.md](./docs/cross-repo-integration.md)

## Verifikasi & CI Checks

```bash
npm run test:all
npm run lint
npx next typegen && npx tsc --noEmit
npm run build
```
