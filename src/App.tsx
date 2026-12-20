import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

/* RuangMateri — Knowledge Hub Binusian.
   Pola UI/UX disalin dari Komplain Jabar (layout tiga kolom, kartu, vote pill,
   skeleton, toast, share menu, auth), isi dan fitur forum materi kuliah.
   Backend prototipe localStorage terpisah, bukan database Komplain Jabar. */

type Role = 'user' | 'moderator' | 'admin'
type Category = 'Tanya Jawab' | 'Materi' | 'Tugas' | 'Ujian' | 'Diskusi' | 'Karier & Industri' | 'Info'
type UserKind = 'Mahasiswa' | 'Alumni' | 'Kampus'
type PostStatus = 'pending' | 'approved' | 'rejected'
interface User { id: string; name: string; username: string; email: string; passHash: string; salt: string; role: Role; semester: number; verified: boolean; trusted?: boolean; kind: UserKind; level?: string; adminVerified?: boolean; bio?: string }
interface Post { id: string; title: string; body: string; course: string; category: Category; semester: number; authorId: string; createdAt: number; editedAt?: number; hidden?: boolean; hideReason?: string; seed?: boolean; tags: string[]; classId?: string; status: PostStatus; rejectReason?: string; scope: 'Akademik' | 'Non-akademik'; bestAnswerId?: string }
interface Comment { id: string; postId: string; authorId: string; body: string; createdAt: number; parentId?: string }
interface Kelas { id: string; name: string; desc: string; course: string; ownerId: string; createdAt: number; seed?: boolean; schedule: string; capacity: number; price: number; materials: string[] }
interface Booking { userId: string; status: 'terdaftar' | 'menunggu-pembayaran' | 'lunas' | 'batal'; createdAt: number }
interface Notif { id: string; userId: string; icon: string; text: string; route: string; read: boolean; createdAt: number }
interface Audit { id: string; actorId: string; action: string; target: string; reason?: string; createdAt: number }
interface DB {
  users: User[]; posts: Post[]; comments: Comment[]; classes: Kelas[]
  votes: Record<string, string[]>; downvotes: Record<string, string[]>
  follows: Record<string, string[]>; courseFollows: Record<string, string[]>
  classMembers: Record<string, string[]>; bookings: Record<string, Booking[]>
  bookmarks: Record<string, string[]>; notifications: Notif[]; audit: Audit[]
  snapshots: { id: string; label: string; createdAt: number; data: string }[]
}
const CLASS_FOLLOWER_THRESHOLD = 50
const followerCount = (db: DB, id: string) => db.follows[id]?.length ?? 0
const canOpenClass = (db: DB, u: User | null) => !!u && (u.trusted || u.role !== 'user' || followerCount(db, u.id) >= CLASS_FOLLOWER_THRESHOLD)
const COURSES = [
  { code: 'COMP6047001', name: 'Algorithm and Programming', sem: 1 },
  { code: 'COMP6100001', name: 'Data Structures', sem: 2 },
  { code: 'COMP6570001', name: 'Database Systems', sem: 3 },
  { code: 'COMP6598001', name: 'Web Programming', sem: 4 },
  { code: 'COMP6721001', name: 'Software Engineering', sem: 5 },
  { code: 'COMP6800001', name: 'Artificial Intelligence', sem: 6 },
  { code: 'MATH6030001', name: 'Discrete Mathematics', sem: 1 },
  { code: 'STAT6178001', name: 'Basic Statistics', sem: 2 },
  { code: 'ISYS6309001', name: 'Information Systems Analysis', sem: 4 },
  { code: 'ENTR6005001', name: 'Entrepreneurship', sem: 5 },
]
const CATEGORIES: Category[] = ['Tanya Jawab', 'Materi', 'Tugas', 'Ujian', 'Diskusi', 'Karier & Industri', 'Info']
const isApproved = (p: Post) => p.status === 'approved'
const autoApprove = (u: User) => u.trusted || u.role !== 'user' || u.kind === 'Alumni'
const isQuestion = (p: Post) => p.category === 'Tanya Jawab'
const KEY = 'ruangmateri-binusian-v2'
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
async function hash(pw: string, salt: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':' + pw))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
const ago = (t: number) => {
  const m = Math.max(1, Math.round((Date.now() - t) / 60000))
  if (m < 60) return `${m} mnt lalu`
  const h = Math.round(m / 60); if (h < 24) return `${h} jam lalu`
  return `${Math.round(h / 24)} hari lalu`
}
const courseName = (code: string) => COURSES.find((c) => c.code === code)?.name ?? code
const courseSlug = (code: string) => courseName(code).replace(/\s+/g, '')
const rupiah = (n: number) => n === 0 ? 'Gratis' : 'Rp' + n.toLocaleString('id-ID')
const author = (db: DB, id: string) => db.users.find((u) => u.id === id)
const audit = (d: DB, actorId: string, action: string, target: string, reason?: string) => { d.audit.unshift({ id: uid(), actorId, action, target, reason, createdAt: Date.now() }) }
const notify = (d: DB, userId: string, icon: string, text: string, route: string) => {
  if (!userId) return
  d.notifications.unshift({ id: uid(), userId, icon, text, route, read: false, createdAt: Date.now() })
}

async function seedDB(): Promise<DB> {
  const mk = async (name: string, username: string, email: string, pw: string, role: Role, semester: number, kind: UserKind, level: string): Promise<User> => {
    const salt = uid()
    return { id: uid(), name, username, email, salt, passHash: await hash(pw, salt), role, semester, verified: true, kind, level, adminVerified: true }
  }
  const admin = await mk('Admin Komunitas', 'admin.ruang', 'admin@binus.ac.id', 'admin123', 'admin', 7, 'Kampus', 'Institusi Kampus')
  const mod = await mk('Moderator Ruang', 'mod.ruang', 'moderator@binus.ac.id', 'mod12345', 'moderator', 6, 'Mahasiswa', 'Senior')
  const mhs = await mk('Mahasiswa Contoh', 'mahasiswa.contoh', 'mahasiswa@binus.ac.id', 'mhs12345', 'user', 3, 'Mahasiswa', 'Junior')
  const nadia = await mk('Nadia Contoh', 'nadia.contoh', 'nadia@binus.ac.id', 'nadia123', 'user', 4, 'Mahasiswa', 'Senior'); nadia.trusted = true
  const raka = await mk('Raka Alumni Contoh', 'raka.alumni', 'alumni@binus.ac.id', 'alumni123', 'user', 8, 'Alumni', 'Alumni Praktisi'); raka.trusted = true
  const sari = await mk('Sari Contoh', 'sari.contoh', 'sari@binus.ac.id', 'sari12345', 'user', 1, 'Mahasiswa', 'Freshman')
  const now = Date.now(), H = 3600000
  const P = (p: Partial<Post> & Pick<Post, 'id' | 'title' | 'body' | 'course' | 'category' | 'semester' | 'authorId' | 'createdAt'>): Post =>
    ({ tags: [], status: 'approved', scope: 'Akademik', seed: true, ...p })
  const posts: Post[] = [
    P({ id: 'p1', title: '[Contoh] Kenapa pointer ke array bikin bingung? Bedanya apa sih?', body: 'Aku sudah baca slide dua kali tapi masih ketuker antara pointer, array, dan alamat memori. Ada yang bisa jelasin pakai analogi sederhana plus contoh deklarasi yang benar? Besok ada kuis.', course: 'COMP6047001', category: 'Tanya Jawab', semester: 1, authorId: sari.id, createdAt: now - 2 * H, tags: ['pointer', 'kuis'] }),
    P({ id: 'p2', title: '[Contoh] Ringkasan normalisasi 1NF sampai 3NF buat belajar bareng', body: 'Urutan cek yang kupakai: pisahkan atribut berulang (1NF), hilangkan dependensi parsial (2NF), hilangkan dependensi transitif (3NF). Lampirkan contoh tabel kalian di komentar, kita bedah bareng.', course: 'COMP6570001', category: 'Materi', semester: 3, authorId: nadia.id, createdAt: now - 5 * H, tags: ['normalisasi', 'erd'] }),
    P({ id: 'p3', title: '[Contoh] Kapan pakai hash map, kapan tree? Tugas struktur data', body: 'Lagi ngerjain latihan struktur data. Untuk data yang sering dicari tapi jarang diubah, hash map selalu menang? Bagaimana kalau butuh urutan terurut dan range query?', course: 'COMP6100001', category: 'Tanya Jawab', semester: 2, authorId: mhs.id, createdAt: now - 8 * H, tags: ['hashmap', 'tree'] }),
    P({ id: 'p4', title: '[Contoh] Dari teori Software Engineering ke praktik industri', body: 'Di kuliah kita belajar requirement dan UML. Di industri, yang paling terasa beda adalah negosiasi scope dan dokumentasi keputusan. Tanya apa saja soal transisi kuliah ke kerja, saya jawab dari pengalaman.', course: 'COMP6721001', category: 'Karier & Industri', semester: 5, authorId: raka.id, createdAt: now - 12 * H, tags: ['industri', 'alumni'], scope: 'Non-akademik' }),
    P({ id: 'p5', title: '[Contoh] Validasi form tanpa library, struktur yang rapi gimana?', body: 'Tugas web programming minggu ini minta validasi form manual. Lebih rapi pakai satu fungsi validator per field atau satu skema besar? Tolong jangan kirim jawaban jadi, cukup arah dan alasannya saja ya.', course: 'COMP6598001', category: 'Tugas', semester: 4, authorId: mhs.id, createdAt: now - 20 * H, tags: ['validasi', 'form'] }),
    P({ id: 'p6', title: '[Contoh] Strategi belajar UTS statistik dasar dalam 3 hari', body: 'Bagi materi jadi tiga blok: deskriptif, peluang, distribusi. Kerjakan soal lama dengan timer, lalu catat jenis kesalahanmu. Yang paling sering salah biasanya bukan hitungan, tapi membaca soalnya.', course: 'STAT6178001', category: 'Ujian', semester: 2, authorId: nadia.id, createdAt: now - 30 * H, tags: ['uts', 'strategi'] }),
    P({ id: 'p7', title: '[Contoh] Kelompok belajar matematika diskrit akhir pekan', body: 'Kami bikin kelompok belajar kecil tiap akhir pekan di perpustakaan kampus, fokus logika dan induksi. Terbuka untuk semester 1, bawa soal yang belum paham. Ini info contoh, sesuaikan jadwal aslinya di komentar.', course: 'MATH6030001', category: 'Info', semester: 1, authorId: mod.id, createdAt: now - 44 * H, tags: ['belajar-bareng'] }),
    P({ id: 'p8', title: '[Contoh] AI generatif untuk belajar, batas sehatnya di mana?', body: 'Memakai AI untuk menjelaskan konsep terasa membantu, tapi untuk mengerjakan tugas utuh jelas melanggar integritas akademik. Di mana batas sehat menurut kalian? Bahas dengan sopan dan contoh nyata.', course: 'COMP6800001', category: 'Diskusi', semester: 6, authorId: nadia.id, createdAt: now - 70 * H, tags: ['etika', 'ai'] }),
    P({ id: 'p9', title: '[Contoh] Pitch deck: struktur 10 slide yang masuk akal', body: 'Masalah, solusi, pasar, produk, model bisnis, traksi, kompetisi, tim, keuangan, kebutuhan. Satu pesan per slide. Slide mana yang paling susah menurut kelompok kalian?', course: 'ENTR6005001', category: 'Tugas', semester: 5, authorId: mhs.id, createdAt: now - 96 * H, tags: ['pitch', 'startup'] }),
  ]
  const comments: Comment[] = [
    { id: 'c1', postId: 'p1', authorId: nadia.id, body: 'Anggap array itu deretan loker, pointer itu kertas berisi nomor lokernya. Array menunjuk loker pertama, pointer bisa kamu pindah ke loker mana pun. Deklarasi int *p artinya p menyimpan alamat, *p artinya isi di alamat itu.', createdAt: now - 1 * H },
    { id: 'c2', postId: 'p1', authorId: raka.id, body: 'Tambahan dari praktik: jebakan kuis biasanya beda sizeof(array) vs sizeof(pointer). Di fungsi, array berubah jadi pointer, ukurannya jadi ukuran alamat.', createdAt: now - 1 * H },
    { id: 'c3', postId: 'p3', authorId: nadia.id, body: 'Kalau butuh range query, tree lebih masuk akal. Hash map menang di lookup persis.', createdAt: now - 6 * H },
    { id: 'c4', postId: 'p5', authorId: mod.id, body: 'Ingat aturan forum: diskusi arah boleh, jawaban tugas jadi tidak boleh ya.', createdAt: now - 15 * H },
  ]
  posts[0].bestAnswerId = 'c1'
  const classes: Kelas[] = [
    { id: 'k1', name: '[Contoh] Kelas Bedah Algoritma', desc: 'Latihan soal algoritma tiap minggu, dibahas pelan-pelan dari konsep sampai kode. Cocok buat persiapan kuis dan UTS.', course: 'COMP6047001', ownerId: nadia.id, createdAt: now - 80 * H, seed: true, schedule: 'Sabtu 10.00-11.30 WIB', capacity: 30, price: 0, materials: ['Slide pointer & array (ringkasan)', 'Latihan soal minggu 1'] },
    { id: 'k2', name: '[Contoh] Kelas Database Santai', desc: 'ERD, normalisasi, dan SQL dasar dengan contoh tabel nyata, dibimbing alumni praktisi data.', course: 'COMP6570001', ownerId: raka.id, createdAt: now - 60 * H, seed: true, schedule: 'Minggu 13.00-14.30 WIB', capacity: 25, price: 50000, materials: ['Checklist normalisasi', 'Contoh ERD toko online'] },
  ]
  posts[1].classId = 'k2'
  return {
    users: [admin, mod, mhs, nadia, raka, sari], posts, comments, classes,
    votes: { p1: [mhs.id, mod.id, nadia.id], p2: [mhs.id, admin.id, mod.id], p4: [mhs.id, nadia.id, sari.id], p6: [mhs.id] },
    downvotes: {},
    follows: { [nadia.id]: [mhs.id, mod.id, sari.id], [raka.id]: [mhs.id, nadia.id], [mhs.id]: [nadia.id] },
    courseFollows: { COMP6047001: [sari.id], COMP6570001: [mhs.id] },
    classMembers: { k1: [nadia.id, mhs.id, sari.id], k2: [raka.id, nadia.id] },
    bookings: { k1: [{ userId: sari.id, status: 'terdaftar', createdAt: now - 20 * H }], k2: [{ userId: mhs.id, status: 'menunggu-pembayaran', createdAt: now - 10 * H }] },
    bookmarks: {}, notifications: [], snapshots: [],
    audit: [{ id: 'a1', actorId: admin.id, action: 'trusted_granted', target: 'u/nadia.contoh', reason: 'Contoh pengguna trusted', createdAt: now - 81 * H }],
  }
}
type Ctx = { db: DB; me: User | null; update: (fn: (d: DB) => DB) => void; go: (r: string) => void; say: (t: string, err?: boolean) => void; needLogin: () => void }

