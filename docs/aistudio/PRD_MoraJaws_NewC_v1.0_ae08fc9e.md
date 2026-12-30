# PRODUCT REQUIREMENTS DOCUMENT

# MoraJaws
## Platform Operasional Work Order FTTH

**Dokumen:** PRD-MJ-001  
**Versi:** 1.0 — Baseline Draft  
**Tanggal:** 30 Desember 2026 (WIB)  
**Repository:** `tarnocepak-max/NewC`  
**Branch yang dipindai:** `main`  
**Baseline commit:** `f240afce042288e603daba7e957b35053ea1f10b`  
**Tree SHA:** `de2c2d1692d90ed33987ef7a47c793a670e3edbe`  
**Status:** Draft konsolidasi; keputusan operasional dan verifikasi produksi yang ditandai TBD belum dianggap final.

---

## 0. Cara membaca dokumen

PRD ini menggabungkan hasil brainstorming produk dan desain dengan pembacaan source code pada branch `main` NewC. Dokumen membedakan tiga jenis pernyataan agar tidak mencampur target produk dengan apa yang sudah terbukti tersedia:

| Penanda | Arti |
|---|---|
| **CURRENT** | Terlihat pada source code atau dokumentasi repository `main` yang dipindai. Ini bukan bukti bahwa fitur sudah aktif di production. |
| **TARGET** | Kebutuhan/keputusan produk yang menjadi arah MoraJaws berdasarkan pembicaraan dan prinsip produk. |
| **VERIFY** | Perlu dibuktikan melalui live Supabase, uji browser/perangkat, data operasional, atau konfirmasi keputusan sebelum implementasi/rilis. |

**Batas audit:** pemindaian dilakukan secara read-only terhadap GitHub repository `tarnocepak-max/NewC`, branch `main`, pada commit di atas. Tidak ada file repository yang diubah, tidak ada test/build yang dijalankan, tidak ada checkout workspace lokal, dan tidak ada query ke database production. Karena itu, dokumen ini tidak mengklaim working tree lokal bersih, migrasi telah diterapkan, RLS production aktif sesuai file, atau hasil UI sudah lolos uji perangkat.

Ponytail digunakan sebagai disiplin scope dan engineering: solusi paling kecil yang lengkap, reuse pola yang ada, tanpa abstraksi/dependency spekulatif, serta tidak mengorbankan keamanan, validasi, aksesibilitas, dan integritas data. Unslop digunakan sebagai metode audit kualitas visual dan interaksi. Jika aturan generik Unslop bertentangan dengan identitas/keputusan produk MoraJaws, `AGENTS.md`, `design-spec.md`, dan `.agents/skills/morajaws-design/SKILL.md` menjadi sumber kebenaran produk.

## 1. Ringkasan eksekutif

MoraJaws adalah sistem operasional Work Order (WO) FTTH untuk mengelola siklus pekerjaan dari data WO masuk, assignment, pelaksanaan teknisi, absensi, bukti lapangan, pelaporan, verifikasi, keputusan akhir Dispatch, monitoring, sampai komunikasi dan pelaporan kinerja.

Produk digunakan oleh empat role: **superadmin, dispatch, leader, dan installer**. Perbedaan role bukan sekadar menu yang terlihat; role menentukan data yang boleh dibaca dan tindakan yang dapat dilakukan. Leader dibatasi oleh kontraktor/area yang diberikan melalui `leader_scopes`. Installer dibatasi pada WO yang ditugaskan kepadanya. Pengamanan harus ditegakkan pada API dan Supabase RLS, bukan hanya pada UI.

Sumber data operasional online adalah Supabase. Browser dapat menyimpan draft dan antrean offline untuk menjaga pekerjaan lapangan ketika jaringan terputus, tetapi data lokal tidak boleh ditampilkan seolah-olah sudah tersimpan/terkonfirmasi di server. Supabase Realtime membantu menyegarkan tampilan; query otoritatif tetap menjadi dasar pemulihan setelah event hilang atau koneksi tersambung kembali.

Arah pengalaman MoraJaws adalah **operational clarity dengan karakter tactile**: data teknis terbaca cepat, permukaan punya kedalaman yang terkontrol, interaksi punya respons fisik yang bermakna, dan transisi mempertahankan konteks. **Midnight** adalah identitas brand aktif (menggantikan palet purple/lilac historis). Neumorphism, layered surface, push-layer transition, morph search, dan Liquid Glass dipakai secara selektif sesuai fungsi—bukan diratakan menjadi admin UI generik dan bukan pula disebarkan sebagai dekorasi di setiap elemen.

### 1.1 Tujuan produk

1. Menjaga satu alur operasional WO yang dapat ditelusuri dari penugasan hingga keputusan akhir.
2. Mengurangi salah assignment, salah scope, salah status, dan kehilangan bukti/data saat kondisi jaringan buruk.
3. Memberi tiap role informasi dan tindakan yang tepat tanpa membuka data di luar otorisasinya.
4. Mempercepat pemahaman kondisi operasional melalui dashboard, pencarian, peta, laporan, dan status yang konsisten.
5. Menyediakan UI desktop dan mobile yang dapat digunakan dalam kondisi kerja nyata, termasuk perangkat Android dengan kemampuan terbatas.

### 1.2 Prinsip keputusan

- Kebenaran data dan otorisasi lebih penting daripada kemudahan visual.
- Status yang berbeda secara operasional harus tetap berbeda secara data.
- Data yang menunggu sinkronisasi bukan data server-confirmed.
- Perubahan harus additive dan backward-compatible kecuali ada persetujuan migrasi eksplisit.
- Reuse komponen, helper, token, dan pola repository sebelum menambah implementasi baru.
- Tidak ada angka KPI, statistik, test result, performa, atau klaim keamanan yang dibuat-buat.

## 2. Konteks produk dan masalah yang diselesaikan

Operasi FTTH melibatkan banyak aktor dan bukti yang saling berkaitan: WO pelanggan, kontraktor, installer, jadwal, koordinat, foto, laporan teknis, hasil QC, dan outcome Dispatch. Jika setiap modul membuat aturan status, pencarian, atau scope sendiri, operator akan melihat data yang berbeda-beda untuk WO yang sama. Jika jaringan terputus ketika foto atau laporan dikirim, data dapat tertinggal di perangkat atau berisiko terkirim dua kali. Jika batas role hanya diterapkan di frontend, filter URL atau request langsung dapat membuka data yang seharusnya tidak terlihat.

MoraJaws menyatukan proses-proses tersebut dengan kontrak status, hak akses, dan penyimpanan yang jelas. Fokusnya bukan menambah jumlah menu, melainkan memastikan setiap WO memiliki identitas, owner, jadwal, status, bukti, keputusan, dan riwayat yang dapat dipertanggungjawabkan.

## 3. Pengguna, role, dan otorisasi

| Role | Kebutuhan utama | Hak operasional target | Batas wajib |
|---|---|---|---|
| **Superadmin** | Mengawasi keseluruhan operasi dan konfigurasi | Akses administratif penuh sesuai kebijakan backend; kelola user, role, kuota, pengaturan, data, audit, monitoring dan keputusan yang diizinkan | Aksi sensitif harus divalidasi server, dikonfirmasi, dan tercatat pada audit log. |
| **Dispatch** | Mengelola WO dan menyelesaikan pemeriksaan operasional | Tiket WO, assignment/reassignment sesuai aturan, verifikasi laporan, Dispatch outcome, laporan, SLA, LiveChat dan WhatsApp | Tidak boleh mengubah data/riwayat di luar hak yang diberikan; keputusan harus menyimpan actor, waktu dan remarks. |
| **Leader** | Mengelola dan memantau tim kontraktor/area | Monitoring, assignment/reassignment dan staf dalam cakupan yang diberikan, laporan, peta, jadwal dan komunikasi baca | Scope berasal dari data otoritatif `leader_scopes`; filter/query client hanya boleh mempersempit, tidak memperluas scope. LiveChat read-only. |
| **Installer** | Menyelesaikan pekerjaan lapangan | Melihat WO yang ditugaskan, absensi, navigasi tugas, bukti, report, jadwal, dan LiveChat pada WO yang menjadi miliknya | Tidak boleh membaca atau mengirim pada WO milik installer lain. Report baru harus melewati attendance/check-in dan validasi bukti. |

**CURRENT:** `src/config/navigation.ts`, `src/context/AuthContext.tsx`, `api/_lib/authGuard.ts`, `api/chat-messages.ts`, dan dokumentasi repository mengenali empat role tersebut. `api/chat-messages.ts` secara eksplisit menolak pengiriman pesan oleh Leader dengan HTTP 403; pengiriman oleh Installer diperiksa terhadap `installer_id` WO. Ini adalah temuan statis dari source, bukan pengujian semua endpoint atau seluruh policy RLS.

**Aturan otorisasi:**
- Menu tersembunyi bukan bukti izin dan menu terlihat bukan pemberian izin.
- Server/API dan RLS harus memeriksa identitas, role aktif, scope, ownership WO, dan status soft-delete.
- Role/actor tidak boleh dipercaya dari payload client.
- Bila data scope tidak tersedia atau gagal dibaca, akses harus fail-closed untuk operasi sensitif.
- Preview mode tidak boleh dianggap sebagai sesi operasional dan tidak boleh menghasilkan write produksi.

## 4. Sasaran, non-sasaran, dan batas scope

