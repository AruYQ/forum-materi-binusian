# RuangMateri — Forum Materi Binusian

**Materi susah? Bahas bareng, jangan dipendam.**

RuangMateri adalah forum komunitas tidak resmi untuk Binusian berbagi ringkasan materi buatan sendiri, bertanya arah tugas, berdiskusi mata kuliah, dan menyusun strategi ujian. Bukan situs resmi BINUS University dan tidak memakai logo resmi BINUS.

## Fitur

- Feed postingan dengan mata kuliah, kategori (Materi, Tugas, Ujian, Diskusi, Info), semester, penulis `u/username`, dukungan, komentar, dan bagikan tautan.
- Buat, edit, dan hapus postingan sendiri; detail postingan dan komentar.
- Pencarian kata kunci serta filter mata kuliah, kategori, semester, dan urutan.
- Halaman mata kuliah dan statistik forum.
- Daftar/masuk dengan picker domain email (`@binus.ac.id` menonjol), kode verifikasi, dan lupa kata sandi.
- Follow pengguna, badge **Trusted**, dan **Buka Kelas**: hanya pengguna Trusted, moderator/admin, atau yang follower-nya mencapai 50 yang dapat membuka kelas. Kelas punya halaman sendiri, anggota bisa join/keluar, posting materi di dalam kelas, dan pemilik kelas memoderasi postingannya.
- Panel admin seperti pola forum moderasi: role Warga/Trusted/Moderator/Admin, promosi trusted/moderator oleh admin, sembunyikan postingan dan hapus komentar dengan alasan, serta catatan audit.
- Tema gelap/terang, sidebar desktop, bottom navigation mobile, skeleton loading, Bahasa Indonesia.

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