export default function App() {
  const [db, setDb] = useState<DB | null>(null)
  const [session, setSession] = useState<string | null>(() => localStorage.getItem(KEY + '-session'))
  const [route, setRoute] = useState(location.hash.slice(2) || '')
  const [theme, setTheme] = useState(localStorage.getItem(KEY + '-theme') || 'dark')
  const [toasts, setToasts] = useState<{ id: string; text: string; err?: boolean }[]>([])
  const [loading, setLoading] = useState(true)
  const [drawer, setDrawer] = useState(false)
  const [topQ, setTopQ] = useState('')
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.dataset.themeReady = 'true'
    localStorage.setItem(KEY + '-theme', theme)
  }, [theme])
  useEffect(() => {
    const raw = localStorage.getItem(KEY)
    if (raw) { try { setDb(JSON.parse(raw)); setTimeout(() => setLoading(false), 650); return } catch { /* reseed */ } }
    seedDB().then((d) => { setDb(d); localStorage.setItem(KEY, JSON.stringify(d)); setTimeout(() => setLoading(false), 650) })
  }, [])
  useEffect(() => { if (db) localStorage.setItem(KEY, JSON.stringify(db)) }, [db])
  useEffect(() => {
    const on = () => { setRoute(location.hash.slice(2) || ''); setDrawer(false); scrollTo({ top: 0 }) }
    addEventListener('hashchange', on); return () => removeEventListener('hashchange', on)
  }, [])
  const me = db?.users.find((u) => u.id === session) ?? null
  const go = (r: string) => { location.hash = '#/' + r }
  const say = (text: string, err = false) => {
    const id = uid()
    setToasts((t) => [...t.filter((x) => x.text !== text).slice(-2), { id, text, err }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3400)
  }
  const update = (fn: (d: DB) => DB) => setDb((d) => (d ? fn(structuredClone(d)) : d))
  const needLogin = () => { say('Masuk dulu untuk melanjutkan.', true); go('masuk') }
  if (!db) return <div className="boot">Memuat RuangMateri…</div>
  const ctx: Ctx = { db, me, update, go, say, needLogin }
  const parts = route.split('?')[0].split('/')
  const unread = me ? db.notifications.filter((n) => n.userId === me.id && !n.read).length : 0
  const isAuth = ['masuk', 'daftar', 'lupa'].includes(parts[0])
  let view: React.ReactNode
  if (parts[0] === 'post' && parts[1]) view = <Detail {...ctx} id={parts[1]} />
  else if (parts[0] === 'matkul') view = <Courses {...ctx} />
  else if (parts[0] === 'matkul-detail' && parts[1]) view = <Feed {...ctx} fixedCourse={parts[1]} loading={loading} />
  else if (parts[0] === 'cari') view = <SearchPage {...ctx} initialQ={decodeURIComponent(route.split('q=')[1] ?? '')} />
  else if (parts[0] === 'kelas') view = <Classes {...ctx} />
  else if (parts[0] === 'kelas-detail' && parts[1]) view = <ClassDetail {...ctx} id={parts[1]} />
  else if (parts[0] === 'buka-kelas') view = me ? <OpenClass {...ctx} me={me} /> : <Auth db={db} update={update} setSession={setSession} go={go} say={say} />
  else if (parts[0] === 'notifikasi') view = <Notifications {...ctx} />
  else if (parts[0] === 'tersimpan') view = <Bookmarks {...ctx} loading={loading} />
  else if (parts[0] === 'tentang') view = <About go={go} />
  else if (parts[0] === 'aturan') view = <Rules />
  else if (parts[0] === 'baru') view = me ? <PostForm {...ctx} me={me} /> : <Auth db={db} update={update} setSession={setSession} go={go} say={say} />
  else if (parts[0] === 'edit' && parts[1]) view = me ? <PostForm {...ctx} me={me} editId={parts[1]} /> : <Auth db={db} update={update} setSession={setSession} go={go} say={say} />
  else if (parts[0] === 'masuk' || parts[0] === 'daftar') view = <Auth db={db} update={update} setSession={setSession} go={go} say={say} initial={parts[0]} />
  else if (parts[0] === 'lupa') view = <Forgot db={db} update={update} go={go} say={say} />
  else if (parts[0] === 'moderasi') view = <Moderation {...ctx} />
  else if (parts[0] === 'profil' && parts[1]) view = <Profile {...ctx} username={parts[1]} />
  else view = <Feed {...ctx} loading={loading} />

  const navItems: [string, string, string][] = [
    ['', '⌂', 'Beranda'], ['matkul', '▦', 'Mata Kuliah'], ['kelas', '🎓', 'Kelas'],
    ['tersimpan', '🔖', 'Tersimpan'], ['notifikasi', '🔔', 'Notifikasi'],
    ['tentang', '◎', 'Tentang & SDG 4'], ['aturan', '§', 'Aturan'],
    ...(me && me.role !== 'user' ? [['moderasi', '🛡', 'Moderasi & Admin'] as [string, string, string]] : []),
  ]
  const followedCourses = me ? COURSES.filter((c) => db.courseFollows[c.code]?.includes(me.id)) : []
  const sidebar = (
    <>
      {navItems.map(([r, icon, label]) => (
        <button key={r} className={route.split('?')[0] === r ? 'nav-item active' : 'nav-item'} onClick={() => go(r)}>
          <span className="nav-ico">{icon}</span>{label}
          {r === 'notifikasi' && unread > 0 && <span className="badge b-baru" style={{ marginLeft: 'auto' }}>{unread}</span>}
        </button>
      ))}
      <button className="nav-item" onClick={() => (me ? go('baru') : needLogin())}><span className="nav-ico">＋</span>Buat Postingan</button>
      <button className="nav-item" onClick={() => (me ? go('buka-kelas') : needLogin())}><span className="nav-ico">🎓</span>Buka Kelas</button>
      {followedCourses.length > 0 && <>
        <div className="nav-section">Mata kuliah diikuti</div>
        {followedCourses.map((c) => (
          <button key={c.code} className="nav-item" onClick={() => go('matkul-detail/' + c.code)}>
            <span className="nav-ico">r/</span><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{courseSlug(c.code)}</span>
          </button>
        ))}
      </>}
      <div className="nav-section">Kategori</div>
      {CATEGORIES.map((c) => (
        <button key={c} className="nav-item" onClick={() => go('cari?q=&kat=' + encodeURIComponent(c))}><span className="nav-ico">#</span>{c}</button>
      ))}
      <div className="side-note"><b>SDG 4 · Quality Education</b>
        <p>Sharing information &amp; knowledge hub mahasiswa dan alumni Binusian lintas angkatan. Komunitas tidak resmi, bukan situs resmi BINUS University.</p></div>
    </>
  )
  const trending = db.posts.filter((p) => isApproved(p) && !p.hidden)
    .sort((a, b) => (db.votes[b.id]?.length ?? 0) - (db.votes[a.id]?.length ?? 0)).slice(0, 4)
  const helpers = db.users.map((u) => ({ u, n: db.comments.filter((c) => c.authorId === u.id).length + db.posts.filter((p) => p.bestAnswerId && db.comments.find((c) => c.id === p.bestAnswerId)?.authorId === u.id).length * 3 }))
    .filter((x) => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 4)
  return (
    <div className="shell">
      <header className="topbar"><div className="topbar-inner">
        <div className="top-left">
          <button className="icon-btn hamburger" aria-label="Menu" onClick={() => setDrawer(true)}>☰</button>
          <button className="brand" onClick={() => go('')}>
            <span className="logo">R</span>
            <span><span className="brand-name">Ruang<b>Materi</b></span><small>Knowledge Hub Binusian</small></span>
          </button>
        </div>
        <form className="top-search" onSubmit={(e) => { e.preventDefault(); go('cari?q=' + encodeURIComponent(topQ)) }}>
          <span aria-hidden="true">⌕</span>
          <input value={topQ} onChange={(e) => setTopQ(e.target.value)} placeholder="Cari pertanyaan, materi, mata kuliah, orang…" aria-label="Cari" />
          <span className="kbd-hint hide-mobile">Enter</span>
        </form>
        <div className="top-actions">
          <button className="icon-btn" aria-label="Ganti tema" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? '☀' : '☾'}</button>
          {me && <button className="icon-btn" aria-label="Notifikasi" onClick={() => go('notifikasi')}>🔔{unread > 0 && <span className="bell-badge">{unread}</span>}</button>}
          <button className="btn primary hide-mobile" onClick={() => (me ? go('baru') : needLogin())}>＋ Buat Postingan</button>
          {me ? <>
            <button className="avatar" title={'u/' + me.username} onClick={() => go('profil/' + me.username)}>{me.name.slice(0, 2).toUpperCase()}</button>
            <button className="btn ghost hide-mobile" onClick={() => { setSession(null); localStorage.removeItem(KEY + '-session'); say('Sudah keluar. Sampai jumpa!'); go('') }}>Keluar</button>
          </> : <button className="btn primary" onClick={() => go('masuk')}>Masuk</button>}
        </div>
      </div></header>
      {isAuth ? <main className="center-col" style={{ padding: '1rem' }}>{view}</main> : (
        <div className="layout-frame">
          <aside className="left-col"><div className="sticky-rail">{sidebar}</div></aside>
          <div className="workspace">
            <main className="center-col" key={route}>{view}
              <p className="footer-note">RuangMateri · Knowledge Hub for Binusian · SDG 4 Quality Education<br />Komunitas tidak resmi. Prototipe: data tersimpan di browser ini.</p>
            </main>
            <aside className="right-col"><div className="right-rail">
              <section className="widget">
                <div className="about-hero">RuangMateri</div>
                <h3>Tentang komunitas</h3>
                <p className="muted small" style={{ margin: 0 }}>Bertanya saat tidak paham, dibantu alumni, Binusian, dan sesama mahasiswa. Materi praktis lintas angkatan, menjembatani teori ke industri.</p>
                <p className="small" style={{ margin: '.7rem 0' }}><b>{db.users.length}</b> anggota · <b>{db.posts.filter((p) => isApproved(p)).length}</b> postingan · <b>{db.classes.length}</b> kelas</p>
                <button className="btn primary big" onClick={() => (me ? go('baru') : needLogin())}>Tanya / Bagikan Materi</button>
              </section>
              <section className="widget"><h3>🔥 Sedang ramai</h3>
                {trending.map((p) => <button key={p.id} className="rail-row" onClick={() => go('post/' + p.id)}>
                  <span>{p.title.replace('[Contoh] ', '')}<small>r/{courseSlug(p.course)} · {db.votes[p.id]?.length ?? 0} dukungan</small></span></button>)}
              </section>
              <section className="widget"><h3>🏅 Penjawab teratas</h3>
                {helpers.map(({ u, n }) => <button key={u.id} className="rail-row" onClick={() => go('profil/' + u.username)}>
                  <span>u/{u.username}{u.trusted ? ' ✓' : ''}<small>{u.kind}{u.level ? ' · ' + u.level : ''}</small></span><b>{n}</b></button>)}
              </section>
              <section className="widget"><h3>🎓 Kelas terbuka</h3>
                {db.classes.slice(0, 3).map((k) => <button key={k.id} className="rail-row" onClick={() => go('kelas-detail/' + k.id)}>
                  <span>{k.name.replace('[Contoh] ', '')}<small>{k.schedule} · {rupiah(k.price)}</small></span></button>)}
                <button className="link-btn" onClick={() => go('kelas')}>Lihat semua kelas →</button>
              </section>
              <section className="widget"><h3>Aturan singkat</h3>
                <ul className="rules"><li>Diskusi dan arah belajar boleh, jawaban tugas jadi tidak.</li>
                <li>Jangan unggah materi bajakan atau data pribadi.</li><li>Sebut sumber ringkasan buatanmu.</li>
                <li>Tandai jawaban terbaik yang membantumu.</li><li>Sopan ke sesama Binusian.</li></ul>
              </section>
            </div></aside>
          </div>
        </div>
      )}
      {drawer && <div className="drawer-backdrop" onClick={() => setDrawer(false)}>
        <div className="drawer" onClick={(e) => e.stopPropagation()}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '.3rem .4rem .7rem' }}>
            <b>RuangMateri</b><button className="icon-btn" aria-label="Tutup menu" onClick={() => setDrawer(false)}>✕</button>
          </div>
          {sidebar}
        </div>
      </div>}
      <nav className="bottom-nav">
        <button className={route === '' ? 'active' : ''} onClick={() => go('')}>⌂<small>Beranda</small></button>
        <button className={parts[0] === 'matkul' ? 'active' : ''} onClick={() => go('matkul')}>▦<small>Matkul</small></button>
        <button className="fab" aria-label="Buat postingan" onClick={() => (me ? go('baru') : needLogin())}>＋</button>
        <button className={parts[0] === 'kelas' ? 'active' : ''} onClick={() => go('kelas')}>🎓<small>Kelas</small></button>
        <button className={parts[0] === 'profil' ? 'active' : ''} onClick={() => (me ? go('profil/' + me.username) : go('masuk'))}>◎<small>{me ? 'Profil' : 'Masuk'}</small></button>
      </nav>
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={t.err ? 'toast err' : 'toast'} role="status"><span>{t.text}</span>
          <button aria-label="Tutup" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}>✕</button></div>)}
      </div>
    </div>
  )
}