### 4.1 In scope

1. Login, sesi, verifikasi profil, role dan scope.
2. Navigasi role-aware dan pencarian global WO.
3. Dashboard dan KPI operasional.
4. Master/daftar WO, filter, sort, pagination, detail dan export.
5. Import WO dan validasi kualitas data.
6. Assignment, reassign, kapasitas dan kuota.
7. Portal Installer mobile: attendance gate, task queue, check-in, evidence, report, draft/offline queue dan sinkronisasi.
8. Verifikasi QC, keputusan approve/revision, Dispatch outcome, status WO dan audit trail.
9. Peta teknisi, evidence, basecamp dan freshness GPS.
10. LiveChat per-WO, read state, realtime, kategori/lampiran dan hak kirim tiap role.
11. Laporan, SLA, jadwal/cuti dan modul administrasi yang sudah tercantum pada navigasi.
12. Design system dan motion untuk menjaga identitas MoraJaws serta keterbacaan UI.

### 4.2 Out of scope untuk PRD baseline ini

- Mengganti React, Vite, Express, Supabase, atau hosting tanpa kebutuhan terukur.
- Mengganti sistem autentikasi atau membuat provider login baru.
- Membuat role operasional kelima (misalnya Management Data atau IT Support sebagai role tersendiri).
- Menulis ulang seluruh aplikasi, memindahkan semua state ke framework baru, atau membuat service layer generik tanpa alasan.
- Menambah fitur AI/otomasi prediktif, chat lintas kanal baru, atau integrasi baru yang belum diminta dan belum memiliki pemilik operasional.
- Mengubah schema/RLS/RPC/Storage atau menghapus data produksi hanya untuk menyempurnakan tampilan.
- Mengubah identitas merek, logo MoraJaws, atau menghapus interaksi layered yang memang disetujui tanpa audit dan keputusan produk.

## 5. Prinsip pengalaman dan arah visual

### 5.1 Lima baris arah Unslop untuk MoraJaws

- **Product:** platform kerja internal untuk mengatur WO FTTH, teknisi, bukti lapangan, QC dan hasil Dispatch.
- **Character:** presisi, tactile, tenang saat padat, tegas saat status memerlukan tindakan.
- **World:** ruang kendali jaringan dan perangkat lapangan—peta, identitas WO, sinyal, bukti, jadwal, dan instrumen teknis.
- **Moments:** ringkasan KPI yang benar-benar berguna; detail WO/evidence; peta dengan freshness lokasi yang jujur; kontrol floating yang memperlihatkan layer aktif.
- **Signature:** identitas WO dan konteks status tetap terasa tersambung ketika operator berpindah dari daftar ke detail melalui transisi layer yang terarah.

### 5.2 Identitas visual

**Midnight** adalah identitas visual yang berlaku (menggantikan palet historis purple/lilac: `#160D29`, `#7135B5`, `#5E2A99`, `#A380FE`, `#DAB9FF`, `#F5EEFF`, `#F8F6FC`).

| Elemen | Terang (Light) | Gelap (Dark) |
|---|---|---|
| Deep / Grad start | `#0B1446` | `#1B2A6B` |
| Primary / Grad end | `#2747B8` | `#2F56D0` |
| Primary hover | `#0B1446` | `#1B2A6B` |
| Accent text | `#0F52BA` | `#8FA8FF` |
| Lilac alias / Soft lilac alias | `#506BC7` / `#C7D4FF` | `#8FA8FF` / `#3A4E82` |
| Primary soft | `#E8EEF9` | `#1B2A6B` |
| Canvas | `#F3F5F8` | `#090C15` |
| Card / Surface | `#FFFFFF` / `#FFFFFF` | `#0E1320` / `#182033` |
| Focus outline (`--color-focus-outline`) | `#2747B8` | `#8FA8FF` |
| Input border (`--color-input-border`) | `#6F7B91` | `#6E82AB` |
| Main text | `#111A33` | `#EEF2FA` |
| Supporting / Muted text | `#4B566B` | `#AEB8CC` (teks disabled primary gelap: `#111A33`) |
| Tab underline indicator | `#0891B2` | `#0891B2` |
| Typography UI | Plus Jakarta Sans | Plus Jakarta Sans |
| Technical values | JetBrains Mono + tabular numerals | JetBrains Mono + tabular numerals |
| Brand wordmark | Pertahankan SVG/wordmark Montserrat dan fallback lokal sebagaimana repo saat ini | Pertahankan SVG/wordmark Montserrat dan fallback lokal sebagaimana repo saat ini |

**CURRENT:** token ini didefinisikan pada `src/index.css` dan dijelaskan pada `design-spec.md`. Logo, badge menu (`.menu-neon-badge`/`.menu-neon-dot`), dan warna status (`--neon-*`) dipertahankan.

### 5.3 Neumorphism, tactile surface, dan Liquid Glass

**TARGET:** pertahankan karakter tactile yang disukai: raised cards, inset controls, highlight lembut, layered shadow yang terukur, dan feedback tekan yang terasa. Jangan mengganti semua permukaan menjadi flat. Jangan menambahkan bevel, outline, glow atau shadow pada semua elemen hanya demi efek 3D.

- Pakai kelas/primitive yang sudah ada (`tactile-card`, `tactile-card-interactive`, `tactile-card-selected`, `tactile-control`, `tactile-menu`) sebelum membuat versi khusus.
- Kartu Summary dan Customer & Location pada detail WO harus terasa satu keluarga dengan kartu WO, tetapi outline/border tidak boleh terlalu tegas. Kedalaman dibangun lewat highlight, inset, dan shadow halus—bukan garis keras yang mendominasi.
- Liquid Glass digunakan pada elemen floating/layered yang punya alasan interaksi, misalnya Installer floating navigation. Fallback harus tetap terbaca saat `backdrop-filter` atau efek refraction tidak didukung.
- Jangan menerapkan Liquid Glass ke semua panel tabel, kartu konten atau form.
- Warna **Midnight** adalah aksen utama (menggantikan purple/lilac historis). Cyan `#0891B2` hanya dipakai untuk garis indikator tab underline; teal/pink bukan aksen umum UI; pengecualian warna pada loading screen yang sudah ada tidak menjadi izin untuk menyebarkannya.
- Status operasional menggunakan warna semantik dan label teks; warna tidak menjadi satu-satunya pembeda.

### 5.4 Motion dan transisi layer

**TARGET:** push-layer dan morph dipertahankan jika membantu orientasi spasial dan hubungan daftar/detail. Animasi tidak boleh menutupi loading, menunda aksi, atau menyebabkan kehilangan state.

**CURRENT:** `design-spec.md` mencatat motion tokens bersama: press 120 ms, fast 150 ms, base 180 ms, toast 220 ms, overlay 240 ms, expand 220 ms/collapse 170 ms, nested expand 190 ms/collapse 160 ms, KPI count 700 ms, shimmer 1600 ms dan morph 260 ms. Shared component `CollapsiblePanel`, `SlidingTabs`, `AnimatedCount`, serta `viewTransitionMorph.ts`/`ArchitectureMorph.tsx` sudah ada.

Aturan:
- Gunakan token dan easing bersama, jangan membuat durasi per halaman tanpa alasan.
- Prioritaskan `transform` dan `opacity`; hindari animasi layout yang membuat perangkat lemah tersendat.
- Animasi per-frame memakai RAF + refs, bukan React state pada setiap frame.
- Batalkan RAF, timer, listener dan observer saat komponen unmount.
- Hormati `prefers-reduced-motion`, dengan state feedback tetap terlihat.
- Jangan klaim 60 FPS tanpa pengujian pada perangkat Android representatif.
- Rapid toggle, interrupted transition, browser tanpa View Transition API dan orientasi layar harus tetap menghasilkan state akhir yang benar.

### 5.5 Search morph pada top bar

**CURRENT:** `TopBarGlobalSearch.tsx` dan `AppShell.tsx` telah menyediakan icon trigger, inline search morph, debounce 260 ms, collapse 250 ms, AbortController, keyboard navigation hasil, dan satu tombol close. `globalWoSearch.ts` membatasi query hanya ke WO Number (`wo_number`) dan Customer ID (`customer_id`), dengan default 8 hasil dan batas maksimal 20.

**TARGET — acceptance:**
1. Kondisi awal berupa icon search tunggal pada top bar.
2. Saat diketuk, icon berubah menjadi input melalui morph horizontal, bukan membuka form layar penuh.
3. Lebar ekspansi dibatasi ruang top bar yang tersedia; tidak menutupi atau menggeser elemen navigasi/notifikasi/profil secara tidak terkontrol.
4. Hanya satu tombol `X` yang terlihat. Menekan `X`, Escape, atau klik luar mengembalikan komponen ke icon search dengan transisi kebalikan.
5. Query hanya mencari WO Number dan Customer ID; tidak mencari nama, nomor telepon, alamat, kontraktor atau relasi.
6. Hasil tetap tunduk pada RLS pengguna; membuka detail melakukan fetch terotorisasi lagi.
7. Request lama dibatalkan atau diabaikan ketika query berubah/ditutup; hasil lama tidak boleh menimpa query terbaru.
8. Keyboard Android tidak menutupi dropdown hasil; loading, empty, error, dan selecting memiliki state yang jelas.

### 5.6 Tata letak, tipografi, dan copy

