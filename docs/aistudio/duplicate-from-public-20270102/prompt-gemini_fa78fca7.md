Ubah HANYA bottom navigation Portal Installer menjadi "liquid glass". File terlampir adalah acuan: liquidGlass.js, liquid-glass.css, demo-nav-kaca.html.

1. Pakai liquidGlass.js dan liquid-glass.css tanpa mengubah isinya. Panggil attachLiquidGlass(navRef.current) di useEffect dan kembalikan cleanup-nya.
2. Container nav memakai class "liquid-glass", indikator aktif memakai "liquid-glass-lens". Gerak pegas indikator dan efek tekan mengikuti demo (transform saja, tanpa re-render per frame).
3. Kaca harus bening: jangan diberi latar putih solid, dan konten halaman harus bisa lewat di belakangnya (beri padding-bottom pada konten).
4. Pertahankan menu, ikon, label, route, izin, dan badge biru yang ada. Jangan menambah tombol.
5. Pembiasan hanya aktif di Chromium; browser lain memakai blur biasa.
6. Jangan ubah role lain, routing, auth, database, atau logika. Hormati prefers-reduced-motion.

Uji bahwa scroll tetap lancar. Jangan mengklaim sudah diuji di HP fisik jika tidak.
