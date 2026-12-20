# Database & ERD — RuangMateri (Knowledge Hub for Binusian)

Dokumen ini memetakan rancangan database SQL pada proposal
"Platform Sharing Information & Knowledge Hub for Binusian" (tabel utama:
Users, Posts, Comments, Classes, Logs, Roles) ke implementasi RuangMateri
yang live di https://forum-materi-binusian.vercel.app.

Status jujur: versi live saat ini adalah prototipe yang menyimpan data di
`localStorage` browser (terisolasi per perangkat) supaya bisa dideploy tanpa
menyentuh database proyek lain. Skema di bawah adalah rancangan SQL final
untuk migrasi ke backend bersama (mis. Supabase/Postgres) agar data sinkron
antarpengguna dan antarperangkat. Struktur tabelnya mengikuti tipe data yang
sudah dipakai aplikasi (`User`, `Post`, `Comment`, `Kelas`, `Audit`, votes,
follows, classMembers, bookings), jadi migrasinya tinggal memindahkan
penyimpanan, bukan mengubah model.

## ERD (ringkas)

```mermaid
erDiagram
    ROLES ||--o{ USERS : "dimiliki"
    USERS ||--o{ POSTS : "menulis"
    USERS ||--o{ COMMENTS : "menulis"
    POSTS ||--o{ COMMENTS : "memiliki"
    COMMENTS ||--o{ COMMENTS : "membalas (parent_id)"
    USERS ||--o{ CLASSES : "membuka (owner)"
    CLASSES ||--o{ POSTS : "menampung materi"
    USERS ||--o{ CLASS_MEMBERS : "bergabung"
    CLASSES ||--o{ CLASS_MEMBERS : "memiliki anggota"
    USERS ||--o{ CLASS_BOOKINGS : "mem-booking kursi"
    CLASSES ||--o{ CLASS_BOOKINGS : "memiliki booking"
    USERS ||--o{ POST_VOTES : "memberi vote"
    POSTS ||--o{ POST_VOTES : "menerima vote"
    USERS ||--o{ FOLLOWS : "mengikuti / diikuti"
    USERS ||--o{ AUDIT_LOGS : "melakukan aksi"
```

## Skema SQL (Postgres)

```sql
create table roles (
  id text primary key,              -- 'user' | 'moderator' | 'admin'
  name text not null
);

create table users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  username text unique not null,
  email text unique not null,       -- domain @binus.ac.id diprioritaskan
  password_hash text not null,      -- hash + salt, bukan teks polos
  password_salt text not null,
  role_id text not null references roles(id) default 'user',
  kind text not null default 'Mahasiswa',  -- Mahasiswa | Alumni | Kampus
  level text,                       -- Freshman | Junior | Senior | Alumni Praktisi
  semester int,
  email_verified boolean not null default false,
  trusted boolean not null default false,
  admin_verified boolean not null default false,
  created_at timestamptz not null default now()
);

create table classes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null,
  course_code text not null,
  owner_id uuid not null references users(id),
  schedule text,
  capacity int check (capacity is null or capacity > 0),
  is_seed boolean not null default false,
  created_at timestamptz not null default now()
);

create table posts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  course_code text not null,
  category text not null,           -- Materi | Tanya Jawab | Tugas | Ujian | Diskusi | Karier & Industri | Info
  scope text not null default 'Akademik',  -- Akademik | Non-akademik
  semester int not null,
  author_id uuid not null references users(id),
  class_id uuid references classes(id),
  status text not null default 'pending',  -- pending | approved | rejected (moderasi sebelum tampil)
  reject_reason text,
  hidden boolean not null default false,
  hide_reason text,
  tags text[] not null default '{}',
  is_seed boolean not null default false,
  created_at timestamptz not null default now(),
  edited_at timestamptz
);

create table comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references posts(id) on delete cascade,
  author_id uuid not null references users(id),
  parent_id uuid references comments(id),  -- komentar berulir / Balas
  body text not null,
  created_at timestamptz not null default now()
);

create table post_votes (
  post_id uuid not null references posts(id) on delete cascade,
  user_id uuid not null references users(id),
  direction smallint not null check (direction in (1, -1)),
  primary key (post_id, user_id)    -- satu pengguna satu vote per postingan
);

create table follows (
  follower_id uuid not null references users(id),
  following_id uuid not null references users(id),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);

create table class_members (
  class_id uuid not null references classes(id) on delete cascade,
  user_id uuid not null references users(id),
  primary key (class_id, user_id)
);

create table class_bookings (
  class_id uuid not null references classes(id) on delete cascade,
  user_id uuid not null references users(id),
  booked_at timestamptz not null default now(),
  primary key (class_id, user_id)   -- kapasitas dicek terhadap classes.capacity
);

create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references users(id),
  action text not null,             -- login, role_change, post_approved, post_rejected, hide, backup, rollback, ...
  target text not null,
  reason text,
  created_at timestamptz not null default now()
);
```

## Aturan akses per role

- **User (Mahasiswa/Alumni/Kampus):** daftar, login, posting (masuk antrean
  moderasi kecuali Trusted/alumni), komentar, vote, follow, join dan booking
  kelas. Buka kelas hanya bila Trusted, moderator/admin, atau follower ≥ 50.
- **Moderator:** semua hak user + dashboard moderasi, menyetujui/menolak
  postingan dengan alasan, menyembunyikan postingan dan menghapus komentar
  dengan alasan. Semua tindakan tercatat di `audit_logs`.
- **Admin:** semua hak moderator + manajemen pengguna dan role (promosi
  Trusted/Moderator/Admin), verifikasi pengguna, log keamanan, backup,
  restore, dan rollback.

## Backup & rollback

Sesuai risk management proposal: admin dapat mengunduh backup (snapshot
data), me-restore dari file backup, dan melakukan rollback ke snapshot
sebelumnya. Pada versi SQL, padanannya adalah backup terjadwal database
plus restore point-in-time; akses data dibatasi sesuai role di atas.
