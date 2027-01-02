Terapkan tombol kirim "liquid glass + shape morphing" pada alur penting di HP. Saya lampirkan `LiquidSubmitButton.tsx` dan `liquid-submit.css`. Salin keduanya ke `src/components/ui/` tanpa mengubah desain.

Perilaku: Submit > Loading > Checklist. Bentuk rounded rectangle. Getar 1x saat berhasil, 2x cepat saat gagal.

Pakai komponen ini pada:
1. `components/installer/InstallerWoFlow.tsx`: kirim laporan (`state.submitFinal` sudah mengembalikan boolean).
2. `components/AttendanceGate.tsx` dan `components/installer/AttendanceCard.tsx`: absen masuk dan pulang.
3. `pages/VerificationPage.tsx`: `handleSubmitVerification` (Approve/Revisi).
4. `components/AssignConfirmModal.tsx`: konfirmasi assign/reassign.
5. `pages/SchedulePage.tsx`: `handleSubmitLeave`.

Aturan:
- `onSubmit` mengembalikan `true` hanya jika server benar-benar menerima. Ubah handler agar mengembalikan boolean, tanpa mengubah logika, validasi, RPC, atau pesan error.
- Validasi dan dialog konfirmasi tetap dijalankan sebelum loading.
- Laporan yang hanya masuk antrean offline jangan disebut terkirim: tampilkan pesan "Tersimpan, menunggu sinyal".
- Penutupan modal, reset form, dan pindah halaman dipindahkan ke `onDone`, agar animasi sempat terlihat.
- Assign massal dianggap berhasil hanya jika semua WO berhasil; rincian gagal tetap tampil.
- Jangan sampai ada getaran ganda dari kode lama. Jangan ubah tombol lain.
- Form yang memakai tombol Enter tetap berfungsi dan tidak mengirim dua kali.

Pastikan build dan tsc --noEmit lulus, lalu sebutkan file yang diubah.