- Gunakan grid 4 px untuk spacing; pengecualian hanya untuk optical nudge kecil.
- Samakan tinggi row, ukuran icon, padding kartu dan jarak kontrol yang setara.
- Pertahankan rasio aplikasi nyata: sidebar desktop, content fluid, tabel yang berubah menjadi card pada layar sempit.
- Gunakan sentence case, label ringkas, dan nama status yang konsisten.
- Hindari emoji sebagai icon UI, gradient text, glow tanpa fungsi, dekorasi blob, badge “New/PRO” yang tidak memiliki arti, dan headline generik.
- Jangan menambah kolom, kartu, badge, checkbox atau tombol duplikat jika tidak ada keputusan/aksi nyata di baliknya.
- Jangan menaruh informasi penting di tooltip saja.
- Angka KPI/tabel, WO Number, Customer ID, koordinat dan timestamp menggunakan format konsisten serta tabular numerals.

### 5.7 Responsive dan aksesibilitas

- Wajib dievaluasi pada desktop, tablet, dan mobile Android sempit; breakpoint tablet tidak boleh diasumsikan sama dengan desktop atau mobile.
- Perhatikan safe area, virtual keyboard, scroll container, sticky/fixed bars, bottom nav, modal stack, dan orientasi portrait/landscape.
- Target sentuh minimum 44 px; aksi kamera/navigasi utama 48 px atau lebih bila diperlukan.
- Sediakan label aksesibel, fokus keyboard yang jelas, state disabled/busy, navigasi tabs via keyboard, dan konten collapse yang tidak tetap focusable.
- Kontras teks harus memenuhi WCAG 2.2 AA untuk penggunaan normal; status disampaikan lewat teks/ikon dan bukan warna saja.
- Pastikan `prefers-reduced-motion` mengurangi animasi non-esensial.

## 6. Model status dan aturan bisnis kanonik

Status tidak boleh disatukan hanya supaya label UI terlihat sederhana. Empat konsep ini memiliki makna dan sumber data berbeda:

| Konsep | Nilai/arti | Sumber tanggung jawab |
|---|---|---|
| **Report result** | Hasil yang dikirim teknisi, misalnya done, pending, reschedule, cancel | Laporan teknisi (`reports.result`) |
| **Verification decision** | Keputusan QC: approve atau revision | Riwayat verifikasi (`verifications.decision`) |
| **Dispatch outcome** | Keputusan operasional akhir: done, pending, cancelled, reschedule | `wo_dispatch_outcomes` (append-only) |
| **WO status** | Status terkini WO sepanjang siklus, termasuk unassigned, assigned, on_progress, waiting_verification, revision, done, pending, cancelled, reschedule | `work_orders.status` + normalisasi bersama |

**CURRENT:** `src/lib/woStatus.ts` mendefinisikan sembilan status WO kanonik dan empat outcome Dispatch. Legacy `approved` dinormalisasi menjadi `done`. File migrasi `20261229_02_dispatch_outcomes_and_kpi_rpcs.sql` memperkenalkan histori outcome append-only, RPC `verify_report` yang memvalidasi role aktif, remarks, checklist QC dan outcome, mengunci WO (`FOR UPDATE`), lalu menulis histori verifikasi/outcome dan status WO secara atomik. File SQL tersebut ada di repository; status applied di production **belum diverifikasi**.

Aturan target:
- `approve` dan `revision` adalah keputusan QC; tidak boleh menjadi nama outcome final.
- Pada approve, Dispatch harus memilih salah satu dari empat outcome yang valid.
- Remarks wajib dan harus tersimpan bersama actor/waktu untuk keputusan yang diwajibkan oleh alur.
- Checklist QC wajib lengkap sebelum approve.
- Revision mengembalikan WO ke status revisi tanpa mencatat Dispatch outcome final baru.
- `reschedule` adalah outcome/status tersendiri; evaluasi overdue harus berdasarkan appointment date baru, bukan menganggap reschedule selalu bebas overdue.
- KPI outcome memakai sumber kanonik yang sama dengan daftar WO drill-down, periode WIB dan latest outcome per WO sesuai aturan RPC.
- Reopen hanya boleh dilakukan oleh role yang diizinkan, dengan alasan, actor, timestamp dan audit history; detail transisi/reopen perlu diselaraskan dengan endpoint dan UI yang aktif.

## 7. Kebutuhan fungsional

Prioritas: **P0** = wajib untuk operasi dan integritas data; **P1** = penting untuk konsistensi/efisiensi; **P2** = peningkatan setelah baseline. Status CURRENT/TARGET/VERIFY mengikuti definisi pada bagian 0.

### 7.1 Auth, sesi, dan role

| ID | Prioritas | Kebutuhan | Kriteria penerimaan |
|---|---|---|---|
| FR-AUTH-01 | P0 | Pengguna masuk dengan username/password melalui alur autentikasi yang terhubung ke Supabase. | Kredensial salah, username ambigu/tidak valid, akun tidak aktif, atau Supabase unavailable tidak menghasilkan sesi operasional. |
| FR-AUTH-02 | P0 | Profil role, status aktif, kontraktor, area dan `leader_scopes` diverifikasi setelah sesi dibuat. | Data role/scope tidak dipercaya dari client; kegagalan verifikasi menolak akses operasional. |
| FR-AUTH-03 | P0 | Sesi lokal dapat diakhiri, termasuk force logout sesuai kebijakan. | Token invalid/expired dan force logout mengembalikan UI ke status login yang konsisten; tidak meninggalkan state user lama. |
| FR-AUTH-04 | P0 | Login memiliki rate limit persisten dan respons error yang tidak membocorkan apakah username tertentu terdaftar. | Rate limit DB unavailable ditangani fail-closed sesuai kontrak; retry window diinformasikan tanpa membocorkan data akun. |
| FR-AUTH-05 | P0 | Preview mode dipisahkan dari sesi produksi. | Preview tidak dapat mengirim mutation ke data produksi. |

**CURRENT:** `api/login.ts` menggunakan username lookup, Supabase Admin untuk resolusi email akun, Supabase anon client untuk autentikasi, dan rate limit berbasis database; `AuthContext.tsx` memverifikasi profil lewat `/api/me` dan fallback query profil tunduk RLS. Detail live policy dan jalur gagal harus diuji pada environment target.

### 7.2 Navigasi dan pencarian WO global

| ID | Prioritas | Kebutuhan | Kriteria penerimaan |
|---|---|---|---|
| FR-NAV-01 | P0 | Navigasi menampilkan menu sesuai empat role. | Preferensi urutan/visibilitas menu tidak dapat menambah permission atau menu terlarang. |
| FR-SEARCH-01 | P0 | Search top bar hanya mencari WO Number dan Customer ID. | Query SQL/PostgREST dibatasi dua kolom tersebut; karakter `%`, `_`, koma, kurung, backslash dan delimiter tidak memperluas filter. |
| FR-SEARCH-02 | P1 | Search menggunakan morph icon-to-input dan satu close control. | Expand/collapse reversible, batas geometri konsisten, tidak terjadi overlap, fokus dipulihkan dan Escape berfungsi. |
| FR-SEARCH-03 | P0 | Hasil pencarian mengikuti scope pengguna dan detail WO diverifikasi ulang saat dipilih. | Installer tidak melihat WO lain; Leader tidak bisa memperluas scope lewat query; hasil basi/aborted tidak tampil sebagai hasil terbaru. |

**CURRENT:** strict search dan morph interaction sudah ada pada source. Pekerjaan berikutnya adalah validasi visual/perangkat dan regression, bukan membuat fitur pencarian baru.

### 7.3 Dashboard dan KPI

| ID | Prioritas | Kebutuhan | Kriteria penerimaan |
|---|---|---|---|
| FR-DASH-01 | P0 | KPI mencerminkan data Supabase yang otoritatif dan scope role. | Tidak ada angka produksi hardcoded; null/loading/error/stale ditampilkan berbeda. |
| FR-DASH-02 | P0 | Progress harian mengikuti appointment date dalam zona Asia/Jakarta. | Rentang 00:00–23:59 WIB konsisten antara kartu, drill-down, tabel, dan export. |
| FR-DASH-03 | P1 | Report Complete dibedakan dari WO Selesai. | Completion laporan tidak otomatis dihitung sebagai outcome final WO. |
| FR-DASH-04 | P1 | Bucket KPI eksklusif dan total/percentage dapat direkonsiliasi. | Definisi pembilang/penyebut jelas; kategori tidak double-count; jumlah kategori yang eksklusif = 100% bila metrik memang partition. |
| FR-DASH-05 | P1 | KPI dapat dibuka ke daftar sumber yang menjelaskan angka. | Drill-down memakai sumber data, tanggal, role scope dan filter yang sama dengan KPI. |

### 7.4 Master Work Order dan import

