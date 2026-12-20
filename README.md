# RuangMateri — Knowledge Hub for Binusian

**Platform Sharing Information & Knowledge Hub for Binusian — SDG 4: Quality Education.**

RuangMateri menjembatani teori perkuliahan dengan standar praktik industri: forum tanya jawab dan kumpulan materi mahasiswa serta alumni Binusian lintas angkatan, akademik maupun non-akademik. Komunitas tidak resmi, bukan situs resmi BINUS University dan tidak memakai logo resmi BINUS.

## Fitur

Pola UI/UX mengikuti Komplain Jabar sedetailnya: layout tiga kolom, sidebar kiri, sidebar kanan sticky, topbar pencarian, kartu postingan, vote pill, skeleton shimmer, toast, menu bagikan, bottom navigation mobile, tema gelap/terang, Poppins, animasi dan transisi. Tanpa halaman Statistik dan Peta.

- **Forum tanya jawab**: bertanya materi yang belum paham, dijawab alumni, Binusian, dan sesama mahasiswa. Status Belum terjawab/Terjawab, penanya menandai jawaban terbaik, badge alumni dan Trusted pada penjawab.
- **Postingan ala Reddit/Komplain Jabar**: vote pill, komunitas `r/MataKuliah`, penulis `u/username`, kategori (Tanya Jawab, Materi, Tugas, Ujian, Diskusi, Karier & Industri, Info), lingkup Akademik/Non-akademik, komentar berulir, bagikan (salin tautan, WhatsApp, X, Facebook, Telegram), simpan/bookmark.
- **Search dan filter**: pencarian berscope Semua/Postingan/Kelas/Mata Kuliah/Profil, filter kategori, mata kuliah, semester, lingkup, belum terjawab, urutan terbaru/skor/diskusi.
- **Follow dan notifikasi**: ikuti pengguna dan mata kuliah, notifikasi dalam web untuk jawaban, jawaban terbaik, follower, booking kelas, dan postingan baru.
- **Buka Kelas**: pengguna Trusted, moderator/admin, atau follower mencapai 50 bisa membuka kelas **gratis atau berbayar** (harga per kursi tampil jelas, pembayaran manual di luar platform). Jadwal, kapasitas, booking/batal kursi, daftar peserta, tandai lunas, materi kelas, diskusi kelas.
- **Moderasi sebelum tampil**: postingan pengguna biasa masuk antrean moderator, disetujui/ditolak dengan alasan; Trusted, alumni, moderator, admin langsung terbit.
- **Panel admin seperti Komplain Jabar**: antrean moderasi, postingan, komentar, kelas, pengguna dan role (Warga/Trusted/Moderator/Admin), verifikasi pengguna, log keamanan dan audit, backup unduh, restore, snapshot dan rollback.
- **Auth lengkap**: picker domain email `@binus.ac.id`, verifikasi email, 2FA diperjelas saat masuk, lupa kata sandi berkode, peringatan spesifik, validasi dengan jeda 500ms.
- **Tipe pengguna**: Mahasiswa (Freshman/Junior/Senior), Alumni praktisi, Kampus.
- Halaman Tentang & SDG 4 dan Aturan komunitas.

Dokumen rancangan: [Database & ERD](docs/database-erd.md) dan [Pengujian](docs/testing.md).

## Akun contoh

Data awal berlabel **Contoh**. Akun demo:

| Peran | Email | Kata sandi |
| --- | --- | --- |
| Admin | `admin@binus.ac.id` | `admin123` |
| Moderator | `moderator@binus.ac.id` | `mod12345` |
| Mahasiswa | `mahasiswa@binus.ac.id` | `mhs12345` |

## Catatan arsitektur versi awal

Versi awal ini memakai penyimpanan lokal terisolasi di browser (`localStorage`) agar dapat langsung dipakai dan dideploy tanpa menyentuh database proyek lain. Kata sandi disimpan sebagai hash SHA-256 dengan salt, bukan teks polos. Kode verifikasi/reset ditampilkan di UI sebagai mode demo lokal; pada versi server, kode tersebut dikirim melalui email dan data dipindah ke backend bersama (mis. Supabase) agar sinkron antarperangkat dan antarpengguna.

## Menjalankan lokal

```bash
npm install
npm run dev
```

## Pemeriksaan kualitas

```bash
npm run build
npm run lint
```

## Aturan komunitas

Diskusi dan arah belajar boleh; jawaban tugas jadi, materi bajakan, tautan unduhan ilegal, dan data pribadi tidak boleh. Sebut sumber ringkasan buatanmu dan bersikap sopan ke sesama Binusian.

## Tech stack

React, TypeScript, Vite, CSS responsif, Poppins.

## Backend (2026-12-20)
Backend nyata terpisah dari Komplain Jabar: Vercel Function `api/db.js` dengan
storage utama Supabase Postgres project khusus RuangMateri
(`SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` di Vercel, tabel
`ruangmateri_state`, RLS tanpa policy publik), Blob hanya fallback sebelum env
terpasang. Auth server-side (scrypt, OTP hash 15 menit, sesi HMAC), email OTP
asli via Resend (`RESEND_API_KEY`, `ALLOW_DEMO_OTP=false`), data sinkron
antarperangkat. Migrasi: `supabase/migrations/0001_ruangmateri.sql`.
Login terbuka semua email, kategori dan topik bebas.