function ShareMenu({ post, ctx }: { post: Post; ctx: Ctx }) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState({ top: 0, left: 0 })
  const btnRef = useRef<HTMLButtonElement>(null)
  const url = location.origin + location.pathname + '#/post/' + post.id
  const toggle = () => {
    const r = btnRef.current?.getBoundingClientRect()
    if (r) {
      const flip = r.bottom + 260 > innerHeight
      setPos({ top: flip ? Math.max(8, r.top - 252) : r.bottom + 6, left: Math.min(r.left, innerWidth - 226) })
    }
    setOpen((o) => !o)
  }
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('.share-menu') && e.target !== btnRef.current) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btnRef.current?.focus() } }
    const reposition = () => setOpen(false)
    addEventListener('mousedown', close); addEventListener('keydown', esc)
    addEventListener('scroll', reposition, true); addEventListener('resize', reposition)
    return () => { removeEventListener('mousedown', close); removeEventListener('keydown', esc); removeEventListener('scroll', reposition, true); removeEventListener('resize', reposition) }
  }, [open])
  const copy = async () => { try { await navigator.clipboard.writeText(url); ctx.say('Tautan disalin.') } catch { ctx.say(url) } setOpen(false) }
  const ext = (base: string) => { open_(base + encodeURIComponent(url) + '&text=' + encodeURIComponent(post.title)); setOpen(false) }
  const open_ = (u: string) => window.open(u, '_blank', 'noopener')
  return <>
    <button ref={btnRef} className="foot-btn" aria-haspopup="menu" aria-expanded={open} onClick={toggle}>↗ Bagikan</button>
    {open && createPortal(
      <div className="share-menu" role="menu" style={{ top: pos.top, left: pos.left }}>
        <button onClick={copy}>🔗 Salin tautan</button>
        <button onClick={() => ext('https://wa.me/?text=')}>💬 WhatsApp</button>
        <button onClick={() => ext('https://twitter.com/intent/tweet?url=')}>𝕏 X</button>
        <button onClick={() => ext('https://www.facebook.com/sharer/sharer.php?u=')}>f Facebook</button>
        <button onClick={() => ext('https://t.me/share/url?url=')}>✈ Telegram</button>
      </div>, document.body)}
  </>
}

function PostCard({ p, ctx }: { p: Post; ctx: Ctx }) {
  const a = author(ctx.db, p.authorId)
  const up = ctx.db.votes[p.id]?.length ?? 0
  const down = ctx.db.downvotes[p.id]?.length ?? 0
  const myVote = ctx.me ? (ctx.db.votes[p.id]?.includes(ctx.me.id) ? 1 : ctx.db.downvotes[p.id]?.includes(ctx.me.id) ? -1 : 0) : 0
  const comments = ctx.db.comments.filter((c) => c.postId === p.id).length
  const saved = !!ctx.me && (ctx.db.bookmarks[ctx.me.id]?.includes(p.id) ?? false)
  const followingCourse = !!ctx.me && (ctx.db.courseFollows[p.course]?.includes(ctx.me.id) ?? false)
  const vote = (dir: 1 | -1) => {
    if (!ctx.me) return ctx.needLogin()
    if (p.authorId === ctx.me.id) return ctx.say('Tidak bisa memberi vote pada postingan sendiri. Cabut dukungan, edit, atau hapus saja.', true)
    ctx.update((d) => {
      const u = d.votes[p.id] ?? []; const dn = d.downvotes[p.id] ?? []
      d.votes[p.id] = dir === 1 && !u.includes(ctx.me!.id) ? [...u, ctx.me!.id] : u.filter((x) => x !== ctx.me!.id)
      d.downvotes[p.id] = dir === -1 && !dn.includes(ctx.me!.id) ? [...dn, ctx.me!.id] : dn.filter((x) => x !== ctx.me!.id)
      return d
    })
  }
  const toggleSave = () => {
    if (!ctx.me) return ctx.needLogin()
    ctx.update((d) => { const v = d.bookmarks[ctx.me!.id] ?? []; d.bookmarks[ctx.me!.id] = v.includes(p.id) ? v.filter((x) => x !== p.id) : [...v, p.id]; return d })
    ctx.say(saved ? 'Dihapus dari Tersimpan.' : 'Disimpan. Lihat di menu Tersimpan.')
  }
  const toggleCourse = () => {
    if (!ctx.me) return ctx.needLogin()
    ctx.update((d) => { const v = d.courseFollows[p.course] ?? []; d.courseFollows[p.course] = v.includes(ctx.me!.id) ? v.filter((x) => x !== ctx.me!.id) : [...v, ctx.me!.id]; return d })
    ctx.say(followingCourse ? 'Berhenti mengikuti r/' + courseSlug(p.course) : 'Mengikuti r/' + courseSlug(p.course) + '. Postingan baru akan memberi notifikasi.')
  }
  return (
    <article className="post-card">
      <div className="post-meta">
        <button className="course-chip" onClick={() => ctx.go('matkul-detail/' + p.course)}>
          <span className="mono-dot">r/</span>{courseSlug(p.course)}
        </button>
        <span>·</span><span>{ago(p.createdAt)}</span>
        {isQuestion(p) && (p.bestAnswerId
          ? <span className="badge b-terjawab">✓ Terjawab</span>
          : <span className="badge b-baru">Belum terjawab</span>)}
        <span className="badge">{p.category}</span>
        <span className="badge">{p.scope}</span>
        {p.seed && <span className="badge b-contoh">Contoh</span>}
        {p.status === 'pending' && <span className="badge b-pending">Menunggu moderasi</span>}
        {p.status === 'rejected' && <span className="badge b-hidden">Ditolak moderator</span>}
        {p.hidden && <span className="badge b-hidden">Disembunyikan</span>}
        {!followingCourse && <button className="join-btn" onClick={toggleCourse}>+ Ikuti</button>}
      </div>
      <div className="post-meta" style={{ marginTop: 2 }}>
        {a ? <button className="meta-author" onClick={() => ctx.go('profil/' + a.username)}>u/{a.username}</button> : <span>u/pengguna</span>}
        {a && <span className={a.kind === 'Alumni' ? 'badge alumni-badge' : 'badge'}>{a.kind}{a.level ? ' · ' + a.level : ''}</span>}
        {a?.trusted && <span className="trusted-badge">✓ Trusted</span>}
        <span>· Semester {p.semester}</span>
        {p.classId && <button className="badge b-kelas" onClick={() => ctx.go('kelas-detail/' + p.classId)}>🎓 {ctx.db.classes.find((k) => k.id === p.classId)?.name.replace('[Contoh] ', '') ?? 'Kelas'}</button>}
      </div>
      <h2 className="post-title"><button className="title-link" onClick={() => ctx.go('post/' + p.id)}>{p.title}</button></h2>
      <p className="excerpt">{p.body}</p>
      <div className="post-foot">
        <span className="vote-pill">
          <button className={myVote === 1 ? 'vote-btn active-up' : 'vote-btn'} onClick={() => vote(1)} aria-pressed={myVote === 1} aria-label="Dukung">▲</button>
          <span className="vote-score">{up - down}</span>
          <button className={myVote === -1 ? 'vote-btn active-down' : 'vote-btn'} onClick={() => vote(-1)} aria-pressed={myVote === -1} aria-label="Turunkan">▼</button>
        </span>
        <button className="foot-btn" onClick={() => ctx.go('post/' + p.id)}>💬 {comments} {isQuestion(p) ? 'Jawaban' : 'Komentar'}</button>
        <ShareMenu post={p} ctx={ctx} />
        <button className={saved ? 'foot-btn saved' : 'foot-btn'} onClick={toggleSave} aria-pressed={saved}>{saved ? '🔖 Tersimpan' : '🔖 Simpan'}</button>
      </div>
    </article>
  )
}
const SkeletonFeed = () => <>{[1, 2, 3].map((i) => (
  <div key={i} className="skeleton-card" aria-hidden="true">
    <div className="skeleton-block" style={{ width: '42%' }} />
    <div className="skeleton-block" style={{ width: '88%', height: 20 }} />
    <div className="skeleton-block" style={{ width: '96%' }} />
    <div className="skeleton-block" style={{ width: '60%' }} />
  </div>))}</>