| ID | Prioritas | Kebutuhan | Kriteria penerimaan |
|---|---|---|---|
| FR-WO-01 | P0 | Daftar WO menyediakan search, filter, sort, pagination, pilih kolom dan detail. | Filter tidak mengubah authorization; pagination stabil pada batas halaman; null/legacy values tidak merusak tampilan. |
| FR-WO-02 | P0 | Soft-delete dan restore WO terkontrol. | Riwayat tidak hilang; operasi sensitif dikonfirmasi, diotorisasi dan diaudit. |
| FR-IMP-01 | P0 | Import mendukung Excel dan paste text-table dengan preview dan validasi. | File rusak, header duplikat, kolom wajib kosong, nomor WO ambigu, row invalid dan duplikat menghasilkan error per baris yang dapat ditindaklanjuti. |
| FR-IMP-02 | P0 | Konflik identitas WO diblokir, bukan ditebak. | Jika kolom `WO NO` dan `WO ID` sama-sama tersedia tetapi berbeda, import dihentikan untuk konflik tersebut. |
| FR-IMP-03 | P0 | Mapping bisnis disepakati dan konsisten. | Mapping yang direkam dalam brainstorming: `WO NO → WO Number`, `IKR Date → Appointment Date`, `Customer No → Customer ID`, `Customer Address → Street Name`, `Cluster ID → FDT`. |
| FR-IMP-04 | P0 | Mode import baru dan update memiliki aturan berbeda untuk installer. | Import WO baru tidak mengubah installer hanya karena kolom nama installer tersedia; mode update boleh mengubah installer setelah validasi assignment/otorisasi. |
| FR-IMP-05 | P0 | Import berskala besar tidak menggantung UI atau meninggalkan hasil setengah jadi yang tak terlacak. | Gunakan pola batch/job yang memang ada bila sesuai; job memiliki progress, row errors, retry aman dan rekonsiliasi jumlah sebelum final commit. Jangan menambah framework jika transaksi/batch existing cukup. |

**VERIFY:** mapping dan perilaku import di atas adalah aturan bisnis hasil brainstorming; lakukan cek terhadap `src/lib/importWo.ts`, `src/pages/ImportWoPage.tsx`, schema aktual dan migration production sebelum mengubahnya. Detail kapasitas batch/ukuran file perlu ditetapkan dari ukuran file operasional nyata.

### 7.5 Assignment, reassign, kapasitas

| ID | Prioritas | Kebutuhan | Kriteria penerimaan |
|---|---|---|---|
| FR-ASG-01 | P0 | WO dapat di-assign kepada kontraktor/installer yang eligible. | WO tidak boleh diberikan ke installer nonaktif atau di luar scope Leader; status yang terkunci tidak dapat di-assign. |
| FR-ASG-02 | P0 | Reassign mencatat perubahan owner dan mempertahankan histori. | Race condition dua dispatcher tidak menyebabkan double ownership; perubahan harus tervalidasi server/database. |
| FR-ASG-03 | P0 | Kuota menghitung beban installer berdasarkan tanggal jadwal WIB. | Hari dan kapasitas dihitung dari sumber server/database yang konsisten; data legacy identifier diselesaikan secara deterministik. |
| FR-ASG-04 | P1 | Preview assignment menampilkan dampak terhadap kapasitas sebelum commit. | Preview bukan lock; server melakukan validasi ulang saat penyimpanan. |

### 7.6 Installer mobile, attendance, task flow

| ID | Prioritas | Kebutuhan | Kriteria penerimaan |
|---|---|---|---|
| FR-INST-01 | P0 | Installer melihat hanya WO yang ditugaskan kepadanya. | Query server/RLS dan API menegakkan owner; ID diubah lewat URL tidak membuka WO lain. |
| FR-INST-02 | P0 | Task list mengelompokkan WO dalam Untouch, Progress, Verifikasi dan Closed. | Status bucket berasal dari resolver bersama; status edge case tidak hilang atau muncul ganda. |
| FR-INST-03 | P0 | Attendance gate menggunakan kamera, GPS dan waktu server sesuai kebijakan. | Report submit tidak dapat melewati attendance yang belum server-confirmed; denial, timeout, inaccurate GPS, offline, upload failure dan save-in-progress dibedakan. |
| FR-INST-04 | P0 | Check-in dan check-out memiliki bukti dan actor/waktu yang dapat ditelusuri. | Foto dan lokasi disimpan dengan konteks dan metadata; timestamp server authoritative untuk attendance. |
| FR-INST-05 | P0 | Installer mengirim laporan WO dengan mandatory evidence. | Set minimum bukti report baru: check-in, foto FAT/pole dan bukti attenuation FAT sesuai slot/kontrak aktif. |
| FR-INST-06 | P0 | Detail WO menyediakan data pelanggan, lokasi, teknis, bukti, check-in, report dan chat. | Mobile full-view menjaga header/action utama; konten scroll tidak tertutup bottom nav atau virtual keyboard. |
| FR-INST-07 | P1 | ONT serial dapat dipindai barcode dan report mendukung signature capture. | Permission, format tidak valid, kamera unavailable dan hasil scan gagal memberikan recovery jelas. |
| FR-INST-08 | P0 | Installer dapat menyimpan draft saat offline dan melanjutkan setelah online. | Draft, queued upload, queued report, uploaded dan server-confirmed memiliki state berbeda. |
| FR-INST-09 | P0 | Retry tidak menghapus data sebelum server mengonfirmasi keberhasilan. | Retry idempotent; partial upload tidak menghasilkan report ganda atau kehilangan Blob. |
| FR-INST-10 | P0 | Data offline legacy dapat dimigrasi/diklaim oleh akun yang benar. | Klaim hanya setelah server memverifikasi WO assigned ke user; konflik draft memerlukan resolusi eksplisit; rollback menjaga data lama utuh. |
| FR-INST-11 | P1 | Lokasi Installer diperbarui otomatis saat perangkat memberi izin dan kondisi memungkinkan. | Target diskusi sekitar 60 detik perlu diuji terhadap battery, browser throttling, permission dan network; freshness timestamp selalu terlihat. Tidak ada tombol manual “Sync Location” sebagai pengganti sinkronisasi otomatis. |

**CURRENT:** `installerDb.ts` menggunakan IndexedDB versi 2, composite key `[userId, woId]` untuk draft, serta jalur migrasi dan klaim legacy. `tests/installer-queue-user-scope.test.ts` memuat kasus rollback, blocked upgrade, Blob preservation, ownership check dan konflik. Keberadaan test file bukan bukti test dijalankan pada audit ini.

**VERIFY:** brainstorming mencatat bahwa report `Unsuccess` memerlukan sedikitnya empat foto. Sebelum menjadi acceptance criterion final, tetapkan apakah ini berlaku untuk setiap jenis kegagalan, daftar slot yang wajib, dan bagaimana aturan itu diekspresikan konsisten pada UI, API dan database. Jangan menerapkannya hanya sebagai validasi frontend.

### 7.7 Verifikasi QC dan Dispatch outcome

| ID | Prioritas | Kebutuhan | Kriteria penerimaan |
|---|---|---|---|
| FR-VER-01 | P0 | Dispatch memeriksa laporan, foto evidence, lokasi, dan technical data. | Checklist QC dapat ditelusuri; semua item wajib lengkap sebelum approve. |
| FR-VER-02 | P0 | Keputusan QC adalah approve atau revision. | Decision dicatat pada verifications; revision tidak salah dibaca sebagai Dispatch outcome. |
| FR-VER-03 | P0 | Approve mewajibkan Dispatch outcome Done/Pending/Cancelled/Reschedule dan remarks. | Satu transaksi menyimpan verification + outcome + status WO; actor berasal dari auth context, waktu dari database. |
| FR-VER-04 | P0 | Riwayat outcome bersifat append-only. | Client tidak dapat mengubah/menghapus outcome; perubahan baru merekam previous outcome. |
| FR-VER-05 | P0 | Dua aksi bersamaan terhadap WO yang sama tidak saling overwrite. | Lock/transaction atau mekanisme concurrency equivalent menolak/mengurutkan perubahan secara deterministik. |
| FR-VER-06 | P1 | Tampilan Review/Approval konsisten secara istilah tanpa menggabungkan makna data. | Badge, label, warna, filter dan reason membedakan report result, decision QC, outcome Dispatch dan status WO. |
| FR-VER-07 | P1 | Tampilan monitoring harian memakai tanggal WIB dan scope actor yang tepat. | Dispatch melihat keputusan sesuai identitasnya; Superadmin melihat cakupan yang diizinkan; daftar dan KPI memakai sumber data sama. |
| FR-VER-08 | P1 | Aksi reopen yang diizinkan menjaga alasan dan audit trail. | Reopen tidak menghapus keputusan lama; pemegang izin, status transisi dan syarat reopen dikonfirmasi sebelum implementasi. |

### 7.8 Monitoring map dan GPS

| ID | Prioritas | Kebutuhan | Kriteria penerimaan |
|---|---|---|---|
| FR-MAP-01 | P0 | Peta menampilkan lokasi Installer, titik evidence dan basecamp sesuai scope. | RLS/filter role tidak membocorkan lokasi; koordinat invalid tidak dirender. |
| FR-MAP-02 | P0 | Presence dan GPS freshness merupakan dua sinyal berbeda. | Last-known location yang stale tidak pernah diberi label “live/online” tanpa bukti freshness. |
| FR-MAP-03 | P1 | Toolbar peta mempertahankan Search, filter Semua/Teknisi/WO serta layer Peta Jalan/FAT. | Kontrol tidak duplikat; Filter dekat FAT Layer; state aktif/nonaktif terbaca; touch target sesuai. |
| FR-MAP-04 | P0 | Input koordinat dan label marker aman. | Validasi latitude/longitude dan escaping data sebelum HTML Leaflet; tidak ada injeksi dari nama/label. |
| FR-MAP-05 | P1 | Realtime/recovery mengembalikan state peta yang konsisten setelah reconnect. | Event duplikat tidak menggandakan marker; missed event disusul fetch otoritatif. |

