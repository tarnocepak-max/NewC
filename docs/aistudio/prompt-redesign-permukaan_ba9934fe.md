Rapikan sistem permukaan visual MoraJaws. Baca PRD.md, design-spec.md, dan skill di .agents/skills/: morajaws-design, unslop, ponytail. Acuan tampilan: morajaws-demo-permukaan.html (arah, bukan kode untuk disalin).

ARAH (Unslop, mode polish: pertahankan brand, font, layout, fitur)
Operasional, tegas, mudah dibaca di lapangan. Satu bahasa permukaan per fungsi:
1. Solid + bayangan tipis (tactile-card): kartu, KPI, tabel, daftar WO.
2. Neumorphism hanya untuk "cekungan": input, pencarian, jalur tab, keadaan ditekan. Selalu dengan border berkontras minimal 3:1.
3. Glassmorphism hanya untuk elemen mengambang di atas konten: navigasi bawah, top bar, bottom sheet, toast.

PERUBAHAN
- KPI dan kartu: hapus backdrop-filter dan gradien kaca (.kpi-lift-surface, token --mj-hw-glass-*).
- .neu-card: jadikan kartu solid. Ubah di CSS bersama, jangan per komponen; jangan ganti nama class.
- Badge status: hilangkan glow di mode terang dan gelap; status tetap dibedakan teks, dot, dan warna. Badge menu biru TIDAK diubah.
- ink-muted #82778E menjadi #6E6480 (teks kecil saat ini di bawah 4.5:1).
- --neu-border mode terang menjadi #8670BC untuk kontrol.
- Tambahkan fallback solid untuk prefers-reduced-transparency pada semua elemen kaca.
- Jangan ubah: logo, layar loading, navigasi Liquid Glass installer (selain fallback), warna status, logika.

CARA KERJA
1. Audit dulu: daftar setiap class yang kena dan halaman pemakainya, plus screenshot sebelum. BERHENTI untuk persetujuan.
2. Setelah disetujui, ubah token dan CSS bersama. Hapus aturan yang jadi tidak terpakai setelah dicari di seluruh repo.
3. Perbarui design-spec.md. Jika test lama memeriksa efek yang sengaja diubah, perbarui dan jelaskan.
4. Jalankan npm test, lint, build. Screenshot sesudah: 360px dan desktop, terang dan gelap.