function Feed({ fixedCourse, loading, ...ctx }: Ctx & { fixedCourse?: string; loading?: boolean }) {
  const [q, setQ] = useState(''); const [cat, setCat] = useState('Semua')
  const [course, setCourse] = useState(fixedCourse ?? 'Semua')
  const [sem, setSem] = useState('Semua'); const [sort, setSort] = useState('terbaru')
  const [scope, setScope] = useState('Semua'); const [onlyUnanswered, setOnlyUnanswered] = useState(false)
  useEffect(() => { if (fixedCourse) setCourse(fixedCourse) }, [fixedCourse])
  const posts = useMemo(() => {
    let list = ctx.db.posts.filter((p) => (isApproved(p) && !p.hidden) || (ctx.me && ctx.me.role !== 'user') || ctx.me?.id === p.authorId)
    if (q.trim()) { const s = q.toLowerCase(); list = list.filter((p) => (p.title + p.body + courseName(p.course) + p.tags.join(' ')).toLowerCase().includes(s)) }
    if (cat !== 'Semua') list = list.filter((p) => p.category === cat)
    if (course !== 'Semua') list = list.filter((p) => p.course === course)
    if (sem !== 'Semua') list = list.filter((p) => p.semester === Number(sem))
    if (scope !== 'Semua') list = list.filter((p) => p.scope === scope)
    if (onlyUnanswered) list = list.filter((p) => isQuestion(p) && !p.bestAnswerId)
    return [...list].sort((a, b) => sort === 'dukungan'
      ? ((ctx.db.votes[b.id]?.length ?? 0) - (ctx.db.downvotes[b.id]?.length ?? 0)) - ((ctx.db.votes[a.id]?.length ?? 0) - (ctx.db.downvotes[a.id]?.length ?? 0))
      : sort === 'diskusi'
        ? ctx.db.comments.filter((c) => c.postId === b.id).length - ctx.db.comments.filter((c) => c.postId === a.id).length
        : b.createdAt - a.createdAt)
  }, [ctx.db, q, cat, course, sem, sort, scope, onlyUnanswered, ctx.me])
  const following = !!ctx.me && !!fixedCourse && (ctx.db.courseFollows[fixedCourse]?.includes(ctx.me.id) ?? false)
  return (
    <>
      <section className="hero">
        <p className="eyebrow">{fixedCourse ? 'r/' + courseSlug(fixedCourse) : 'Knowledge Hub Binusian · SDG 4 Quality Education'}</p>
        <h1>{fixedCourse ? courseName(fixedCourse) : 'Tidak paham materi? Tanya di sini, dibantu Binusian.'}</h1>
        <p>{fixedCourse
          ? `${fixedCourse} · Semester ${COURSES.find((c) => c.code === fixedCourse)?.sem} · tanya jawab, ringkasan, dan diskusi mata kuliah ini.`
          : 'Forum tanya jawab dan kumpulan materi mahasiswa serta alumni Binusian lintas angkatan. Teori kuliah ketemu praktik industri, terbuka dan gampang dicari lagi.'}</p>
        {fixedCourse && ctx.me && <button className={following ? 'btn ghost' : 'btn primary'} onClick={() => {
          ctx.update((d) => { const v = d.courseFollows[fixedCourse] ?? []; d.courseFollows[fixedCourse] = v.includes(ctx.me!.id) ? v.filter((x) => x !== ctx.me!.id) : [...v, ctx.me!.id]; return d })
          ctx.say(following ? 'Berhenti mengikuti mata kuliah ini.' : 'Mengikuti mata kuliah ini. Postingan baru memberi notifikasi.')
        }}>{following ? 'Mengikuti ✓ · Berhenti' : '+ Ikuti Mata Kuliah'}</button>}
      </section>
      <div className="filters">
        <div className="chips">{['Semua', ...CATEGORIES].map((c) => <button key={c} className={cat === c ? 'chip active' : 'chip'} onClick={() => setCat(c)}>{c}</button>)}
          <button className={onlyUnanswered ? 'chip active' : 'chip'} onClick={() => setOnlyUnanswered(!onlyUnanswered)}>❓ Belum terjawab</button>
        </div>
        <div className="filter-row">
          <div className="search-box" style={{ flex: 1, minWidth: 200 }}><span>⌕</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Saring kata kunci di feed…" aria-label="Saring feed" /></div>
          <select value={course} onChange={(e) => setCourse(e.target.value)} aria-label="Filter mata kuliah"><option>Semua</option>{COURSES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select>
          <select value={sem} onChange={(e) => setSem(e.target.value)} aria-label="Filter semester"><option>Semua</option>{[1,2,3,4,5,6,7,8].map((s) => <option key={s} value={s}>Semester {s}</option>)}</select>
          <select value={scope} onChange={(e) => setScope(e.target.value)} aria-label="Filter lingkup"><option>Semua</option><option>Akademik</option><option>Non-akademik</option></select>
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Urutkan"><option value="terbaru">Terbaru</option><option value="dukungan">Skor tertinggi</option><option value="diskusi">Paling didiskusikan</option></select>
        </div>
      </div>
      {loading ? <SkeletonFeed />
        : posts.length ? posts.map((p) => <PostCard key={p.id} p={p} ctx={ctx} />)
        : <div className="card empty"><h3>Tidak ada postingan yang cocok</h3><p>Coba longgarkan filter, atau jadi yang pertama bertanya.</p>
          <button className="btn primary" onClick={() => (ctx.me ? ctx.go('baru') : ctx.needLogin())}>Buat Postingan</button></div>}
    </>
  )
}

function SearchPage({ initialQ, ...ctx }: Ctx & { initialQ: string }) {
  const params = new URLSearchParams(location.hash.split('?')[1] ?? '')
  const [q, setQ] = useState(initialQ)
  const [scopeTab, setScopeTab] = useState(params.get('jenis') ?? 'Semua')
  const [cat, setCat] = useState(params.get('kat') ?? 'Semua')
  const s = q.trim().toLowerCase()
  const posts = ctx.db.posts.filter((p) => isApproved(p) && !p.hidden
    && (cat === 'Semua' || p.category === cat)
    && (!s || (p.title + p.body + courseName(p.course) + p.tags.join(' ')).toLowerCase().includes(s)))
  const people = ctx.db.users.filter((u) => !s || (u.name + u.username + u.kind).toLowerCase().includes(s))
  const courses = COURSES.filter((c) => !s || (c.name + c.code).toLowerCase().includes(s))
  const classes = ctx.db.classes.filter((k) => !s || (k.name + k.desc + courseName(k.course)).toLowerCase().includes(s))
  return (
    <>
      <section className="hero"><p className="eyebrow">Pencarian</p><h1>Cari di RuangMateri</h1>
        <div className="search-box"><span>⌕</span><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pertanyaan, materi, mata kuliah, kelas, orang…" aria-label="Cari" /></div>
      </section>
      <div className="filters"><div className="chips">
        {['Semua', 'Postingan', 'Kelas', 'Mata Kuliah', 'Profil'].map((t) => <button key={t} className={scopeTab === t ? 'chip active' : 'chip'} onClick={() => setScopeTab(t)}>{t}</button>)}
      </div>
      <div className="chips small">{['Semua', ...CATEGORIES].map((c) => <button key={c} className={cat === c ? 'chip active' : 'chip'} onClick={() => setCat(c)}>{c}</button>)}</div></div>
      {(scopeTab === 'Semua' || scopeTab === 'Postingan') && <>
        <h2 className="section-title">Postingan ({posts.length})</h2>
        {posts.length ? posts.map((p) => <PostCard key={p.id} p={p} ctx={ctx} />) : <div className="card empty">Tidak ada postingan cocok.</div>}
      </>}
      {(scopeTab === 'Semua' || scopeTab === 'Kelas') && <>
        <h2 className="section-title">Kelas ({classes.length})</h2>
        {classes.map((k) => <ClassCard key={k.id} k={k} ctx={ctx} />)}
        {!classes.length && <div className="card empty">Tidak ada kelas cocok.</div>}
      </>}
      {(scopeTab === 'Semua' || scopeTab === 'Mata Kuliah') && <>
        <h2 className="section-title">Mata Kuliah ({courses.length})</h2>
        <div className="course-grid">{courses.map((c) => <button key={c.code} className="course-card" onClick={() => ctx.go('matkul-detail/' + c.code)}>
          <small>{c.code} · Semester {c.sem}</small><h3>r/{courseSlug(c.code)}</h3><p>{ctx.db.posts.filter((p) => p.course === c.code && isApproved(p)).length} postingan</p></button>)}</div>
      </>}
      {(scopeTab === 'Semua' || scopeTab === 'Profil') && <>
        <h2 className="section-title">Profil ({people.length})</h2>
        {people.map((u) => <div key={u.id} className="card mod-row"><div><b>{u.name}{u.trusted && <span className="trusted-badge">✓ Trusted</span>}</b>
          <small>u/{u.username} · {u.kind}{u.level ? ' · ' + u.level : ''} · {followerCount(ctx.db, u.id)} follower</small></div>
          <button className="btn ghost" onClick={() => ctx.go('profil/' + u.username)}>Lihat Profil</button></div>)}
      </>}
    </>
  )
}

function Detail({ id, ...ctx }: Ctx & { id: string }) {
  const [body, setBody] = useState(''); const [reason, setReason] = useState('')
  const [replyTo, setReplyTo] = useState<string | undefined>(undefined)
  const p = ctx.db.posts.find((x) => x.id === id)
  if (!p) return <div className="card empty"><h3>Postingan tidak ditemukan</h3><button className="btn primary" onClick={() => ctx.go('')}>Kembali ke Beranda</button></div>
  if (!isApproved(p) && !(ctx.me && (ctx.me.role !== 'user' || ctx.me.id === p.authorId)))
    return <div className="card empty"><h3>{p.status === 'rejected' ? 'Postingan ditolak moderator' : 'Postingan menunggu moderasi'}</h3>
      <p>{p.status === 'rejected' ? 'Alasan: ' + (p.rejectReason || 'melanggar aturan forum') + '.' : 'Postingan pengguna biasa ditinjau moderator sebelum tampil.'}</p></div>
  if (p.hidden && !(ctx.me && (ctx.me.role !== 'user' || ctx.me.id === p.authorId)))
    return <div className="card empty"><h3>Postingan disembunyikan moderator</h3><p>Alasan: {p.hideReason || 'melanggar aturan forum'}.</p></div>
  const comments = ctx.db.comments.filter((c) => c.postId === id).sort((a, b) => a.createdAt - b.createdAt)
  const own = ctx.me?.id === p.authorId
  const send = () => {
    if (!ctx.me) return ctx.needLogin()
    if (body.trim().length < 2) return ctx.say('Komentar terlalu pendek.', true)
    ctx.update((d) => {
      d.comments.push({ id: uid(), postId: id, authorId: ctx.me!.id, body: body.trim(), createdAt: Date.now(), parentId: replyTo })
      if (p.authorId !== ctx.me!.id) notify(d, p.authorId, '💬', `u/${ctx.me!.username} ${isQuestion(p) ? 'menjawab pertanyaanmu' : 'berkomentar di postinganmu'}: ${p.title}`, 'post/' + id)
      return d
    })
    setBody(''); setReplyTo(undefined); ctx.say(isQuestion(p) ? 'Jawaban terkirim. Terima kasih sudah membantu.' : 'Komentar terkirim.')
  }
  const markBest = (commentId: string) => {
    ctx.update((d) => {
      const x = d.posts.find((y) => y.id === id)!
      const unmark = x.bestAnswerId === commentId
      x.bestAnswerId = unmark ? undefined : commentId
      const c = d.comments.find((y) => y.id === commentId)
      if (!unmark && c && c.authorId !== ctx.me!.id) notify(d, c.authorId, '🏅', 'Jawabanmu ditandai sebagai jawaban terbaik: ' + p.title, 'post/' + id)
      return d
    })
    ctx.say(p.bestAnswerId === commentId ? 'Tanda jawaban terbaik dicabut.' : 'Ditandai sebagai jawaban terbaik. Pertanyaan terjawab.')
  }
  const renderComment = (cm: Comment, depth: number): React.ReactNode => {
    const a = author(ctx.db, cm.authorId)
    const isBest = p.bestAnswerId === cm.id
    return (
      <div key={cm.id} className={isBest ? 'comment best' : 'comment'} style={{ marginLeft: Math.min(depth, 4) * 22 }}>
        <b>{a ? 'u/' + a.username : 'pengguna'}</b>{' '}
        {a && <span className={a.kind === 'Alumni' ? 'badge alumni-badge' : 'badge'}>{a.kind}</span>}{' '}
        {a?.trusted && <span className="trusted-badge">✓ Trusted</span>}{' '}
        {isBest && <span className="badge b-terjawab">🏅 Jawaban terbaik</span>}{' '}
        <small className="muted">{ago(cm.createdAt)}</small>
        <p>{cm.body}</p>
        <span className="comment-actions">
          <button className="link-btn" onClick={() => { if (!ctx.me) return ctx.needLogin(); setReplyTo(cm.id) }}>Balas</button>
          {own && isQuestion(p) && cm.authorId !== ctx.me?.id && (
            <button className="link-btn" onClick={() => markBest(cm.id)}>{isBest ? 'Cabut tanda terbaik' : '✓ Tandai jawaban terbaik'}</button>)}
          {(ctx.me?.id === cm.authorId || (ctx.me && ctx.me.role !== 'user')) &&
            <button className="link-danger" onClick={() => ctx.update((d) => {
              d.comments = d.comments.filter((x) => x.id !== cm.id && x.parentId !== cm.id)
              const x = d.posts.find((y) => y.id === id); if (x && x.bestAnswerId === cm.id) x.bestAnswerId = undefined
              return d
            })}>Hapus</button>}
        </span>
        {comments.filter((x) => x.parentId === cm.id).map((child) => renderComment(child, depth + 1))}
      </div>
    )
  }
  return (
    <>
      <button className="back" onClick={() => ctx.go('')}>← Beranda</button>
      <PostCard p={p} ctx={ctx} />
      <section className="card">
        <h3>{isQuestion(p) ? 'Pertanyaan' : 'Isi postingan'}</h3><p style={{ color: 'var(--secondary)' }}>{p.body}</p>
        {p.tags.length > 0 && <p className="tags">{p.tags.map((t) => <button key={t} onClick={() => ctx.go('cari?q=' + encodeURIComponent(t))}>#{t}</button>)}</p>}
        {p.editedAt && <small className="muted">Diedit {ago(p.editedAt)}</small>}
        <div className="actions">
          {own && <><button className="btn ghost" onClick={() => ctx.go('edit/' + p.id)}>Edit</button>
            <button className="btn danger" onClick={() => { if (confirm('Hapus postingan ini?')) { ctx.update((d) => { d.posts = d.posts.filter((x) => x.id !== id); d.comments = d.comments.filter((c) => c.postId !== id); return d }); ctx.say('Postingan dihapus.'); ctx.go('') } }}>Hapus</button></>}
          {ctx.me && ctx.me.role !== 'user' && !p.hidden && <span className="mod-inline">
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Alasan sembunyikan (min. 5 karakter)" />
            <button className="btn danger" onClick={() => {
              if (reason.trim().length < 5) return ctx.say('Alasan minimal 5 karakter.', true)
              ctx.update((d) => { const x = d.posts.find((y) => y.id === id)!; x.hidden = true; x.hideReason = reason.trim(); audit(d, ctx.me!.id, 'post_hidden', p.title, x.hideReason); return d })
              ctx.say('Postingan disembunyikan.')
            }}>Sembunyikan</button></span>}
          {ctx.me && ctx.me.role !== 'user' && p.hidden && <button className="btn primary" onClick={() => {
            ctx.update((d) => { const x = d.posts.find((y) => y.id === id)!; x.hidden = false; x.hideReason = undefined; audit(d, ctx.me!.id, 'post_unhidden', p.title); return d })
            ctx.say('Postingan ditampilkan lagi.')
          }}>Tampilkan lagi</button>}
        </div>
      </section>
      <section className="card">
        <h3>{isQuestion(p) ? `Jawaban (${comments.length})` : `Komentar (${comments.length})`}</h3>
        {isQuestion(p) && !p.bestAnswerId && <p className="muted small">Penanya bisa menandai satu jawaban sebagai jawaban terbaik. Alumni dan Trusted ditandai badge.</p>}
        {comments.filter((c) => !c.parentId).map((c) => renderComment(c, 0))}
        {!comments.length && <p className="muted">{isQuestion(p) ? 'Belum ada jawaban. Bantu jawab pertanyaan ini.' : 'Belum ada komentar. Buka diskusinya.'}</p>}
        {replyTo && <p className="muted">Membalas u/{author(ctx.db, comments.find((c) => c.id === replyTo)?.authorId ?? '')?.username}{' '}
          <button className="link-btn" onClick={() => setReplyTo(undefined)}>batal</button></p>}
        <div className="comment-box">
          <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3}
            placeholder={ctx.me ? (isQuestion(p) ? 'Tulis jawaban yang membantu, jelaskan alasannya…' : 'Tulis komentar yang membantu…') : 'Masuk untuk ikut diskusi'} />
          <button className="btn primary" onClick={send}>{isQuestion(p) ? 'Kirim Jawaban' : 'Kirim Komentar'}</button>
        </div>
      </section>
    </>
  )
}

function PostForm({ me, editId, ...ctx }: Ctx & { me: User; editId?: string }) {
  const existing = editId ? ctx.db.posts.find((p) => p.id === editId) : undefined
  const [title, setTitle] = useState(existing?.title ?? ''); const [body, setBody] = useState(existing?.body ?? '')
  const [course, setCourse] = useState(existing?.course ?? COURSES[0].code)
  const [category, setCategory] = useState<Category>(existing?.category ?? 'Tanya Jawab')
  const [semester, setSemester] = useState(existing?.semester ?? me.semester)
  const [scope, setScope] = useState<'Akademik' | 'Non-akademik'>(existing?.scope ?? 'Akademik')
  const [tags, setTags] = useState(existing?.tags.join(', ') ?? '')
  const [classId, setClassId] = useState(existing?.classId ?? new URLSearchParams(location.hash.split('?')[1] ?? '').get('kelas') ?? '')
  const [touched, setTouched] = useState(false)
  if (editId && (!existing || existing.authorId !== me.id)) return <div className="card empty"><h3>Tidak bisa mengedit postingan ini</h3></div>
  const submit = () => {
    setTouched(true)
    if (title.trim().length < 8) return ctx.say('Judul minimal 8 karakter.', true)
    if (body.trim().length < 20) return ctx.say('Isi minimal 20 karakter, jelaskan konteks dan yang sudah kamu coba.', true)
    const tagList = tags.split(',').map((t) => t.trim().toLowerCase().replace(/^#/, '')).filter(Boolean).slice(0, 5)
    if (existing) {
      ctx.update((d) => { const p = d.posts.find((x) => x.id === existing.id)!
        Object.assign(p, { title: title.trim(), body: body.trim(), course, category, semester, scope, tags: tagList, classId: classId || undefined, editedAt: Date.now(), status: autoApprove(me) ? 'approved' : 'pending' }); return d })
      ctx.say(autoApprove(me) ? 'Postingan diperbarui.' : 'Perubahan dikirim, menunggu tinjauan moderator.'); ctx.go('post/' + existing.id)
    } else {
      const id = uid()
      ctx.update((d) => {
        d.posts.unshift({ id, title: title.trim(), body: body.trim(), course, category, semester, scope, authorId: me.id, createdAt: Date.now(), tags: tagList, classId: classId || undefined, status: autoApprove(me) ? 'approved' : 'pending' })
        audit(d, me.id, autoApprove(me) ? 'post_published' : 'post_submitted_review', title.trim())
        if (autoApprove(me)) (d.courseFollows[course] ?? []).filter((uid2) => uid2 !== me.id)
          .forEach((uid2) => notify(d, uid2, '📚', `Postingan baru di r/${courseSlug(course)}: ${title.trim()}`, 'post/' + id))
        return d
      })
      ctx.say(autoApprove(me) ? 'Postingan diterbitkan.' : 'Postingan masuk antrean moderator dan tampil setelah disetujui.'); ctx.go('post/' + id)
    }
  }
  return (
    <section className="card form-card"><h1>{existing ? 'Edit Postingan' : 'Buat Postingan'}</h1>
      <p className="muted">Bertanya materi yang belum paham, bagikan ringkasan buatanmu, atau buka diskusi. Postingan pengguna biasa ditinjau moderator sebelum tampil; Trusted, alumni, moderator, dan admin langsung terbit. Jangan unggah materi bajakan atau jawaban tugas jadi.</p>
      <label>Judul<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Contoh: Kenapa normalisasi 2NF masih redundan?" />
        {touched && title.trim().length < 8 && <span className="hint err">Judul minimal 8 karakter.</span>}</label>
      <div className="grid2">
        <label>Mata kuliah<select value={course} onChange={(e) => setCourse(e.target.value)}>{COURSES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
        <label>Kategori<select value={category} onChange={(e) => setCategory(e.target.value as Category)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Lingkup<select value={scope} onChange={(e) => setScope(e.target.value as 'Akademik' | 'Non-akademik')}><option>Akademik</option><option>Non-akademik</option></select></label>
        <label>Semester<select value={semester} onChange={(e) => setSemester(Number(e.target.value))}>{[1,2,3,4,5,6,7,8].map((s) => <option key={s} value={s}>Semester {s}</option>)}</select></label>
        <label>Postingan di kelas (opsional)<select value={classId} onChange={(e) => setClassId(e.target.value)}><option value="">Forum umum</option>
          {ctx.db.classes.filter((k) => k.ownerId === me.id || ctx.db.classMembers[k.id]?.includes(me.id)).map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></label>
        <label>Tag (pisah koma)<input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="kuis, ringkasan" /></label>
      </div>
      <label>Isi<textarea rows={8} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Tulis konteks, yang sudah kamu coba, dan pertanyaan spesifikmu…" />
        <span className={body.trim().length >= 20 ? 'hint ok' : 'hint neutral'}>{body.trim().length}/20 karakter minimum</span></label>
      <button className="btn primary big" onClick={submit}>{existing ? 'Simpan Perubahan' : autoApprove(me) ? 'Terbitkan Postingan' : 'Kirim untuk Ditinjau Moderator'}</button>
    </section>
  )
}

function Courses(ctx: Ctx) {
  const [q, setQ] = useState('')
  const list = COURSES.filter((c) => (c.name + c.code).toLowerCase().includes(q.toLowerCase()))
  return (<>
    <section className="hero"><p className="eyebrow">Mata Kuliah</p><h1>Pilih ruang diskusimu</h1>
      <p>Setiap mata kuliah punya ruang tanya jawab sendiri. Ikuti untuk dapat notifikasi postingan baru.</p>
      <div className="search-box"><span>⌕</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama atau kode mata kuliah…" /></div></section>
    <div className="course-grid">{list.map((c) => {
      const n = ctx.db.posts.filter((p) => p.course === c.code && isApproved(p) && !p.hidden).length
      const un = ctx.db.posts.filter((p) => p.course === c.code && isQuestion(p) && !p.bestAnswerId && isApproved(p)).length
      const fol = ctx.db.courseFollows[c.code]?.length ?? 0
      return <button key={c.code} className="course-card" onClick={() => ctx.go('matkul-detail/' + c.code)}>
        <small>{c.code} · Semester {c.sem}</small><h3>r/{courseSlug(c.code)}</h3>
        <p>{c.name}</p><p>{n} postingan · {un} belum terjawab · {fol} pengikut</p></button>
    })}</div>
  </>)
}

function ClassCard({ k, ctx }: { k: Kelas; ctx: Ctx }) {
  const owner = author(ctx.db, k.ownerId)
  const members = ctx.db.classMembers[k.id]?.length ?? 0
  const booked = (ctx.db.bookings[k.id] ?? []).filter((b) => b.status !== 'batal').length
  return (
    <article className="class-card">
      <div className="post-meta">
        <button className="course-chip" onClick={() => ctx.go('matkul-detail/' + k.course)}><span className="mono-dot">r/</span>{courseSlug(k.course)}</button>
        <span className={k.price > 0 ? 'badge b-paid' : 'badge b-free'}>{k.price > 0 ? 'Berbayar' : 'Gratis'}</span>
        {k.seed && <span className="badge b-contoh">Contoh</span>}
        <span style={{ marginLeft: 'auto' }} className={k.price > 0 ? 'price paid' : 'price'}>{rupiah(k.price)}{k.price > 0 ? ' / kursi' : ''}</span>
      </div>
      <h3><button className="title-link" onClick={() => ctx.go('kelas-detail/' + k.id)}>{k.name}</button></h3>
      <p className="excerpt">{k.desc}</p>
      <div className="post-meta">
        <span>🎓 {owner ? 'u/' + owner.username : 'pengajar'}{owner?.trusted ? ' ✓ Trusted' : ''}{owner?.kind === 'Alumni' ? ' · Alumni' : ''}</span>
        <span>· 🗓 {k.schedule}</span><span>· 👥 {members} anggota</span><span>· 🎟 {booked}/{k.capacity} kursi terbooking</span>
      </div>
      <div className="bar" style={{ marginTop: '.6rem' }}><i style={{ width: Math.min(100, booked / Math.max(1, k.capacity) * 100) + '%' }} /></div>
    </article>
  )
}

function Classes(ctx: Ctx) {
  const [filter, setFilter] = useState('Semua')
  const list = ctx.db.classes.filter((k) => filter === 'Semua' || (filter === 'Gratis' ? k.price === 0 : k.price > 0))
  return (<>
    <section className="hero"><p className="eyebrow">Kelas</p><h1>Kelas dari Binusian dan alumni</h1>
      <p>Pengguna Trusted atau yang follower-nya mencapai {CLASS_FOLLOWER_THRESHOLD} bisa membuka kelas, gratis atau berbayar. Booking kursi di sini, pembayaran kelas berbayar dilakukan manual di luar platform ke pengajar.</p>
      <button className="btn primary" onClick={() => (ctx.me ? ctx.go('buka-kelas') : ctx.needLogin())}>🎓 Buka Kelas</button>
    </section>
    <div className="filters"><div className="chips">
      {['Semua', 'Gratis', 'Berbayar'].map((f) => <button key={f} className={filter === f ? 'chip active' : 'chip'} onClick={() => setFilter(f)}>{f}</button>)}
    </div></div>
    {list.length ? list.map((k) => <ClassCard key={k.id} k={k} ctx={ctx} />) : <div className="card empty">Belum ada kelas pada filter ini.</div>}
  </>)
}

function OpenClass({ me, ...ctx }: Ctx & { me: User }) {
  const [name, setName] = useState(''); const [desc, setDesc] = useState('')
  const [course, setCourse] = useState(COURSES[0].code); const [schedule, setSchedule] = useState('')
  const [capacity, setCapacity] = useState(30); const [price, setPrice] = useState(0)
  const followers = followerCount(ctx.db, me.id)
  const eligible = canOpenClass(ctx.db, me)
  if (!eligible) return (
    <section className="card form-card"><h1>Buka Kelas</h1>
      <p className="muted">Kelas hanya bisa dibuka pengguna <b>Trusted</b> atau yang follower-nya mencapai <b>{CLASS_FOLLOWER_THRESHOLD}</b>, supaya pengajarnya terbukti membantu komunitas.</p>
      <p>Progresmu: <b>{followers}/{CLASS_FOLLOWER_THRESHOLD} follower</b>{me.trusted ? ' · ✓ Trusted' : ' · belum Trusted'}</p>
      <div className="bar progress"><i style={{ width: Math.min(100, followers / CLASS_FOLLOWER_THRESHOLD * 100) + '%' }} /></div>
      <p className="muted small" style={{ marginTop: '.8rem' }}>Cara cepat: jawab pertanyaan, bagikan ringkasan materi, dan tandai jawaban terbaikmu. Admin bisa memberi badge Trusted ke penjawab aktif.</p>
      <button className="btn primary" onClick={() => ctx.go('')}>Jawab Pertanyaan Dulu</button>
    </section>
  )
  const submit = () => {
    if (name.trim().length < 5) return ctx.say('Nama kelas minimal 5 karakter.', true)
    if (desc.trim().length < 20) return ctx.say('Deskripsi kelas minimal 20 karakter.', true)
    if (schedule.trim().length < 5) return ctx.say('Jadwal kelas belum diisi.', true)
    if (capacity < 1 || capacity > 500) return ctx.say('Kapasitas 1-500 kursi.', true)
    if (price < 0) return ctx.say('Harga tidak boleh negatif.', true)
    const id = uid()
    ctx.update((d) => {
      d.classes.unshift({ id, name: name.trim(), desc: desc.trim(), course, ownerId: me.id, createdAt: Date.now(), schedule: schedule.trim(), capacity, price, materials: [] })
      d.classMembers[id] = [me.id]; d.bookings[id] = []
      audit(d, me.id, 'class_opened', name.trim(), price > 0 ? rupiah(price) : 'Gratis')
      return d
    })
    ctx.say('Kelas dibuka. Bagikan tautannya ke temanmu.'); ctx.go('kelas-detail/' + id)
  }
  return (
    <section className="card form-card"><h1>Buka Kelas</h1>
      <p className="muted">Kamu memenuhi syarat{me.trusted ? ' lewat badge Trusted' : followers >= CLASS_FOLLOWER_THRESHOLD ? ` lewat ${followers} follower` : ' lewat role moderator/admin'}. Kelas bisa gratis atau berbayar; pembayaran manual di luar platform.</p>
      <label>Nama kelas<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Contoh: Kelas Bedah Algoritma" /></label>
      <div className="grid2">
        <label>Mata kuliah<select value={course} onChange={(e) => setCourse(e.target.value)}>{COURSES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
        <label>Jadwal<input value={schedule} onChange={(e) => setSchedule(e.target.value)} placeholder="Sabtu 10.00-11.30 WIB" /></label>
        <label>Kapasitas kursi<input type="number" min={1} max={500} value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} /></label>
        <label>Harga per kursi (Rp, 0 = gratis)<input type="number" min={0} step={5000} value={price} onChange={(e) => setPrice(Number(e.target.value))} />
          <span className="hint neutral">{price > 0 ? rupiah(price) + ' · peserta booking lalu bayar manual ke kamu' : 'Gratis untuk semua peserta'}</span></label>
      </div>
      <label>Deskripsi<textarea rows={5} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Materi apa, untuk siapa, hasil akhirnya apa…" /></label>
      <button className="btn primary big" onClick={submit}>Buka Kelas Sekarang</button>
    </section>
  )
}

function ClassDetail({ id, ...ctx }: Ctx & { id: string }) {
  const [material, setMaterial] = useState('')
  const k = ctx.db.classes.find((x) => x.id === id)
  if (!k) return <div className="card empty"><h3>Kelas tidak ditemukan</h3></div>
  const owner = author(ctx.db, k.ownerId)
  const members = ctx.db.classMembers[k.id] ?? []
  const bookings = ctx.db.bookings[k.id] ?? []
  const activeBookings = bookings.filter((b) => b.status !== 'batal')
  const myBooking = ctx.me ? bookings.find((b) => b.userId === ctx.me!.id && b.status !== 'batal') : undefined
  const isMember = !!ctx.me && members.includes(ctx.me.id)
  const isOwner = ctx.me?.id === k.ownerId
  const full = activeBookings.length >= k.capacity
  const posts = ctx.db.posts.filter((p) => p.classId === k.id && isApproved(p) && !p.hidden)
  const book = () => {
    if (!ctx.me) return ctx.needLogin()
    if (full) return ctx.say('Kursi kelas sudah penuh.', true)
    ctx.update((d) => {
      d.bookings[k.id] = [...(d.bookings[k.id] ?? []).filter((b) => b.userId !== ctx.me!.id),
        { userId: ctx.me!.id, status: k.price > 0 ? 'menunggu-pembayaran' : 'terdaftar', createdAt: Date.now() }]
      if (!d.classMembers[k.id]?.includes(ctx.me!.id)) d.classMembers[k.id] = [...(d.classMembers[k.id] ?? []), ctx.me!.id]
      notify(d, k.ownerId, '🎟', `u/${ctx.me!.username} mem-booking kursi kelas ${k.name}`, 'kelas-detail/' + k.id)
      return d
    })
    ctx.say(k.price > 0
      ? `Kursi terbooking. Selesaikan pembayaran ${rupiah(k.price)} manual ke pengajar di luar platform, lalu pengajar menandai lunas.`
      : 'Kursi terbooking. Sampai jumpa di kelas!')
  }
  const cancel = () => {
    ctx.update((d) => {
      d.bookings[k.id] = (d.bookings[k.id] ?? []).map((b) => b.userId === ctx.me!.id ? { ...b, status: 'batal' as const } : b)
      return d
    })
    ctx.say('Booking dibatalkan, kursi dilepas.')
  }
  const setPaid = (userId: string) => {
    ctx.update((d) => {
      d.bookings[k.id] = (d.bookings[k.id] ?? []).map((b) => b.userId === userId ? { ...b, status: 'lunas' as const } : b)
      notify(d, userId, '✅', 'Pembayaran kelas ' + k.name + ' ditandai lunas oleh pengajar.', 'kelas-detail/' + k.id)
      return d
    })
    ctx.say('Peserta ditandai lunas.')
  }
  return (<>
    <button className="back" onClick={() => ctx.go('kelas')}>← Semua Kelas</button>
    <ClassCard k={k} ctx={ctx} />
    <section className="card">
      <h3>Tentang kelas</h3><p style={{ color: 'var(--secondary)' }}>{k.desc}</p>
      <p className="small muted">Pengajar: {owner ? 'u/' + owner.username : '-'}{owner?.trusted ? ' ✓ Trusted' : ''}{owner?.kind === 'Alumni' ? ' · Alumni praktisi' : ''}
        {' '}· Jadwal: {k.schedule} · Kapasitas: {k.capacity} kursi · Harga: <b>{rupiah(k.price)}</b>{k.price > 0 ? ' (bayar manual di luar platform)' : ''}</p>
      <div className="actions">
        {isOwner ? <span className="badge b-kelas">Kelasmu</span>
          : myBooking ? <>
              <span className={myBooking.status === 'lunas' || myBooking.status === 'terdaftar' ? 'badge b-terjawab' : 'badge b-pending'}>
                {myBooking.status === 'lunas' ? '✓ Lunas' : myBooking.status === 'terdaftar' ? '✓ Terdaftar' : '⏳ Menunggu pembayaran manual'}</span>
              <button className="btn ghost" onClick={cancel}>Batalkan Booking</button></>
          : <button className="btn primary" disabled={full} onClick={book}>{full ? 'Kursi Penuh' : k.price > 0 ? `Booking Kursi · ${rupiah(k.price)}` : 'Booking Kursi Gratis'}</button>}
        {(isMember || isOwner) && <button className="btn ghost" onClick={() => ctx.go('baru?kelas=' + k.id)}>＋ Posting di Kelas</button>}
      </div>
    </section>
    <section className="card"><h3>Materi kelas ({k.materials.length})</h3>
      {k.materials.length ? <ul className="rules">{k.materials.map((m, i) => <li key={i}>{m}</li>)}</ul>
        : <p className="muted">Belum ada materi tertulis. Materi dibagikan pengajar saat kelas berjalan.</p>}
      {isOwner && <div className="mod-inline" style={{ marginTop: '.7rem' }}>
        <input value={material} onChange={(e) => setMaterial(e.target.value)} placeholder="Judul materi / tautan ringkasan" style={{ flex: 1, minWidth: 200 }} />
        <button className="btn primary" onClick={() => {
          if (material.trim().length < 3) return ctx.say('Judul materi terlalu pendek.', true)
          ctx.update((d) => { d.classes.find((x) => x.id === k.id)!.materials.push(material.trim()); return d })
          setMaterial(''); ctx.say('Materi ditambahkan.')
        }}>Tambah Materi</button></div>}
    </section>
    <section className="card"><h3>Peserta ({activeBookings.length}/{k.capacity} kursi)</h3>
      {activeBookings.length ? activeBookings.map((b) => { const u = author(ctx.db, b.userId); return (
        <div key={b.userId} className="mod-row" style={{ padding: '.45rem 0', borderTop: '1px solid var(--border)' }}>
          <div><b>{u ? 'u/' + u.username : 'pengguna'}</b><small>{u?.kind} · booking {ago(b.createdAt)}</small></div>
          <span className="mod-inline">
            <span className={b.status === 'menunggu-pembayaran' ? 'badge b-pending' : 'badge b-terjawab'}>{b.status}</span>
            {isOwner && b.status === 'menunggu-pembayaran' && <button className="btn primary" onClick={() => setPaid(b.userId)}>Tandai Lunas</button>}
          </span>
        </div>) }) : <p className="muted">Belum ada peserta. Jadi yang pertama booking.</p>}
    </section>
    <h2 className="section-title">Diskusi kelas ({posts.length})</h2>
    {posts.length ? posts.map((p) => <PostCard key={p.id} p={p} ctx={ctx} />)
      : <div className="card empty">Belum ada diskusi di kelas ini.</div>}
  </>)
}

function Profile({ username, ...ctx }: Ctx & { username: string }) {
  const u = ctx.db.users.find((x) => x.username === username)
  if (!u) return <div className="card empty"><h3>Profil tidak ditemukan</h3></div>
  const posts = ctx.db.posts.filter((p) => p.authorId === u.id && (!p.hidden || ctx.me?.id === u.id) && (isApproved(p) || ctx.me?.id === u.id))
  const answers = ctx.db.comments.filter((c) => c.authorId === u.id)
  const best = ctx.db.posts.filter((p) => p.bestAnswerId && ctx.db.comments.find((c) => c.id === p.bestAnswerId)?.authorId === u.id).length
  const followers = followerCount(ctx.db, u.id)
  const following = Object.values(ctx.db.follows).filter((v) => v.includes(u.id)).length
  const isFollowing = !!ctx.me && (ctx.db.follows[u.id]?.includes(ctx.me.id) ?? false)
  const myClasses = ctx.db.classes.filter((k) => k.ownerId === u.id)
  const toggleFollow = () => {
    if (!ctx.me) return ctx.needLogin()
    ctx.update((d) => {
      const v = d.follows[u.id] ?? []
      d.follows[u.id] = v.includes(ctx.me!.id) ? v.filter((x) => x !== ctx.me!.id) : [...v, ctx.me!.id]
      if (!v.includes(ctx.me!.id)) notify(d, u.id, '👥', `u/${ctx.me!.username} mulai mengikutimu.`, 'profil/' + ctx.me!.username)
      return d
    })
    ctx.say(isFollowing ? 'Berhenti mengikuti u/' + u.username : 'Mengikuti u/' + u.username + '. Postingan barunya memberi notifikasi.')
  }
  return (<>
    <div className="banner" aria-hidden="true" />
    <section className="card profile-head" style={{ paddingTop: '3.2rem' }}>
      <span className="avatar big-avatar">{u.name.slice(0, 2).toUpperCase()}</span>
      <div style={{ flex: 1, minWidth: 220 }}>
        <h1>{u.name}{u.trusted && <span className="trusted-badge">✓ Trusted</span>}</h1>
        <p>u/{u.username} · {u.kind}{u.level ? ' · ' + u.level : ''} · Semester {u.semester} · {u.role === 'user' ? 'Warga' : u.role}{u.adminVerified ? ' · ✓ Terverifikasi admin' : ''}</p>
        <p><b>{followers}</b> follower · <b>{following}</b> mengikuti · <b>{answers.length}</b> jawaban/komentar · <b>{best}</b> jawaban terbaik 🏅</p>
        {ctx.me?.id !== u.id && <button className={isFollowing ? 'btn ghost' : 'btn primary'} onClick={toggleFollow}>{isFollowing ? 'Mengikuti ✓' : 'Ikuti'}</button>}
      </div>
    </section>
    <section className="card"><h3>Syarat Buka Kelas</h3>
      {canOpenClass(ctx.db, u)
        ? <p className="muted">✓ Memenuhi syarat{u.trusted ? ' lewat badge Trusted' : followers >= CLASS_FOLLOWER_THRESHOLD ? ` lewat ${followers} follower` : ' lewat role moderator/admin'}. Bisa membuka kelas gratis atau berbayar.</p>
        : <><p className="muted">Butuh badge Trusted dari admin <b>atau</b> {CLASS_FOLLOWER_THRESHOLD} follower. Progres: {followers}/{CLASS_FOLLOWER_THRESHOLD} follower.</p>
          <div className="bar"><i style={{ width: Math.min(100, followers / CLASS_FOLLOWER_THRESHOLD * 100) + '%' }} /></div></>}
      {ctx.me?.id === u.id && <button className="btn primary" style={{ marginTop: 12 }} onClick={() => ctx.go('buka-kelas')}>🎓 Buka Kelas</button>}
    </section>
    {myClasses.length > 0 && <><h2 className="section-title">Kelas yang dibuka ({myClasses.length})</h2>
      {myClasses.map((k) => <ClassCard key={k.id} k={k} ctx={ctx} />)}</>}
    <h2 className="section-title">Postingan ({posts.length})</h2>
    {posts.length ? posts.map((p) => <PostCard key={p.id} p={p} ctx={ctx} />) : <div className="card empty">Belum ada postingan.</div>}
  </>)
}

function Notifications(ctx: Ctx) {
  if (!ctx.me) return <div className="card empty"><h3>Masuk untuk melihat notifikasi</h3>
    <button className="btn primary" onClick={() => ctx.go('masuk')}>Masuk</button></div>
  const list = ctx.db.notifications.filter((n) => n.userId === ctx.me!.id)
  const open = (n: Notif) => {
    ctx.update((d) => { const x = d.notifications.find((y) => y.id === n.id); if (x) x.read = true; return d })
    ctx.go(n.route)
  }
  return (<>
    <section className="hero"><p className="eyebrow">Notifikasi</p><h1>Kabar untukmu</h1>
      <p>Jawaban baru, jawaban terbaik, follower, booking kelas, dan postingan mata kuliah yang kamu ikuti.</p>
      {list.some((n) => !n.read) && <button className="btn ghost" onClick={() => ctx.update((d) => {
        d.notifications.forEach((n) => { if (n.userId === ctx.me!.id) n.read = true }); return d
      })}>Tandai semua dibaca</button>}
    </section>
    <section className="card">
      {list.length ? list.map((n) => (
        <button key={n.id} className={n.read ? 'notif-row' : 'notif-row unread'} onClick={() => open(n)}>
          <span className="notif-ico">{n.icon}</span>
          <span style={{ flex: 1 }}>{n.text}<small className="muted" style={{ display: 'block' }}>{ago(n.createdAt)}</small></span>
          {!n.read && <span className="badge b-baru">Baru</span>}
        </button>)) : <p className="muted">Belum ada notifikasi. Ikuti mata kuliah dan pengguna biar kabarnya masuk ke sini.</p>}
    </section>
  </>)
}

function Bookmarks({ loading, ...ctx }: Ctx & { loading?: boolean }) {
  if (!ctx.me) return <div className="card empty"><h3>Masuk untuk melihat simpanan</h3>
    <button className="btn primary" onClick={() => ctx.go('masuk')}>Masuk</button></div>
  const ids = ctx.db.bookmarks[ctx.me.id] ?? []
  const posts = ctx.db.posts.filter((p) => ids.includes(p.id))
  return (<>
    <section className="hero"><p className="eyebrow">Tersimpan</p><h1>Materi simpananmu</h1>
      <p>Postingan yang kamu simpan untuk dibaca lagi sebelum kuis dan ujian.</p></section>
    {loading ? <SkeletonFeed /> : posts.length ? posts.map((p) => <PostCard key={p.id} p={p} ctx={ctx} />)
      : <div className="card empty"><h3>Belum ada simpanan</h3><p>Tekan Simpan pada postingan yang berguna.</p></div>}
  </>)
}

function useDebounced<T>(value: T, ms = 500): T {
  const [v, setV] = useState(value)
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t) }, [value, ms])
  return v
}
function EmailField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const domains = ['@binus.ac.id', '@gmail.com', '@outlook.com', '@microsoft.com']
  const at = value.indexOf('@')
  const local = at >= 0 ? value.slice(0, at) : value
  const domain = at >= 0 ? value.slice(at) : '@binus.ac.id'
  const [custom, setCustom] = useState(!domains.includes(domain))
  const debounced = useDebounced(value)
  const valid = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(debounced)
  const typo = /@(gmail|outlook|hotmail|yahoo)\.(coo|con|cm|vom)$/.test(debounced)
  return (
    <div className="field"><span>Email</span>
      <div className="email-row">
        <input value={local} autoComplete="email" placeholder="nama.kamu" aria-label="Bagian depan email"
          onChange={(e) => {
            const v = e.target.value
            if (v.includes('@')) { onChange(v.trim()); setCustom(!domains.some((d) => v.endsWith(d))) }
            else onChange(v.trim() + domain)
          }} />
        {custom
          ? <input value={domain} aria-label="Domain email" onChange={(e) => onChange(local + (e.target.value.startsWith('@') ? e.target.value : '@' + e.target.value))} />
          : <span className="domain-lock">{domain}</span>}
      </div>
      <div className="chips small">
        {domains.map((d) => <button type="button" key={d} className={!custom && domain === d ? 'chip active' : 'chip'}
          onClick={() => { setCustom(false); onChange(local + d) }}>{d === '@binus.ac.id' ? 'Binusian' : d.slice(1).replace('.com', '')}</button>)}
        <button type="button" className={custom ? 'chip active' : 'chip'} onClick={() => setCustom(true)}>Organisasi</button>
      </div>
      {local.length > 0 && (typo
        ? <span className="hint err" aria-live="polite">Domain sepertinya salah ketik. Maksudmu {debounced.replace(/\.(coo|con|cm|vom)$/, '.com')}?</span>
        : valid
          ? <span className="hint ok" aria-live="polite">✓ Format email benar. Ini tidak memeriksa keberadaan akun.</span>
          : <span className="hint neutral" aria-live="polite">Email Binusian memakai @binus.ac.id, atau tempel email lengkap.</span>)}
    </div>
  )
}
function PasswordField({ label, value, onChange, autoComplete }: { label: string; value: string; onChange: (v: string) => void; autoComplete: string }) {
  const [show, setShow] = useState(false)
  return (
    <label>{label}
      <span className="pw-wrap">
        <input type={show ? 'text' : 'password'} value={value} autoComplete={autoComplete}
          placeholder={label.includes('Konfirmasi') ? 'Ulangi kata sandi' : 'Kata sandi'} onChange={(e) => onChange(e.target.value)} />
        <button type="button" className="pw-toggle" onClick={() => setShow(!show)}>{show ? 'Sembunyikan' : 'Lihat'}</button>
      </span>
    </label>
  )
}
const pwScore = (pw: string) => Math.min(4, (pw.length >= 8 ? 1 : 0) + (pw.length >= 12 ? 1 : 0) + (/[A-Z]/.test(pw) && /[a-z]/.test(pw) ? 1 : 0) + (/\d/.test(pw) ? 1 : 0) + (/[^A-Za-z0-9]/.test(pw) ? 1 : 0))
const pwLabel = ['Belum diisi', 'Lemah', 'Cukup', 'Kuat', 'Sangat kuat']

function AuthBrand() {
  return (
    <aside className="auth-brand">
      <div><span className="logo" style={{ width: 44, height: 44, fontSize: '1.3rem' }}>R</span>
        <h1 style={{ marginTop: '1rem' }}>Tidak paham materi? Tanya, dibantu Binusian.</h1></div>
      <div className="steps">
        <div className="step"><span className="step-ico">❓</span><div><b>1. Bertanya</b><p>Tulis pertanyaan materi yang belum kamu pahami.</p></div></div>
        <div className="step"><span className="step-ico">💬</span><div><b>2. Dibantu</b><p>Alumni, Binusian, dan sesama mahasiswa menjawab.</p></div></div>
        <div className="step"><span className="step-ico">🎓</span><div><b>3. Ikut kelas</b><p>Pengguna Trusted membuka kelas gratis dan berbayar.</p></div></div>
      </div>
      <p className="band">Knowledge Hub for Binusian · SDG 4 Quality Education · komunitas tidak resmi</p>
    </aside>
  )
}

function Auth({ db, update, setSession, go, say, initial }: {
  db: DB; update: Ctx['update']; setSession: (s: string) => void; go: Ctx['go']; say: Ctx['say']; initial?: string
}) {
  const [mode, setMode] = useState(initial === 'daftar' ? 'daftar' : 'masuk')
  const [name, setName] = useState(''); const [username, setUsername] = useState('')
  const [email, setEmail] = useState('@binus.ac.id'); const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('')
  const [semester, setSemester] = useState(1); const [kind, setKind] = useState<UserKind>('Mahasiswa'); const [level, setLevel] = useState('Freshman')
  const [otp, setOtp] = useState(''); const [pending, setPending] = useState<{ user: User; code: string; purpose: 'daftar' | '2fa' } | null>(null)
  const [use2fa, setUse2fa] = useState(true)
  const [error, setError] = useState('')
  const debouncedPw2 = useDebounced(pw2)
  const debouncedUsername = useDebounced(username)
  const score = pwScore(pw)
  const finishLogin = (u: User) => {
    update((d) => { audit(d, u.id, 'login_success', 'u/' + u.username); return d })
    setSession(u.id); localStorage.setItem(KEY + '-session', u.id)
    say('Selamat datang, ' + u.name + '.'); go('')
  }
  const login = async () => {
    setError('')
    const u = db.users.find((x) => x.email === email.toLowerCase())
    if (!u || (await hash(pw, u.salt)) !== u.passHash) {
      if (u) update((d) => { audit(d, u.id, 'login_failed', 'u/' + u.username); return d })
      return setError('Email atau kata sandi salah. Periksa lagi, atau gunakan Lupa kata sandi.')
    }
    if (use2fa) {
      const code = String(Math.floor(100000 + Math.random() * 900000))
      setPending({ user: u, code, purpose: '2fa' }); setOtp('')
      return say('Kode 2FA dibuat untuk ' + u.email + ' (mode demo prototipe, tampil di layar).')
    }
    finishLogin(u)
  }
  const register = async () => {
    setError('')
    if (name.trim().length < 2) return setError('Nama belum diisi.')
    if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) return setError('Username 3-32 karakter: huruf kecil, angka, titik, garis bawah.')
    if (db.users.some((u) => u.username === username)) return setError('Username sudah dipakai. Coba yang lain.')
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return setError('Format email belum benar.')
    if (db.users.some((u) => u.email === email.toLowerCase())) return setError('Email sudah terdaftar. Coba masuk, atau lupa kata sandi.')
    if (pw.length < 8) return setError('Kata sandi minimal 8 karakter.')
    if (pw !== pw2) return setError('Konfirmasi kata sandi belum sama.')
    const salt = uid()
    const user: User = { id: uid(), name: name.trim(), username, email: email.toLowerCase(), salt, passHash: await hash(pw, salt), role: 'user', semester, verified: false, kind, level }
    const code = String(Math.floor(100000 + Math.random() * 900000))
    setPending({ user, code, purpose: 'daftar' }); setOtp('')
    say('Kode verifikasi email dibuat (mode demo prototipe, tampil di layar).')
  }
  const verify = () => {
    if (!pending) return
    if (otp.trim() !== pending.code) return setError('Kode salah. Periksa 6 digitnya lalu coba lagi.')
    setError('')
    if (pending.purpose === '2fa') { const u = pending.user; setPending(null); return finishLogin(u) }
    const user = { ...pending.user, verified: true }
    update((d) => { d.users.push(user); audit(d, user.id, 'user_registered', 'u/' + user.username); return d })
    setPending(null); setSession(user.id); localStorage.setItem(KEY + '-session', user.id)
    say('Akun terverifikasi. Selamat datang di RuangMateri, ' + user.name + '.'); go('')
  }
  if (pending) return (
    <div className="auth-wrap"><AuthBrand />
      <section className="auth-card">
        <h1>{pending.purpose === '2fa' ? 'Pemeriksaan keamanan ekstra (2FA)' : 'Verifikasi email Anda'}</h1>
        <p className="muted">{pending.purpose === '2fa'
          ? <>Kata sandi benar. Masukkan kode 6 digit yang dikirim ke <b>{pending.user.email}</b> untuk menyelesaikan masuk.</>
          : <>Ini verifikasi email satu kali, bukan 2FA. Masukkan kode 6 digit yang dikirim ke <b>{pending.user.email}</b>.</>}</p>
        <div className="alert ok">Mode demo prototipe: kode kamu <b className="mono">{pending.code}</b>. Di versi produksi kode hanya dikirim ke email.</div>
        {error && <div className="alert err" role="alert">{error}</div>}
        <label>Kode 6 digit
          <input className="otp-input" inputMode="numeric" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} placeholder="••••••" />
          <span className="hint neutral">{otp.length}/6 digit terisi</span></label>
        <button className="btn primary big" onClick={verify}>{pending.purpose === '2fa' ? 'Verifikasi & Masuk' : 'Verifikasi & Buat Akun'}</button>
        <button className="forgot-link" onClick={() => { setPending(null); setError('') }}>← Kembali</button>
      </section>
    </div>
  )
  return (
    <div className="auth-wrap"><AuthBrand />
      <section className="auth-card">
        <h1>{mode === 'masuk' ? 'Masuk ke RuangMateri' : 'Daftar RuangMateri'}</h1>
        <p className="muted" style={{ margin: 0 }}>{mode === 'masuk' ? 'Lanjut bertanya, menjawab, dan ikut kelas.' : 'Buat akun Binusian, alumni, atau kampus.'}</p>
        <div className="auth-tabs" role="tablist">
          <button role="tab" aria-selected={mode === 'masuk'} className={mode === 'masuk' ? 'active' : ''} onClick={() => { setMode('masuk'); setError('') }}>Masuk</button>
          <button role="tab" aria-selected={mode === 'daftar'} className={mode === 'daftar' ? 'active' : ''} onClick={() => { setMode('daftar'); setError('') }}>Daftar</button>
        </div>
        {error && <div className="alert err" role="alert">{error}</div>}
        {mode === 'daftar' && <>
          <label>Nama lengkap<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nama kamu" autoComplete="name" /></label>
          <label>Username<input value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} placeholder="nama.kamu" autoComplete="username" />
            {debouncedUsername.length > 0 && (/^[a-z0-9][a-z0-9._-]{2,31}$/.test(debouncedUsername)
              ? <span className="hint ok">✓ Format username benar. Ketersediaan dipastikan saat daftar.</span>
              : <span className="hint err">3-32 karakter: huruf kecil, angka, titik, garis bawah.</span>)}</label>
          <div className="grid2">
            <label>Saya adalah<select value={kind} onChange={(e) => { const k = e.target.value as UserKind; setKind(k); setLevel(k === 'Alumni' ? 'Alumni Praktisi' : k === 'Kampus' ? 'Institusi Kampus' : 'Freshman') }}>
              <option>Mahasiswa</option><option>Alumni</option><option>Kampus</option></select></label>
            <label>Tingkat<select value={level} onChange={(e) => setLevel(e.target.value)}>
              {kind === 'Mahasiswa' && <><option>Freshman</option><option>Junior</option><option>Senior</option></>}
              {kind === 'Alumni' && <option>Alumni Praktisi</option>}
              {kind === 'Kampus' && <option>Institusi Kampus</option>}
            </select></label>
            <label>Semester<select value={semester} onChange={(e) => setSemester(Number(e.target.value))}>
              {[1,2,3,4,5,6,7,8].map((s) => <option key={s} value={s}>Semester {s}</option>)}</select></label>
          </div>
        </>}
        <EmailField value={email} onChange={setEmail} />
        <PasswordField label="Kata sandi" value={pw} onChange={setPw} autoComplete={mode === 'masuk' ? 'current-password' : 'new-password'} />
        {mode === 'daftar' && <>
          <div className="meter" aria-hidden="true"><i style={{ width: (score / 4 * 100) + '%', background: score <= 1 ? 'var(--accent)' : score === 2 ? 'var(--status-terverifikasi)' : 'var(--status-selesai)' }} /></div>
          <p className="hint neutral" style={{ marginTop: '.3rem' }}>Kekuatan kata sandi: {pw ? pwLabel[score] : pwLabel[0]}. Minimal 8 karakter.</p>
          <PasswordField label="Konfirmasi kata sandi" value={pw2} onChange={setPw2} autoComplete="new-password" />
          {debouncedPw2.length > 0 && (debouncedPw2 === pw
            ? <p className="hint ok" aria-live="polite">✓ Konfirmasi sama dengan kata sandi.</p>
            : pw.startsWith(debouncedPw2)
              ? <p className="hint neutral" aria-live="polite">Lanjutkan mengetik konfirmasi…</p>
              : <p className="hint err" aria-live="polite">Konfirmasi belum sama dengan kata sandi.</p>)}
          <div className="check-row" style={{ cursor: 'default' }}><span>✉️</span><div>
            <b>Verifikasi email, lalu 2FA opsional</b>
            <p>Kode saat daftar adalah verifikasi email satu kali, bukan 2FA. Keamanan ekstra 2FA bisa kamu nyalakan nanti setiap masuk.</p>
          </div></div>
        </>}
        {mode === 'masuk' && <>
          <label className="check-row">
            <input type="checkbox" checked={use2fa} onChange={(e) => setUse2fa(e.target.checked)} />
            <div><b>Keamanan ekstra (2FA) untuk masuk kali ini</b>
              <p>{use2fa
                ? 'Aktif: setelah kata sandi benar, kode 6 digit dikirim ke email akun dan masuk baru selesai setelah kode dimasukkan.'
                : 'Nonaktif: kata sandi benar langsung masuk. Email yang belum terverifikasi tetap dikirim kode verifikasi satu kali.'}</p></div>
          </label>
          <div style={{ textAlign: 'right' }}><button className="forgot-link" onClick={() => go('lupa')}>Lupa kata sandi?</button></div>
        </>}
        <button className="btn primary big" onClick={mode === 'masuk' ? login : register}>
          {mode === 'masuk' ? 'Masuk' : 'Daftar & Kirim Kode Verifikasi Email'}
        </button>
        <p className="muted small" style={{ textAlign: 'center' }}>
          {mode === 'masuk' ? <>Belum punya akun? <button className="link-btn" onClick={() => setMode('daftar')}>Daftar</button></>
            : <>Sudah punya akun? <button className="link-btn" onClick={() => setMode('masuk')}>Masuk</button></>}
        </p>
        <p className="muted small">Akun contoh: mahasiswa@binus.ac.id / mhs12345 · admin@binus.ac.id / admin123</p>
      </section>
    </div>
  )
}

function Forgot({ db, update, go, say }: { db: DB; update: Ctx['update']; go: Ctx['go']; say: Ctx['say'] }) {
  const [email, setEmail] = useState('@binus.ac.id')
  const [step, setStep] = useState<'minta' | 'reset' | 'sukses'>('minta')
  const [code, setCode] = useState(''); const [otp, setOtp] = useState('')
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('')
  const [error, setError] = useState(''); const [cooldown, setCooldown] = useState(0)
  const debouncedPw2 = useDebounced(pw2)
  useEffect(() => { if (!cooldown) return; const t = setTimeout(() => setCooldown(cooldown - 1), 1000); return () => clearTimeout(t) }, [cooldown])
  const request = () => {
    setError('')
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return setError('Format email belum benar.')
    const u = db.users.find((x) => x.email === email.toLowerCase())
    const c = String(Math.floor(100000 + Math.random() * 900000))
    setCode(u ? c : ''); setStep('reset'); setCooldown(60)
    say('Jika email ini punya akun, kode reset akan dikirim. Akun Google masuk lewat Google.')
  }
  const reset = async () => {
    setError('')
    if (pw.length < 8) return setError('Kata sandi baru minimal 8 karakter.')
    if (pw !== pw2) return setError('Konfirmasi kata sandi belum sama.')
    if (!code || otp.trim() !== code) return setError('Kode reset salah atau kedaluwarsa. Minta kode baru.')
    const salt = uid(); const passHash = await hash(pw, salt)
    update((d) => {
      const u = d.users.find((x) => x.email === email.toLowerCase())!
      u.salt = salt; u.passHash = passHash
      audit(d, u.id, 'password_reset', 'u/' + u.username)
      return d
    })
    setStep('sukses')
  }
  return (
    <div className="auth-wrap"><AuthBrand />
      <section className="auth-card">
        <h1>Lupa kata sandi</h1>
        {error && <div className="alert err" role="alert">{error}</div>}
        {step === 'minta' && <>
          <p className="muted">Masukkan email akunmu. Jika email ini punya akun website, kode reset 6 digit akan dikirim, berlaku 15 menit dan sekali pakai.</p>
          <EmailField value={email} onChange={setEmail} />
          <button className="btn primary big" onClick={request}>Kirim Kode Reset</button>
        </>}
        {step === 'reset' && <>
          <p className="muted">Jika email ini punya akun, kode reset sudah dikirim ke <b>{email}</b>.</p>
          {code && <div className="alert ok">Mode demo prototipe: kode reset kamu <b className="mono">{code}</b>.</div>}
          <label>Kode reset 6 digit<input className="otp-input" inputMode="numeric" maxLength={6} value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} placeholder="••••••" />
            <span className="hint neutral">{otp.length}/6 digit terisi</span></label>
          <PasswordField label="Kata sandi baru" value={pw} onChange={setPw} autoComplete="new-password" />
          <PasswordField label="Konfirmasi kata sandi baru" value={pw2} onChange={setPw2} autoComplete="new-password" />
          {debouncedPw2.length > 0 && (debouncedPw2 === pw
            ? <p className="hint ok">✓ Konfirmasi sama.</p>
            : pw.startsWith(debouncedPw2) ? <p className="hint neutral">Lanjutkan mengetik…</p>
            : <p className="hint err">Konfirmasi belum sama.</p>)}
          <button className="btn primary big" onClick={reset}>Ganti Kata Sandi</button>
          <button className="forgot-link" disabled={cooldown > 0} onClick={request}>
            {cooldown > 0 ? `Kirim ulang kode (${cooldown} detik)` : 'Kirim ulang kode'}</button>
        </>}
        {step === 'sukses' && <>
          <div className="alert ok">Kata sandi berhasil diganti. Masuk dengan kata sandi baru Anda. Sesi lain sudah dikeluarkan.</div>
          <button className="btn primary big" onClick={() => go('masuk')}>Masuk Sekarang</button>
        </>}
        <div><button className="forgot-link" onClick={() => go('masuk')}>← Kembali masuk</button></div>
      </section>
    </div>
  )
}