### 7.9 LiveChat dan komunikasi

| ID | Prioritas | Kebutuhan | Kriteria penerimaan |
|---|---|---|---|
| FR-CHAT-01 | P0 | Percakapan terikat pada WO dan scope pengguna. | Superadmin/Dispatch mengikuti policy global yang diizinkan; Leader read-only dalam scope; Installer hanya WO assigned. |
| FR-CHAT-02 | P0 | Leader tidak dapat mengirim pesan. | API menolak dengan HTTP 403 meskipun UI dimanipulasi atau endpoint dipanggil langsung. |
| FR-CHAT-03 | P0 | Message body, attachment upload, category dan read state ditangani sebagai operasi yang terpisah. | Kegagalan salah satu operasi tidak diam-diam menandai seluruh operasi sukses. |
| FR-CHAT-04 | P0 | Realtime, pagination dan read receipts stabil pada reconnect. | Duplicate/temp/server IDs direkonsiliasi; retry tidak menghasilkan pesan ganda; older pages tidak tercampur. |
| FR-CHAT-05 | P1 | Mobile thread menjadi full-view tanpa tertutup keyboard. | Composer tetap dapat digunakan saat keyboard terbuka; scroll ke pesan terbaru tidak mengganggu membaca pesan lama. |
| FR-CHAT-06 | P1 | Category selector berada di atas composer/input sesuai arah desain. | Kategori terlihat sebelum send dan tetap punya label aksesibel; tidak memerlukan field backend baru jika kolom `category` yang ada sudah mencukupi. |
| FR-CHAT-07 | P1 | Header LiveChat tidak menampilkan tombol telepon yang tidak menjadi aksi produk. | Tidak ada kontrol dekoratif/duplikat; chat tetap fokus pada konteks WO dan pesan. |

**CURRENT:** `api/chat-messages.ts` menerima attachments dan category, memverifikasi WO dan soft-delete, menolak Leader send, dan memvalidasi assignment Installer. `chatScope.ts` memuat aturan scope client. Security harus tetap dites di API/RLS karena service-role client berada di server.

### 7.10 Reporting, SLA, jadwal dan administrasi

| ID | Prioritas | Kebutuhan | Kriteria penerimaan |
|---|---|---|---|
| FR-REP-01 | P0 | Laporan dapat difilter dan diekspor sesuai sumber status kanonik. | Export mencerminkan filter, scope role, periode WIB dan total yang terlihat pada UI. |
| FR-SLA-01 | P0 | SLA dihitung dari appointment date dan konfigurasi operasional. | Zona WIB dan pengecualian status konsisten; perubahan appointment date mengubah evaluasi sesuai rule. |
| FR-SCHED-01 | P1 | Jadwal/cuti/roster memiliki status pengajuan dan approval yang jelas. | Kuota cuti, concurrency dan tanggal menggunakan timezone Asia/Jakarta. |
| FR-ADMIN-01 | P0 | Kelola staff dan konfigurasi membatasi aksi menurut role. | Create/update/deactivate/reset/password/quota/scope memerlukan server validation; perubahan penting tercatat. |
| FR-AUDIT-01 | P0 | Aksi penting memiliki audit log dengan actor, action, waktu dan konteks. | Kegagalan audit yang kritis tidak diam-diam mengizinkan aksi yang harus diaudit; kebijakan fail-open/fail-closed ditentukan per aksi. |

## 8. Kebutuhan non-fungsional

### 8.1 Security dan privacy — P0

- Seluruh input eksternal divalidasi di trust boundary: API, RPC, parser import, Storage upload, search filter dan Leaflet marker.
- Service role key hanya berada di server. Tidak ada secret Supabase/Resend/Gemini pada bundle browser.
- Server tidak menerima role, actor ID, installer scope atau status final dari client sebagai fakta otoritatif.
- RLS menjadi lapisan pengaman database, bukan pengganti validasi endpoint; endpoint service role wajib melakukan scope check eksplisit.
- Leader scope berasal dari `leader_scopes` dan fail-closed bila tidak dapat dibuktikan.
- Installer ownership diverifikasi dari `work_orders.installer_id`, bukan nama/email yang disediakan client.
- Attachment harus diverifikasi path, bucket, WO, user, MIME/type dan metadata; signed URL harus berumur terbatas.
- Rate limit login harus tahan terhadap input identifier/IP kotor dan kegagalan database; error tidak membocorkan kredensial/akun.
- Semua aksi destruktif/administratif dikonfirmasi dan diaudit; migration database non-destructive/additive jika tidak ada persetujuan khusus.

### 8.2 Integritas data dan concurrency — P0

- Aksi kritis (assign/reassign, verify/approve, outcome, offline claim) harus aman terhadap double tap dan dua operator bersamaan.
- Gunakan unique constraints, transaction/row lock atau idempotency key sesuai kebutuhan; jangan mengandalkan disable button saja.
- Jangan hapus antrean lokal sebelum bukti server-confirmed diterima.
- Perubahan status memiliki satu resolver bersama; hindari salinan mapping status di banyak halaman.
- Import harus dapat merekonsiliasi baris dibaca, valid, ditolak, dan disimpan.
- Riwayat audit/outcome bersifat append-only sesuai kontrak; koreksi dilakukan lewat event/record baru, bukan edit histori.

### 8.3 Reliability dan offline — P0

- Setiap flow menyediakan loading, empty, error, offline, stale, permission-denied, busy dan success yang berbeda.
- Timeout, request abort, token expired, network loss dan Supabase rate limit memiliki pesan dan retry behavior yang jelas.
- Retry memakai exponential/backoff atau batas percobaan yang sesuai dan tidak menimbulkan duplikasi; batas spesifik harus diukur.
- Realtime bukan satu-satunya sumber kebenaran. Setelah reconnect atau missed event, aplikasi melakukan refresh otoritatif.
- Offline queue dibatasi per user, tahan terhadap upgrade IndexedDB yang diblokir, quota error, partial upload, tab lama dan crash.
- Error tidak boleh menutupi data yang belum tersinkron atau membuang Blob/draft.

### 8.4 Performance dan scale — P1

- Gunakan pagination/server-side filtering pada tabel besar; hindari menarik seluruh data jika tidak diperlukan.
- Batasi hasil global search; batasi payload pesan dan attachment; gunakan signed URL cache yang aman terhadap expiry.
- Jangan menambah polling cepat di setiap halaman bila Realtime dan recovery query sudah cukup.
- Performa dinilai di jaringan lambat, data WO representatif, beberapa pengguna serentak dan perangkat Android kelas menengah/rendah.
- Target angka p95, ukuran bundle, waktu first interaction, dan batas upload belum ditetapkan karena baseline load dan perangkat produksi belum diverifikasi. Tetapkan setelah pengukuran; jangan mengarang SLA teknis.

### 8.5 Timezone dan tanggal — P0

- Semua tanggal operasional (appointment, attendance, dashboard, KPI, SLA, schedule) mengikuti `Asia/Jakarta`.
- Server/database adalah otoritas waktu attendance dan event keputusan.
- Periode tanggal menggunakan batas inklusif awal hari WIB dan eksklusif awal hari berikutnya, bukan implicit browser timezone.
- Simpan timestamp sebagai instant UTC/timestamptz dan tampilkan dalam WIB; jangan mengubah instant saat memformat tampilan.

### 8.6 Accessibility, device, dan compatibility — P0/P1

- Keyboard, screen reader label, focus-visible, contrast, touch target, reduced motion.
- Uji desktop Chromium, tablet breakpoint, Android Chrome, browser tanpa efek View Transition/refraction, dan orientasi berubah.
- Kamera/GPS permission, GPS accuracy, browser tab backgrounding dan virtual keyboard diuji pada perangkat fisik.
- Bila API kamera/GPS tidak tersedia, tampilkan alasan dan langkah pemulihan, bukan blank page.

### 8.7 Maintainability — P1

- Perubahan kecil dan lokal; reuse helper/component/token yang sudah ada.
- Dependency baru harus membuktikan kebutuhan, ukuran, kompatibilitas, biaya maintenance dan alternatif native/yang sudah terpasang.
- Perubahan non-trivial membawa test terarah yang gagal jika perilaku rusak.
- Shortcut yang disengaja diberi komentar `shortcut: <limit>, <upgrade trigger>` dan dikumpulkan melalui Ponytail Debt.
- Dokumentasi menjelaskan CURRENT vs TARGET dan SHA baseline secara akurat.

## 9. Arsitektur dan kontrak teknis

### 9.1 Stack yang ditemukan

| Lapisan | Implementasi di repository |
|---|---|
| Frontend | React 19, TypeScript, Vite 6, Tailwind CSS 4 |
| Peta | Leaflet |
| Icon | Lucide React |
| Kamera/barcode | ZXing dan MediaPipe Tasks Vision |
| Excel | SheetJS (`xlsx`) |
| Backend | Express (`server.ts`) dan API handlers di `api/` |
| Database/auth/storage/realtime | Supabase (`@supabase/supabase-js`) |
| Hosting config | Vercel (`vercel.json`) |
| Tests | `tests/*.test.ts`, dijalankan melalui `tsx` |

### 9.2 Alur data tingkat tinggi

