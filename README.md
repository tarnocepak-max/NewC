# MoraJaws

Aplikasi operasional Work Order (WO) FTTH internal berbasis Supabase dengan dukungan empat peran (`superadmin`, `dispatch`, `leader`, `installer`) dan acuan waktu `Asia/Jakarta` (WIB).

## Stack

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS 4, Leaflet, Lucide React, ZXing (`@zxing/browser`), MediaPipe (`@mediapipe/tasks-vision`), SheetJS (`xlsx`).
- **Backend / API:** Express (`server.ts`) dan handler fungsi serverless Vercel di `api/` (`vercel.json`).
- **Database / Auth / Storage / Realtime:** Supabase (`@supabase/supabase-js`).

## Peran Pengguna

Sesuai `src/config/navigation.ts` dan `design-spec.md`:

- `superadmin` — akses administratif penuh sesuai definisi menu dan kebijakan backend (termasuk Kelola Staff, Kuota, Settings, Database, Audit Log, Login Log, Sync Status).
- `dispatch` — pengelolaan Work Order, penugasan/reassign, verifikasi, Dispatch outcome, laporan, SLA, dan komunikasi WO.
- `leader` — pemantauan operasional dan ruang lingkup kontraktor/area berdasarkan `leader_scopes`.
- `installer` — alur tugas lapangan (Untouch, Progress, Verifikasi, Closed), absensi dengan kamera & GPS, bukti lapangan ber-watermark, scan barcode ONT, tanda tangan, antrean offline, dan LiveChat WO.

Visibilitas menu di UI bukan otorisasi; validasi peran dan ruang lingkup tetap mengacu pada server/API dan RLS Supabase.

## Setup Lokal

1. Pastikan Node.js terpasang dan salin `.env.example` menjadi `.env` lalu isi nilainya.
2. Instal dependensi:
   ```bash
   npm install
   ```
3. Jalankan server pengembangan (Express + middleware Vite di port 3000):
   ```bash
   npm run dev
   ```

## Environment Variables

Daftar variabel sesuai `.env.example` (tanpa nilai rahasia):

| Variabel | Keterangan |
|---|---|
| `APP_URL` | URL dasar aplikasi |
| `GEMINI_API_KEY` | Kunci API Gemini sisi server |
| `NOMINATIM_USER_AGENT` | Header User-Agent untuk reverse geocoding Nominatim |
| `RESEND_API_KEY` | Kunci API Resend untuk notifikasi email |
| `RESEND_FROM_EMAIL` | Alamat pengirim email Resend |
| `SUPABASE_URL` | URL proyek Supabase (server) |
| `SUPABASE_ANON_KEY` | Anon key Supabase (server) |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key Supabase (khusus server, jangan diekspos ke client) |
| `SUPABASE_WO_TABLE` | Nama tabel Work Orders |
| `SUPABASE_PROFILES_TABLE` | Nama tabel profil pengguna |
| `SUPABASE_CONTRACTORS_TABLE` | Nama tabel kontraktor |
| `SUPABASE_LEADER_SCOPES_TABLE` | Nama tabel ruang lingkup leader |
| `SUPABASE_AUDIT_LOGS_TABLE` | Nama tabel audit log |
| `SUPABASE_LOGIN_RATE_LIMITS_TABLE` | Nama tabel rate limit login |
| `SUPABASE_END_SESSIONS_RPC` | Nama RPC penghentian sesi |
| `SUPABASE_ACTIVE_COLUMN` | Nama kolom status aktif |
| `SUPABASE_AREA_COLUMN` | Nama kolom area |
| `SUPABASE_CONTRACTOR_ID_COLUMN` | Nama kolom ID kontraktor |
| `SUPABASE_EMAIL_COLUMN` | Nama kolom email |
| `SUPABASE_NAME_COLUMN` | Nama kolom nama |
| `SUPABASE_PHONE_COLUMN` | Nama kolom nomor telepon |
| `SUPABASE_QUOTA_COLUMN` | Nama kolom kuota |
| `SUPABASE_ROLE_COLUMN` | Nama kolom peran |
| `SUPABASE_USERNAME_COLUMN` | Nama kolom username |
| `VITE_SUPABASE_URL` | URL proyek Supabase (client) |
| `VITE_SUPABASE_ANON_KEY` | Anon key Supabase (client) |
| `VITE_SUPABASE_QUOTA_COLUMN` | Nama kolom kuota (client) |

## Script npm

Sesuai `package.json`:

- `npm run dev` — menjalankan `tsx server.ts` (Express + Vite middleware).
- `npm run build` — membangun bundle produksi dengan `vite build`.
- `npm run preview` — pratinjau hasil build dengan `vite preview`.
- `npm run start` — menjalankan server produksi (`tsx server.ts`).
- `npm run lint` — pengecekan tipe TypeScript (`tsc --noEmit`).
- `npm test` — menjalankan seluruh file test MoraJaws (`tests/*.test.ts`) sampai selesai melalui `tsx`, lalu exit non-zero jika ada yang gagal.

Untuk menjalankan satu file tertentu:

```bash
npx tsx tests/<nama-file>.test.ts
```

## Endpoint API

Didefinisikan di `server.ts` dan `api/`:

- `/api/health`
- `/api/login`
- `/api/me`
- `/api/admin/summary`
- `/api/admin-users`
- `/api/installers`
- `/api/notify`
- `/api/wo-admin`
- `/api/chat-messages`
- `/api/reverse-geocode`

## Struktur Folder Utama

- `src/` — aplikasi React (`components/`, `config/`, `context/`, `data/`, `hooks/`, `lib/`, `pages/`, `types/`, `assets/`).
- `api/` — handler endpoint serverless (`/api/*`) dan utilitas backend di `api/_lib/`.
- `server.ts` — entry point Express yang membungkus handler `api/` dan melayani Vite/static dist.
- `supabase/` — migrasi SQL (`migrations/`) dan query audit read-only (`audit/`).
- `public/` — aset statis (`brand/`, `fonts/`, `mediapipe/`, `assets/`, `manifest.webmanifest`, `favicon.ico`).
- `tests/` — file pengujian MoraJaws (`*.test.ts`) dan helper (`tests/helpers/`).
- `design-spec.md` — spesifikasi desain, tipografi, token warna, motion, dan alur kerja MoraJaws.
- `.agents/skills/morajaws-design/` — panduan desain dan engineering UI MoraJaws.