function Moderation(ctx: Ctx) {
  const { db, me, update, go, say } = ctx
  const [reason, setReason] = useState<Record<string, string>>({})
  const [tab, setTab] = useState('antrean')
  if (!me || me.role === 'user') return <div className="card empty"><h3>Khusus moderator dan admin</h3>
    <p>Masuk dengan akun moderator/admin untuk membuka panel ini.</p>
    <button className="btn primary" onClick={() => go('masuk')}>Masuk</button></div>
  const hidePost = (post: Post) => {
    if ((reason[post.id] ?? '').trim().length < 5) return say('Alasan minimal 5 karakter.', true)
    update((d) => { const x = d.posts.find((y) => y.id === post.id)!; x.hidden = true; x.hideReason = reason[post.id].trim(); audit(d, me.id, 'post_hidden', post.title, x.hideReason); return d })
    say('Postingan disembunyikan.')
  }
  const tabs: [string, string][] = [['antrean', 'Antrean Moderasi'], ['postingan', 'Postingan'], ['komentar', 'Komentar'],
    ['kelas', 'Kelas'], ['pengguna', 'Pengguna & Role'], ['audit', 'Log Keamanan & Audit'],
    ...(me.role === 'admin' ? [['sistem', 'Sistem & Backup'] as [string, string]] : [])]
  return (<>
    <section className="hero"><p className="eyebrow">Panel Admin</p><h1>Moderasi &amp; Role</h1>
      <p>Warga, Trusted, Moderator, Admin. Postingan pengguna biasa ditinjau sebelum tampil. Semua tindakan tercatat di audit.</p></section>
    <div className="filters"><div className="chips">
      {tabs.map(([k, l]) => <button key={k} className={tab === k ? 'chip active' : 'chip'} onClick={() => setTab(k)}>{l}
        {k === 'antrean' && db.posts.some((p) => p.status === 'pending') ? ` (${db.posts.filter((p) => p.status === 'pending').length})` : ''}</button>)}
    </div></div>
    {tab === 'antrean' && (db.posts.filter((x) => x.status === 'pending').length
      ? db.posts.filter((x) => x.status === 'pending').map((post) => (
        <div key={post.id} className="card mod-row"><div><b>{post.title}</b>
          <small>{courseName(post.course)} · {post.category} · {post.scope} · u/{author(db, post.authorId)?.username} · {ago(post.createdAt)}</small>
          <small>{post.body.slice(0, 200)}</small></div>
          <span className="mod-inline">
            <button className="btn primary" onClick={() => {
              update((d) => { const x = d.posts.find((y) => y.id === post.id)!; x.status = 'approved'; audit(d, me.id, 'post_approved', post.title)
                notify(d, post.authorId, '✅', 'Postinganmu disetujui moderator: ' + post.title, 'post/' + post.id); return d })
              say('Postingan disetujui dan tampil di Knowledge Hub.')
            }}>Setujui</button>
            <input value={reason[post.id] ?? ''} onChange={(e) => setReason({ ...reason, [post.id]: e.target.value })} placeholder="Alasan tolak (min. 5)" />
            <button className="btn danger" onClick={() => {
              if ((reason[post.id] ?? '').trim().length < 5) return say('Alasan penolakan minimal 5 karakter.', true)
              update((d) => { const x = d.posts.find((y) => y.id === post.id)!; x.status = 'rejected'; x.rejectReason = reason[post.id].trim(); audit(d, me.id, 'post_rejected', post.title, x.rejectReason)
                notify(d, post.authorId, '⛔', 'Postinganmu ditolak moderator: ' + x.rejectReason, 'post/' + post.id); return d })
              say('Postingan ditolak.')
            }}>Tolak</button>
          </span></div>))
      : <div className="card empty">Antrean kosong. Semua postingan sudah ditinjau.</div>)}
    {tab === 'postingan' && db.posts.map((post) => (
      <div key={post.id} className="card mod-row"><div><b>{post.title}</b>
        <small>{courseName(post.course)} · {post.category} · u/{author(db, post.authorId)?.username} · {post.status}{post.hidden ? ` · Disembunyikan: ${post.hideReason}` : ''}</small></div>
        {post.hidden
          ? <button className="btn primary" onClick={() => { update((d) => { const x = d.posts.find((y) => y.id === post.id)!; x.hidden = false; x.hideReason = undefined; audit(d, me.id, 'post_unhidden', post.title); return d }); say('Ditampilkan lagi.') }}>Tampilkan</button>
          : <span className="mod-inline"><input value={reason[post.id] ?? ''} onChange={(e) => setReason({ ...reason, [post.id]: e.target.value })} placeholder="Alasan (min. 5)" />
            <button className="btn danger" onClick={() => hidePost(post)}>Sembunyikan</button></span>}
      </div>))}
    {tab === 'komentar' && (db.comments.length ? db.comments.map((c) => (
      <div key={c.id} className="card mod-row"><div><b>u/{author(db, c.authorId)?.username}</b><small>{c.body}</small></div>
        <span className="mod-inline"><input value={reason[c.id] ?? ''} onChange={(e) => setReason({ ...reason, [c.id]: e.target.value })} placeholder="Alasan hapus (min. 5)" />
          <button className="btn danger" onClick={() => {
            if ((reason[c.id] ?? '').trim().length < 5) return say('Alasan minimal 5 karakter.', true)
            update((d) => { d.comments = d.comments.filter((x) => x.id !== c.id); audit(d, me.id, 'comment_removed', c.body.slice(0, 60), reason[c.id].trim()); return d })
            say('Komentar dihapus.')
          }}>Hapus</button></span></div>))
      : <div className="card empty">Tidak ada komentar.</div>)}
    {tab === 'kelas' && db.classes.map((k) => (
      <div key={k.id} className="card mod-row"><div><b>{k.name}</b>
        <small>{courseName(k.course)} · u/{author(db, k.ownerId)?.username} · {rupiah(k.price)} · {(db.bookings[k.id] ?? []).filter((b) => b.status !== 'batal').length}/{k.capacity} kursi</small></div>
        <span className="mod-inline">
          <button className="btn ghost" onClick={() => go('kelas-detail/' + k.id)}>Lihat</button>
          {me.role === 'admin' && <button className="btn danger" onClick={() => {
            if (!confirm('Tutup kelas ini? Postingan kelas tetap ada.')) return
            update((d) => { d.classes = d.classes.filter((x) => x.id !== k.id); audit(d, me.id, 'class_closed', k.name); return d })
            say('Kelas ditutup admin.')
          }}>Tutup Kelas</button>}
        </span></div>))}
    {tab === 'pengguna' && db.users.map((u) => (
      <div key={u.id} className="card mod-row"><div><b>{u.name}{u.trusted && <span className="trusted-badge">✓ Trusted</span>}</b>
        <small>u/{u.username} · {u.kind}{u.level ? ' · ' + u.level : ''} · {u.role === 'user' ? 'Warga' : u.role} · {followerCount(db, u.id)} follower · Semester {u.semester}{u.adminVerified ? ' · ✓ Terverifikasi admin' : ' · Belum diverifikasi admin'}</small></div>
        {me.role === 'admin' && u.id !== me.id ? <span className="mod-inline">
          <button className="btn ghost" onClick={() => { update((d) => { const x = d.users.find((y) => y.id === u.id)!; x.adminVerified = !x.adminVerified; audit(d, me.id, x.adminVerified ? 'user_verified' : 'user_unverified', 'u/' + u.username); return d }); say(u.adminVerified ? 'Verifikasi admin dicabut.' : 'Pengguna diverifikasi admin.') }}>{u.adminVerified ? 'Cabut Verifikasi' : 'Verifikasi Pengguna'}</button>
          <button className="btn ghost" onClick={() => { update((d) => { const x = d.users.find((y) => y.id === u.id)!; x.trusted = !x.trusted; audit(d, me.id, x.trusted ? 'trusted_granted' : 'trusted_revoked', 'u/' + u.username)
            if (x.trusted) notify(d, u.id, '✓', 'Kamu mendapat badge Trusted. Sekarang bisa membuka kelas.', 'buka-kelas'); return d }); say(u.trusted ? 'Badge Trusted dicabut.' : 'Badge Trusted diberikan.') }}>{u.trusted ? 'Cabut Trusted' : 'Jadikan Trusted'}</button>
          <select value={u.role} aria-label={'Role u/' + u.username} onChange={(e) => { const role = e.target.value as Role
            update((d) => { const x = d.users.find((y) => y.id === u.id)!; x.role = role; audit(d, me.id, 'role_changed', 'u/' + u.username, role); return d }); say('Role diperbarui.') }}>
            <option value="user">Warga</option><option value="moderator">Moderator</option><option value="admin">Admin</option></select>
        </span> : <small className="muted">{u.id === me.id ? 'Akunmu' : 'Promosi hanya oleh admin'}</small>}
      </div>))}
    {tab === 'sistem' && me.role === 'admin' && <SystemPanel {...ctx} me={me} />}
    {tab === 'audit' && (db.audit.length ? db.audit.map((a) => (
      <div key={a.id} className="card mod-row"><div><b className="mono">{a.action}</b>
        <small>{a.target}{a.reason ? ' · ' + a.reason : ''} · oleh u/{author(db, a.actorId)?.username} · {ago(a.createdAt)}</small></div></div>))
      : <div className="card empty">Belum ada catatan audit.</div>)}
  </>)
}