1. Pengguna masuk melalui jalur username/login yang menaut ke sesi Supabase.
2. `/api/me` dan/atau query profil terautentikasi memverifikasi active, role, contractor, area dan leader scopes.
3. Frontend mengambil data Supabase menggunakan sesi pengguna; RLS membatasi pembacaan.
4. Operasi berprivilege diproses di API/RPC dengan autentikasi dan validasi server.
5. Evidence, attendance photo, avatar dan attachment tersimpan di Supabase Storage sesuai bucket/policy; client menggunakan signed URL untuk objek privat.
6. Supabase Realtime memicu refresh debounced; query database menjadi sumber pemulihan state.
7. Draft/queue lokal menyimpan perubahan yang belum terkirim. Setelah online, data diverifikasi terhadap user/WO server dan dikirim secara idempotent.

### 9.3 Entitas data yang ditemukan dalam dokumentasi repository

`profiles`, `contractors`, `leader_scopes`, `work_orders`, `reports`, `evidence`, `verifications`, `wo_dispatch_outcomes`, `wo_events`, `attendance`, `leaves`, `installer_locations`, `messages`, `message_reads`, `notifications`, `audit_logs`, `settings`, `droplists`, `basecamps`, `login_rate_limits`, `user_preferences`.

Daftar ini berasal dari snapshot yang dicatat di `design-spec.md`; bukan hasil introspeksi live database pada audit ini. Nama kolom, constraints, RLS policy, RPC grant dan migration state harus dibandingkan ke schema production sebelum perubahan.

### 9.4 Batas integrasi

- Supabase adalah sumber data online, bukan local JSON fallback.
- Browser Supabase client memakai anon key + sesi user; service role tetap server-only.
- Perubahan API harus menjaga kompatibilitas pemanggil web dan installer mobile.
- Storage upload dan database record adalah dua tahap yang dapat gagal secara terpisah; retry dan cleanup harus dirancang tanpa menghapus bukti valid.
- Realtime harus idempotent; event duplicate/delay/missed harus dipulihkan dari query.
- Import menggunakan parser/flow yang sudah ada sebelum menambah job queue atau tabel baru.

## 10. Alur pengguna utama

### 10.1 Dispatch mengelola WO hingga outcome

1. Dispatch login dan profil role aktif diverifikasi.
2. Dashboard dan Tiket WO menampilkan data sesuai role dan periode WIB.
3. Dispatch mencari WO melalui WO Number/Customer ID atau filter daftar.
4. WO belum assigned masuk ke proses assignment; sistem memeriksa installer, kontraktor, area, kuota dan status.
5. Installer menyelesaikan pekerjaan serta mengirim report dan evidence.
6. WO masuk antrean verifikasi; Dispatch membuka foto/lokasi/technical data dan checklist QC.
7. Approve mensyaratkan checklist lengkap, remarks, dan Dispatch outcome yang valid. Revision memerlukan remarks dan mengembalikan pekerjaan ke jalur revisi.
8. Sistem mencatat verification, outcome, actor/time, dan status WO secara atomik.
9. Dashboard/laporan/peta mendapatkan refresh dari source yang konsisten.

### 10.2 Leader memantau dan mengatur tim

1. Leader login; backend memuat leader scopes otoritatif.
2. Semua daftar, kartu KPI, peta, assignment dan laporan dibatasi pada kontraktor/area yang sesuai.
3. Filter yang dipilih hanya mempersempit data.
4. Leader dapat melakukan tindakan operasional yang diizinkan dalam scope, tetapi tidak dapat mengirim LiveChat.
5. Percakapan yang relevan dapat dibaca dalam scope tanpa mengubah read-only menjadi write permission.

### 10.3 Installer menyelesaikan WO saat koneksi tidak stabil

1. Installer login dan attendance gate memeriksa prasyarat kamera/GPS/absensi.
2. Setelah check-in tersimpan dan dikonfirmasi server, daftar WO assigned dapat digunakan.
3. Installer membuka detail WO, membaca customer/location/technical data.
4. Foto bukti ditangkap pada slot yang tepat dengan timestamp/GPS/watermark sesuai kontrak.
5. Draft dapat disimpan lokal saat offline; upload/report masuk antrean yang diberi status pending-sync.
6. Saat koneksi kembali, aplikasi memverifikasi ownership WO ke server, mengunggah dependency, lalu mengirim report.
7. Item lokal baru ditandai server-confirmed setelah respons otoritatif. Kegagalan parsial tetap bisa di-retry tanpa kehilangan data/duplikasi.

### 10.4 Operator berpindah daftar ke detail dengan push-layer

1. Operator memilih WO dari daftar.
2. Transisi push-layer/morph mempertahankan konteks item asal dan memberi isyarat hierarki navigasi.
3. Detail memuat state loading tanpa menampilkan data sebelumnya seolah milik WO terpilih.
4. Back/close mengembalikan konteks filter, posisi scroll dan selection bila masih valid.
5. Reduced-motion atau browser tanpa dukungan view transition memakai perpindahan instan/transition sederhana yang tetap jelas.

## 11. KPI dan pengukuran keberhasilan

Target numerik belum ditetapkan. Tahap awal harus mengukur baseline tanpa menampilkan klaim performa yang belum dibuktikan.

| Area | Metrik yang direkam | Definisi yang harus dijaga |
|---|---|---|
| Assignment | Waktu dari WO eligible sampai assigned; reassign rate | Tanggal jadwal, kontraktor/area dan kapasitas harus konsisten. |
| Field completion | Report submit success, evidence completeness, time from check-in to submit | Pisahkan locally queued dari server-confirmed. |
| Data reliability | Offline queue age, failed retry, duplicate submit, orphan upload | Satu report tidak boleh dihitung dua kali. |
| Verification | Queue age, approve/revision rate, QC checklist completeness | Verification decision bukan Dispatch outcome. |
| Dispatch outcome | Done/Pending/Cancelled/Reschedule per latest WO outcome dan WIB period | KPI dan drill-down memakai query/source yang sama. |
| GPS/map | Fresh location age, permission-denied, invalid coordinate, stale marker rate | Presence bukan freshness. |
| LiveChat | Message send success, attachment fail, unread/read delay, duplicate messages | Body, attachment, category dan read receipt terpisah. |
| Search | Query success/error/empty, latency, selection success | Search hanya WO Number/Customer ID dan dibatasi RLS. |

Pengumpulan telemetry harus menghormati privasi; jangan merekam isi pesan, foto, koordinat presisi atau kredensial untuk analitik umum tanpa dasar dan kebijakan yang jelas.

## 12. Acceptance dan release gates

Produk/phase tidak dapat dinyatakan siap hanya karena build berhasil. Minimal release gates:

### Gate A — Security & scope
- [ ] Seluruh role diuji untuk akses allowed/denied pada page, API, RPC dan RLS.
- [ ] Leader tidak dapat memperluas contractor/area melalui filter, query, URL atau payload.
- [ ] Installer hanya dapat membaca/mengirim pada WO assigned.
- [ ] Leader LiveChat send mendapat 403 dari API.
- [ ] Service role tidak ada di browser bundle atau source client.
- [ ] Login rate limit, expired token, inactive user dan force logout diuji.

### Gate B — Data integrity & workflow
- [ ] Report result, Verification decision, Dispatch outcome dan WO status diuji terpisah.
- [ ] Approve memerlukan remarks, checklist dan outcome valid.
- [ ] Race test dua Dispatch pada WO yang sama tidak menyebabkan overwrite tanpa histori.
- [ ] Assignment/reassign/soft-delete/restore memiliki actor dan audit trail sesuai kebijakan.
- [ ] Import konflik identitas diblokir dan error per-row dapat direkonsiliasi.
- [ ] WIB boundary test melewati tengah malam, akhir bulan/tahun dan timezone browser berbeda.

### Gate C — Installer reliability
- [ ] Attendance/check-in wajib server-confirmed sebelum report submit.
- [ ] Camera/GPS denied, timeout, accuracy rendah, offline dan upload partial diuji.
- [ ] Offline queue survive reload, tab lama, IndexedDB blocked/quota, migration rollback dan duplicate retry.
- [ ] Legacy item hanya dapat diklaim setelah server verifikasi assignment; conflict tidak overwrite diam-diam.
- [ ] UI dengan jelas membedakan queued, uploading, uploaded, saved, server-confirmed dan failed.

### Gate D — LiveChat, map, realtime
- [ ] Scope per WO diperiksa server-side.
- [ ] Message body, attachment, category dan read receipt gagal/berhasil independen.
- [ ] Realtime duplicate/missed/reconnect tidak menghasilkan data ganda atau stale status.
- [ ] Peta tidak menyebut stale location sebagai live; input koordinat/label divalidasi dan di-escape.

### Gate E — UX, accessibility dan perangkat
- [ ] Search morph dapat expand/collapse, Escape, close, focus restore dan Android keyboard tanpa overlap.
- [ ] Push-layer mempertahankan navigasi/back, scroll/selection dan state akhir setelah interrupt.
- [ ] Desktop, tablet dan Android narrow viewport diuji.
- [ ] Keyboard focus, labels, 44px/48px touch targets, contrast dan reduced motion lolos.
- [ ] Tidak ada layout overflow, clipping, duplicate controls, icon misalignment atau status yang hanya dibedakan warna.
- [ ] Liquid Glass/tactile surfaces memiliki fallback yang dapat dibaca.

