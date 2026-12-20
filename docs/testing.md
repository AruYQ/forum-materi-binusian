# Pengujian — RuangMateri (Knowledge Hub for Binusian)

Dokumen ini memetakan rencana pengujian pada proposal (functional, unit,
integration, system, dan security testing) ke perilaku aplikasi yang live di
https://forum-materi-binusian.vercel.app. Setiap kasus ditulis sebagai
langkah yang bisa diulang manual di browser; akun contoh ada di README
(mahasiswa / moderator / admin / alumni).

## Functional testing

| # | Fitur | Langkah | Hasil yang diharapkan |
|---|-------|---------|------------------------|
| F1 | Sign up | Daftar dengan email `@binus.ac.id`, isi kode verifikasi | Akun terverifikasi, langsung masuk |
| F2 | Login | Masuk dengan akun contoh mahasiswa | Sesi aktif, nama pengguna tampil |
| F3 | Posting (user biasa) | Buat postingan sebagai mahasiswa | Postingan masuk Antrean Moderasi, belum tampil publik |
| F4 | Posting (Trusted/alumni) | Buat postingan sebagai alumni contoh | Postingan langsung terbit di feed |
| F5 | Komentar & Balas | Buka detail postingan, komentar, lalu Balas | Komentar berulir tampil di bawah induknya |
| F6 | Vote | Tekan vote naik lalu turun pada kartu | Skor berubah, satu pengguna satu vote |
| F7 | Search & filter | Cari kata kunci, saring mata kuliah/kategori/semester/lingkup | Hasil sesuai filter, urutan terbaru/paling didukung bekerja |
| F8 | Booking kelas | Buka kelas contoh, booking kursi, lalu batalkan | Kuota berkurang lalu kembali, daftar booking terlihat pemilik |
| F9 | Buka kelas | Coba buka kelas sebagai user biasa tanpa Trusted | Ditolak dengan penjelasan syarat (Trusted atau 50 follower) beserta progres |
| F10 | Moderasi | Sebagai moderator, setujui satu postingan antrean dan tolak satu dengan alasan | Yang disetujui tampil publik, yang ditolak tidak tampil dan penulis melihat statusnya |
| F11 | Admin | Sebagai admin, promosi pengguna jadi Trusted, cek log keamanan | Badge Trusted muncul, aksi tercatat di audit |
| F12 | Backup & rollback | Sebagai admin, unduh backup, buat snapshot, ubah data, rollback | Data kembali ke keadaan snapshot |

## Unit testing (validasi)

- Validasi input login & sign up: email tanpa domain valid ditolak, kata
  sandi terlalu pendek ditolak, username kosong ditolak.
- Form post dan komentar: judul/isi kosong tidak bisa dikirim.
- Filter evaluasi moderator: antrean hanya berisi postingan berstatus
  `pending`.
- Ubah role admin: hanya admin yang bisa mengubah role; perubahan tercatat.
- Ambang buka kelas: `canOpenClass` benar hanya untuk Trusted,
  moderator/admin, atau follower ≥ 50.

## Integration testing

- User → Moderator: postingan baru user biasa muncul di antrean dashboard
  moderator.
- Moderator → Forum: postingan yang disetujui tampil di Knowledge Hub;
  yang ditolak tidak tampil publik.
- Follow → Buka Kelas: progres follower bertambah dan syarat kelas
  terpenuhi pada ambang 50.
- Booking → Pemilik kelas: booking anggota muncul di daftar booking pemilik
  dan mengurangi kuota.

## System testing (end to end)

1. Daftar akun baru → verifikasi → login.
2. Buat postingan → masuk antrean moderasi.
3. Login moderator → setujui postingan.
4. Cari postingan lewat Search → buka detail → komentar.
5. Logout → sesi berakhir, halaman kembali ke tampilan publik.

Batasan hak akses: user biasa tidak bisa membuka dashboard moderator/admin;
menu dan aksinya tidak tersedia.

## Security testing

- Data pengguna tidak bocor: kata sandi disimpan sebagai hash SHA-256 dengan
  salt, tidak pernah tampil sebagai teks polos.
- Uji injeksi pada kolom login dan pencarian: masukan seperti
  `' OR '1'='1` diperlakukan sebagai teks biasa, tidak melewati login dan
  tidak merusak data. (Versi prototipe tidak memakai SQL di sisi klien;
  pada versi server, query wajib memakai parameter binding.)
- Pembatasan hak akses per role diuji pada F9, F10, F11, dan system testing.
- Uji rollback saat error sistem: snapshot dibuat sebelum perubahan besar,
  rollback mengembalikan data (F12).
- Kode verifikasi/reset pada prototipe tampil di UI sebagai mode demo lokal;
  pada versi server kode dikirim lewat email dan tidak ditampilkan.

## Pemeriksaan kualitas otomatis

```bash
npm run build   # harus hijau
npm run lint    # 0 error
```

Status terakhir: build hijau, lint 0 error (2 warning lama), halaman live
merespons 200 dengan konten Knowledge Hub Binusian.
