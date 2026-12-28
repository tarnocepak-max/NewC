Implementasikan komponen `ArchitectureMorph` di NewC-main (React 19, Tailwind 4) berdasarkan demo `morph/`.

- Halaman baru khusus superadmin; ikuti pola routing dan `config/navigation.ts` yang ada.
- Pindahkan data `nodes` dan `flows` ke satu file. Verifikasi tiap langkah terhadap kode asli sebelum ditampilkan.
- Morph memakai View Transitions API: `document.startViewTransition(() => flushSync(() => setFlow(key)))`, dengan `viewTransitionName` unik per node. Tanpa library animasi.
- Browser tanpa dukungan langsung berganti tampilan. Hormati `prefers-reduced-motion`.
- Pakai token di `redesign.css`. Tombol minimal 44px, bisa dipakai keyboard, rapi di 360px.
- Tambah satu test: setiap id di `flows` ada di `nodes`.
- Jalankan lint, test, dan build; laporkan hasilnya.