### Gate F — Build, test dan release
- [ ] `npm run lint`, `npm test`, dan `npm run build` dijalankan pada branch/commit yang akan dirilis; hasil dicatat.
- [ ] Test Ponytail/Unslop yang relevan dijalankan secara terpisah jika menyentuh skill/scripts; `npm test` saat ini hanya meliputi `tests/*.test.ts`.
- [ ] Migration Git dibandingkan dengan migration history live; tidak mengasumsikan file telah diterapkan.
- [ ] Uji browser/perangkat fisik dicatat dengan model/OS/browser yang benar.
- [ ] Baseline commit, diff, rollback plan, migration plan dan pemilik approval ditentukan.
- [ ] Branch protection/review policy diperiksa sebelum release.

## 13. Rencana delivery yang disarankan

Rencana ini bersifat urutan kerja, bukan persetujuan untuk melakukan perubahan langsung.

| Phase | Fokus | Output | Gate sebelum lanjut |
|---|---|---|---|
| **0. Baseline & reconciliation** | Cocokkan source `main`, schema production, migration history, RLS/RPC, environment, route dan test baseline | Baseline dossier + daftar gap yang terbukti | Live DB facts, ownership data, production behavior dan scope role terverifikasi |
| **1. Integrity & security** | RBAC/scope, auth/session, assignment, status, verify/Dispatch outcome, import safety | Kontrak data dan test kritis terjaga | Gate A + Gate B |
| **2. Installer & connectivity** | Attendance, camera/GPS, evidence, offline queue, legacy claim, retry | Field flow reliable dan bisa dipulihkan | Gate C |
| **3. Operations visibility** | Dashboard/KPI, search, reports/SLA, map, realtime, LiveChat | Data konsisten dan tindakan bisa ditelusuri | Gate D + KPI reconciliation |
| **4. UX craft & responsive** | Tactile detail, push-layer, search morph, responsive, a11y, Unslop pass selektif | UI lebih konsisten tanpa mengubah workflow/backend | Gate E |
| **5. Release verification** | Lint/test/build, browser/device, migration status, review & rollback | Release candidate dengan bukti verifikasi | Gate F |

Urutan dapat berubah bila audit membuktikan satu risiko P0 harus ditangani lebih dulu. Ponytail mengharuskan scope tetap minimal dan tidak menjalankan refactor besar hanya untuk menyamakan gaya.

## 14. Risiko, dependensi dan mitigasi

| Risiko | Dampak | Mitigasi / kebutuhan verifikasi |
|---|---|---|
| Migration file belum diterapkan atau drift dengan production | RPC/UI mengasumsikan kolom/tabel/policy yang belum ada | Bandingkan migration history dan schema live; jalankan audit read-only sebelum perubahan. |
| RLS berbeda dari yang tertulis di repo | Kebocoran data atau query gagal | Uji policy dengan role nyata dan negative access test; jangan menganggap RLS enabled berarti scope benar. |
| Leader scope tidak konsisten pada semua endpoint | Data lintas kontraktor/area terlihat | Audit backend, RPC, filters dan direct API requests; fail-closed. |
| Offline queue bertemu tab lama/upgrade blocked/storage quota | Draft/evidence tidak terkirim atau hilang | Preserve rollback, explicit conflict resolution, bounded retry dan observability. |
| GPS background restrictions dan battery throttling | Lokasi stale dilabeli live | Tampilkan timestamp/freshness, uji perangkat nyata, jangan janjikan update interval tanpa bukti. |
| Service role dipakai server-side melewati RLS | Endpoint dapat melewati database policy | Setiap endpoint harus memverifikasi caller, role, ownership, scope dan status secara eksplisit. |
| Semantik status bercampur antar halaman/KPI/export | Laporan salah dan Dispatch membuat keputusan keliru | Satu status resolver; test parity antara KPI dan detail/drill-down/export. |
| Morph/push-layer mengganggu perangkat low-end | Lag, focus loss, layout shift | Transform/opacity, fallback, reduced motion, bounded RAF dan physical-device test. |
| Branch `main` tidak terlindungi | Perubahan langsung bisa merusak baseline tanpa review | Aktifkan branch protection/status checks sesuai kebijakan release. |
| Unslop generic rules bentrok dengan karakter MoraJaws | Brand menjadi flat atau elemen tactile yang disukai dihapus | `design-spec.md` dan `morajaws-design` mengatur identitas; Unslop hanya metode audit craft. |

## 15. Keputusan yang masih harus ditutup

| ID | Keputusan / bukti yang diperlukan | Status |
|---|---|---|
| D-01 | Periksa schema, RLS, RPC, Storage policy dan migration history project Supabase production terhadap file `supabase/migrations/` | **VERIFY — blocker untuk perubahan backend** |
| D-02 | Konfirmasi acceptance untuk `Unsuccess` minimum empat foto: slot dan jenis kegagalan yang berlaku | **VERIFY** |
| D-03 | Konfirmasi target GPS sekitar 60 detik dan perilaku saat browser background/battery saver | **VERIFY** |
| D-04 | Konfirmasi definisi lengkap Daily Approval Monitoring, scope Dispatch vs Superadmin, dan aturan reopen | **VERIFY** |
| D-05 | Konfirmasi seluruh field mapping/import, termasuk WO NO vs WO ID conflict, mode import baru/update dan installer field | **TARGET recorded; verify against implementation** |
| D-06 | Tetapkan batas file import, batch size, timeout, concurrency dan retry dari ukuran data/load operasional | **TBD** |
| D-07 | Tetapkan expected concurrent users, peak WO volume, device matrix dan target p95 setelah baseline load test | **TBD** |
| D-08 | Tetapkan policy audit log: aksi mana yang fail-closed bila logging gagal | **TBD** |
| D-09 | Tetapkan branch protection dan required CI checks untuk `main` | **Recommended** |
| D-10 | Refresh metadata audit SHA pada `design-spec.md` agar sesuai tree/commit baseline yang aktual | **Recommended documentation fix** |

## 16. Hasil pemindaian repository NewC `main`

### 16.1 Identitas baseline

- Repo `tarnocepak-max/NewC`; public; default branch `main`.
- Commit terbaru yang ditemukan: `f240afce042288e603daba7e957b35053ea1f10b`.
- Pesan commit: `feat(installer): add legacy offline data migration and claiming support`.
- Commit date: 29 Desember 2026 UTC / 30 Desember 2026 WIB.
- Tree SHA terbaru: `de2c2d1692d90ed33987ef7a47c793a670e3edbe`; 481 entries; tree tidak terpotong pada respons GitHub.
- Branch protection pada metadata GitHub: tidak aktif.

### 16.2 Temuan positif yang relevan untuk PRD

1. Ponytail tersedia pada `.agents/skills/ponytail/` dengan subskill audit, review, debt, gain, help dan task-to-PR.
2. Unslop tersedia pada `.agents/skills/unslop/` lengkap dengan `SKILL.md`, `references/`, `scripts/`, `tests/` dan `README.md`.
3. Ada skill produk `.agents/skills/morajaws-design/SKILL.md` dan `design-spec.md` yang menetapkan role, token, motion, alur dan batas teknis MoraJaws.
4. Source sudah memiliki Global Search ketat WO Number/Customer ID dan icon morph; PRD menempatkannya sebagai fitur yang perlu dijaga/diverifikasi, bukan fitur baru.
5. Offline queue Installer sudah memiliki migrasi IndexedDB v2, ownership key dan mekanisme legacy claim berbasis verifikasi assignment server.
6. Migration SQL `20261229_02_dispatch_outcomes_and_kpi_rpcs.sql` mendefinisikan histori Dispatch outcome append-only dan RPC atomik; applied state di production belum diverifikasi.
7. Project memiliki test untuk auth sequence, LiveChat security, Installer queue, mandatory check-in, WO schema mapping, KPI/status, dan sejumlah UI behavior.

### 16.3 Gaps/risiko dokumentasi yang terlihat

- `design-spec.md` mencantumkan Tree SHA `cec643b1cc51c043c444d5d246c601a5a580a12d`, sedangkan tree pada `main` yang dipindai adalah `de2c2d1692d90ed33987ef7a47c793a670e3edbe`. Metadata audit pada dokumen desain perlu diperbarui.
- `npm test` hanya menjalankan `tests/*.test.ts`; test Unslop yang berada di `.agents/skills/unslop/tests` tidak masuk ke script tersebut secara otomatis. Ini tidak berarti test skill gagal; hanya menunjukkan jalur test berbeda.
- Branch `main` dilaporkan tidak memiliki branch protection. Perlu kebijakan review/status check sebelum perubahan production langsung.
- Source GitHub tidak membuktikan kondisi working tree lokal, hasil test terakhir, browser state, penerapan migrasi, atau RLS live.

### 16.4 Area yang dibaca untuk baseline

Dokumentasi root dan design (`AGENTS.md`, `README.md`, `package.json`, `design-spec.md`); skill Ponytail dan Unslop; `src/config/navigation.ts`, `src/context/AuthContext.tsx`, `src/index.css`, `src/App.tsx`, `src/components/AppShell.tsx`, `src/components/FloatingTopBar.tsx`, `src/components/TopBarGlobalSearch.tsx`, `src/components/ArchitectureMorph.tsx`, `src/lib/globalWoSearch.ts`, `src/lib/woStatus.ts`, `src/lib/leaderOps.ts`, `src/lib/installerDb.ts`, `src/lib/installerOps.ts`, `src/lib/chatScope.ts`, `src/lib/useRealtimeTables.ts`; API `api/login.ts`, `api/chat-messages.ts`, `api/_lib/authGuard.ts`, `api/_lib/supabaseAdmin.ts`; migration `20261229_02_dispatch_outcomes_and_kpi_rpcs.sql`; dan test `tests/installer-queue-user-scope.test.ts` serta daftar test root.