function SystemPanel({ me, ...ctx }: Ctx & { me: User }) {
  const download = () => {
    const blob = new Blob([JSON.stringify(ctx.db, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob); a.download = 'ruangmateri-backup.json'; a.click()
    URL.revokeObjectURL(a.href)
    ctx.update((d) => { audit(d, me.id, 'backup_downloaded', 'ruangmateri-backup.json'); return d })
    ctx.say('Backup diunduh.')
  }
  const snapshot = () => {
    ctx.update((d) => {
      d.snapshots.unshift({ id: uid(), label: 'Snapshot ' + new Date().toLocaleString('id-ID'), createdAt: Date.now(), data: JSON.stringify({ ...d, snapshots: [] }) })
      audit(d, me.id, 'snapshot_created', 'rollback point'); return d
    })
    ctx.say('Snapshot rollback dibuat.')
  }
  const rollback = (id: string) => {
    const snap = ctx.db.snapshots.find((s) => s.id === id)
    if (!snap || !confirm('Rollback ke snapshot ini? Data setelahnya hilang.')) return
    const restored = JSON.parse(snap.data) as DB
    restored.snapshots = ctx.db.snapshots
    ctx.update(() => { audit(restored, me.id, 'rollback_done', snap.label); return restored })
    ctx.say('Rollback selesai.')
  }
  const restore = (file: File) => {
    file.text().then((text) => {
      try {
        const data = JSON.parse(text) as DB
        if (!Array.isArray(data.users) || !Array.isArray(data.posts)) throw new Error('format')
        ctx.update(() => { audit(data, me.id, 'backup_restored', file.name); return data })
        ctx.say('Backup dipulihkan.')
      } catch { ctx.say('File backup tidak valid.', true) }
    })
  }
  return (
    <section className="card"><h3>Sistem, Backup &amp; Rollback</h3>
      <p className="muted">Evaluasi umum: {ctx.db.users.length} pengguna · {ctx.db.posts.length} postingan · {ctx.db.comments.length} komentar · {ctx.db.classes.length} kelas · {ctx.db.audit.length} catatan audit.</p>
      <div className="actions">
        <button className="btn primary" onClick={download}>⬇ Unduh Backup JSON</button>
        <label className="btn ghost" style={{ cursor: 'pointer' }}>⬆ Restore dari File
          <input type="file" accept="application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) restore(f) }} /></label>
        <button className="btn ghost" onClick={snapshot}>Buat Snapshot Rollback</button>
      </div>
      {ctx.db.snapshots.map((s) => (
        <div key={s.id} className="mod-row" style={{ padding: '.5rem 0', borderTop: '1px solid var(--border)' }}>
          <div><b>{s.label}</b><small>{ago(s.createdAt)}</small></div>
          <button className="btn danger" onClick={() => rollback(s.id)}>Rollback ke Sini</button>
        </div>))}
      {!ctx.db.snapshots.length && <p className="muted small">Belum ada snapshot. Buat satu sebelum perubahan besar.</p>}
    </section>
  )
}

function About({ go }: { go: Ctx['go'] }) {
  return (<>
    <section className="hero"><p className="eyebrow">Tentang · SDG 4 Quality Education</p>
      <h1>Platform Sharing Information &amp; Knowledge Hub for Binusian</h1>
      <p>Ruang diskusi materi praktis dan kolaborasi lintas angkatan untuk menjembatani teori perkuliahan yang abstrak dengan standar praktis dunia kerja.</p>
      <button className="btn primary" onClick={() => go('')}>Mulai Bertanya</button>
    </section>
    <section className="card"><h3>Rumusan masalah</h3>
      <p className="muted">Ada kesenjangan antara teori perkuliahan yang abstrak dan standar praktis dunia kerja. Mahasiswa butuh wadah berbagi informasi yang inklusif dan merata, tempat bertanya saat tidak paham dan dibantu alumni, Binusian, dan sesama mahasiswa.</p></section>
    <section className="card"><h3>Tujuan dan manfaat</h3>
      <ul className="rules">
        <li>Forum tanya jawab lintas angkatan: Freshman, Junior, Senior, alumni praktisi, dan institusi kampus.</li>
        <li>Knowledge Hub kumpulan materi mahasiswa dan alumni, akademik maupun non-akademik.</li>
        <li>Kelas dari pengguna Trusted, gratis atau berbayar, dengan booking kursi.</li>
        <li>Moderasi menyaring posting sebelum tampil supaya diskusi tetap kredibel.</li>
        <li>Berlandaskan SDG 4 Quality Education: pendidikan berkualitas yang inklusif dan merata.</li>
      </ul></section>
    <section className="card"><h3>Cara kerja</h3>
      <ul className="rules">
        <li>Daftar dengan email @binus.ac.id, verifikasi kode, lalu masuk. 2FA opsional setiap masuk.</li>
        <li>Search, Post, Comment: cari dulu, tanya atau bagikan materi, jawab dan tandai jawaban terbaik.</li>
        <li>Ikuti pengguna dan mata kuliah untuk notifikasi. Follower 50 atau badge Trusted membuka kelas.</li>
        <li>Moderator meninjau antrean, admin mengelola role, log keamanan, backup, dan rollback.</li>
      </ul></section>
    <section className="card"><h3>Lingkup</h3>
      <p className="muted">Untuk Binusian dan alumni. Di luar lingkup: pengguna umum non-Binus dan transaksi keuangan di dalam platform. Pembayaran kelas berbayar dilakukan manual di luar platform.</p>
      <p className="muted">Tim proyek: Agha, Arjuna, Favian, Rafa. Komunitas tidak resmi, bukan situs resmi BINUS University.</p></section>
  </>)
}

function Rules() {
  return (<>
    <section className="hero"><p className="eyebrow">Aturan Komunitas</p><h1>Aturan RuangMateri</h1>
      <p>Supaya tanya jawab tetap membantu dan kredibel.</p></section>
    <section className="card"><ul className="rules">
      <li>Diskusi, arah belajar, dan contoh konsep boleh. Jawaban tugas jadi tidak boleh.</li>
      <li>Jangan unggah materi bajakan, soal ujian bocoran, atau data pribadi siapa pun.</li>
      <li>Sebut sumber ringkasan buatanmu dan tulis ulang dengan kata-katamu sendiri.</li>
      <li>Penanya menandai jawaban terbaik yang benar-benar membantunya.</li>
      <li>Kelas berbayar: harga dan jadwal harus jelas, pembayaran manual di luar platform, jangan menipu peserta.</li>
      <li>Sopan ke sesama Binusian. Moderator bisa menyembunyikan konten dengan alasan, semua tercatat audit.</li>
    </ul></section>
  </>)
}