**Tidak dilakukan:** full file-by-file audit 481 entries, pemeriksaan seluruh caller untuk semua endpoint, eksekusi tests/lint/build, browser rendering, physical Android testing, koneksi/query live Supabase, deployment check, maupun pemeriksaan local working tree.

## 17. Quality governance: Ponytail + Unslop + MoraJaws Design

### 17.1 Ponytail — engineering discipline

- Default mode: **Full**.
- Sebelum coding: baca task, target files, callers, tests, fixtures, config, exports dan risiko pengguna.
- Pilih solusi pertama yang paling kecil dan lengkap; reuse implementasi existing; jangan menambah dependency untuk fungsi sederhana.
- Tidak membuat wrapper, factory, abstraction, option atau config spekulatif.
- Perubahan non-trivial pada parser, state transition, security, concurrency, money/data writes harus mempunyai test/assert yang relevan.
- Bug fix harus memperbaiki root cause pada shared layer setelah memeriksa semua caller.
- Jangan memangkas validasi trust boundary, error handling anti-data-loss, security atau accessibility.
- Shortcut yang disetujui dicatat sebagai `shortcut: <limit>, <upgrade trigger>` dan ditinjau melalui Ponytail Debt.
- Untuk audit, setiap finding harus punya skenario konkrit, tingkat Must fix/Should fix/Nice to have, fix terkecil dan dampak jika tidak diperbaiki.

### 17.2 Unslop — visual craft discipline

- Audit screen nyata dan source component; jangan menilai berdasarkan asumsi atau screenshot saja jika source tersedia.
- Klasifikasikan heavy slop, light slop atau no slop. No slop berarti berhenti; jangan mengubah UI hanya agar terlihat berbeda.
- Untuk perubahan visual, lakukan pass berurutan: spacing → color → icons → copy → type → layout → details → visuals → motion.
- Pertahankan konten, fitur dan urutan section. Jangan menciptakan before palsu, fitur baru, data palsu, logo palsu atau claim yang tidak dapat diverifikasi.
- Fokuskan richness pada satu-dua moment konten, bukan semua chrome.
- Story video hanya dibuat bila diminta; step 0 harus sama dengan screen asli.
- Atribusi Unslop harus dipertahankan karena skill berlisensi CC BY 4.0: Damir Sokolovsky (`@heydamir`), sumber `https://github.com/heydamir/unslop`.

### 17.3 Prioritas saat pedoman bertentangan

1. Hukum, keamanan, integritas data dan batas otorisasi.
2. Keputusan produk eksplisit dan kebutuhan operasional PRD.
3. `AGENTS.md`, `design-spec.md` dan `morajaws-design` sebagai design/engineering contract produk.
4. Ponytail untuk meminimalkan engineering scope tanpa mengurangi kelengkapan.
5. Unslop untuk mengevaluasi dan memperbaiki craft visual di dalam identitas MoraJaws.
6. Preferensi visual yang belum diputuskan harus diajukan sebagai opsi, bukan dipaksakan menjadi fakta.

Contoh: Unslop generik mendorong chrome netral dan menghapus hue gradients/glow berlebihan. MoraJaws tetap memakai **Midnight** sebagai brand accent (menggantikan purple/lilac historis), tactile depth, dan Liquid Glass terbatas karena itu keputusan produk. Yang dihapus adalah efek yang tidak memberi affordance, informasi atau identitas—bukan seluruh lapisan visual. Push-layer/morph yang mempertahankan konteks tetap menjadi interaksi yang sah.

## 18. Referensi repository

Seluruh referensi di bawah mengacu ke branch `main` pada baseline commit yang tercantum di sampul. Link file bersifat navigasi source; tidak menyatakan file tersebut sudah diterapkan di production.

- Repository: https://github.com/tarnocepak-max/NewC/tree/main
- Baseline commit: https://github.com/tarnocepak-max/NewC/commit/f240afce042288e603daba7e957b35053ea1f10b
- Project instructions: https://github.com/tarnocepak-max/NewC/blob/main/AGENTS.md
- README: https://github.com/tarnocepak-max/NewC/blob/main/README.md
- Design specification: https://github.com/tarnocepak-max/NewC/blob/main/design-spec.md
- MoraJaws design skill: https://github.com/tarnocepak-max/NewC/blob/main/.agents/skills/morajaws-design/SKILL.md
- Ponytail: https://github.com/tarnocepak-max/NewC/tree/main/.agents/skills/ponytail
- Unslop: https://github.com/tarnocepak-max/NewC/tree/main/.agents/skills/unslop
- Role navigation: https://github.com/tarnocepak-max/NewC/blob/main/src/config/navigation.ts
- Auth context: https://github.com/tarnocepak-max/NewC/blob/main/src/context/AuthContext.tsx
- Global search: https://github.com/tarnocepak-max/NewC/blob/main/src/lib/globalWoSearch.ts
- Search UI: https://github.com/tarnocepak-max/NewC/blob/main/src/components/TopBarGlobalSearch.tsx
- Status model: https://github.com/tarnocepak-max/NewC/blob/main/src/lib/woStatus.ts
- Installer offline DB: https://github.com/tarnocepak-max/NewC/blob/main/src/lib/installerDb.ts
- Installer flow: https://github.com/tarnocepak-max/NewC/blob/main/src/lib/installerOps.ts
- Chat API: https://github.com/tarnocepak-max/NewC/blob/main/api/chat-messages.ts
- Chat scope: https://github.com/tarnocepak-max/NewC/blob/main/src/lib/chatScope.ts
- Realtime hook: https://github.com/tarnocepak-max/NewC/blob/main/src/lib/useRealtimeTables.ts
- Dispatch outcome migration file: https://github.com/tarnocepak-max/NewC/blob/main/supabase/migrations/20261229_02_dispatch_outcomes_and_kpi_rpcs.sql
- Installer offline queue test: https://github.com/tarnocepak-max/NewC/blob/main/tests/installer-queue-user-scope.test.ts

---

## Appendix A — Glosarium

| Istilah | Definisi |
|---|---|
| WO | Work Order, tiket pekerjaan operasional FTTH. |
| FAT | Titik distribusi fiber yang menjadi konteks bukti lapangan. |
| RLS | Row Level Security; policy database yang membatasi baris yang bisa diakses role/user. |
| RPC | Remote Procedure Call; fungsi database yang dipanggil aplikasi untuk operasi terkontrol. |
| Server-confirmed | Server/database telah menerima dan mengonfirmasi operasi. |
| Queued | Data masih berada di antrean lokal dan belum menjadi fakta server. |
| Freshness | Umur data lokasi terakhir sejak timestamp diterima; bukan status presence. |
| Push-layer | Transisi yang memberi kesan satu tampilan bergerak ke lapisan detail berikutnya sambil mempertahankan konteks. |
| Morph | Perubahan bentuk/ukuran komponen secara terarah, misalnya icon search menjadi input. |
| Tactile surface | Permukaan dengan highlight, inset, raised depth, dan feedback tekan yang membantu affordance. |

## Appendix B — Checklist singkat untuk task berikutnya

- [ ] Konfirmasi baseline commit dan working tree sebelum mengedit.
- [ ] Identifikasi requirement ID dan file exact yang terdampak.
- [ ] Baca caller, shared helper, API/RPC, RLS dan test yang relevan.
- [ ] Catat apa yang tidak boleh berubah.
- [ ] Pilih perubahan terkecil yang lengkap; dependency baru hanya dengan alasan teknis.
- [ ] Tulis test untuk branch/edge case berisiko.
- [ ] Lakukan Unslop audit hanya pada screen yang memang disentuh.
- [ ] Reuse token/komponen dan pertahankan push-layer/morph yang punya tujuan.
- [ ] Jalankan test/lint/build yang relevan dan laporkan hasil sebenarnya.
- [ ] Periksa desktop/tablet/Android; bila tidak tersedia, nyatakan keterbatasan.
- [ ] Periksa data state, permission, offline, retry, timeout, rate limit dan scope.
- [ ] Laporkan changed files, test, risiko, yang tidak dicek dan commit hanya bila terkonfirmasi.

## Appendix C — Catatan atribusi Unslop

Unslop dibuat oleh Damir Sokolovsky (`@heydamir`) dan dirilis di bawah lisensi Creative Commons Attribution 4.0 International (CC BY 4.0). PRD ini merangkum metode dan menyesuaikannya dengan design contract MoraJaws; salinan/adaptasi skill tetap harus mempertahankan atribusi dan tautan sumber sesuai lisensi.

## Appendix D — Persetujuan

| Peran | Nama | Keputusan | Tanggal |
|---|---|---|---|
| Product owner | __________________ | Draft / Approved / Rework | __________ |
| Operations representative | __________________ | Draft / Approved / Rework | __________ |
| Engineering owner | __________________ | Draft / Approved / Rework | __________ |
| QA / release owner | __________________ | Draft / Approved / Rework | __________ |
