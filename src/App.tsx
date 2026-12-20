import { useEffect, useMemo, useRef, useState } from 'react'

type Role = 'user' | 'moderator' | 'admin'
type Category = 'Materi' | 'Tanya Jawab' | 'Tugas' | 'Ujian' | 'Diskusi' | 'Karier & Industri' | 'Info'
type UserKind = 'Mahasiswa' | 'Alumni' | 'Kampus'
type PostStatus = 'pending' | 'approved' | 'rejected'
interface User { id: string; name: string; username: string; email: string; passHash: string; salt: string; role: Role; semester: number; verified: boolean; trusted?: boolean; kind?: UserKind; level?: string; adminVerified?: boolean }
interface Post { id: string; title: string; body: string; course: string; category: Category; semester: number; authorId: string; createdAt: number; editedAt?: number; hidden?: boolean; hideReason?: string; seed?: boolean; tags: string[]; classId?: string; status?: PostStatus; rejectReason?: string; scope?: 'Akademik' | 'Non-akademik' }
interface Comment { id: string; postId: string; authorId: string; body: string; createdAt: number; parentId?: string }
interface Kelas { id: string; name: string; desc: string; course: string; ownerId: string; createdAt: number; seed?: boolean; schedule?: string; capacity?: number }
interface Audit { id: string; actorId: string; action: string; target: string; reason?: string; createdAt: number }
interface DB { users: User[]; posts: Post[]; comments: Comment[]; votes: Record<string, string[]>; downvotes?: Record<string, string[]>; follows: Record<string, string[]>; classes: Kelas[]; classMembers: Record<string, string[]>; bookings?: Record<string, string[]>; audit: Audit[] }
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
const CATEGORIES: Category[] = ['Materi', 'Tanya Jawab', 'Tugas', 'Ujian', 'Diskusi', 'Karier & Industri', 'Info']
const isApproved = (p: Post) => (p.status ?? 'approved') === 'approved'
const autoApprove = (u: User) => u.trusted || u.role !== 'user' || u.kind === 'Alumni'
const KEY = 'ruangmateri-binusian-v1'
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

async function seedDB(): Promise<DB> {
  const mk = async (name: string, username: string, email: string, pw: string, role: Role, semester: number): Promise<User> => {
    const salt = uid(); return { id: uid(), name, username, email, salt, passHash: await hash(pw, salt), role, semester, verified: true }
  }
  const admin = await mk('Admin Komunitas', 'admin.ruang', 'admin@binus.ac.id', 'admin123', 'admin', 7)
  const mod = await mk('Moderator Ruang', 'mod.ruang', 'moderator@binus.ac.id', 'mod12345', 'moderator', 6)
  const mhs = await mk('Mahasiswa Contoh', 'mahasiswa.contoh', 'mahasiswa@binus.ac.id', 'mhs12345', 'user', 3)
  const nadia = await mk('Nadia Contoh', 'nadia.contoh', 'nadia@binus.ac.id', 'nadia123', 'user', 4); nadia.trusted = true; nadia.level = 'Senior'; nadia.adminVerified = true
  const alumni = await mk('Raka Alumni Contoh', 'raka.alumni', 'alumni@binus.ac.id', 'alumni123', 'user', 8); alumni.kind = 'Alumni'; alumni.level = 'Alumni Praktisi'; alumni.trusted = true; alumni.adminVerified = true
  ;[admin, mod, mhs].forEach((u) => { u.kind = 'Mahasiswa'; u.adminVerified = true }); mhs.level = 'Junior'; mod.level = 'Senior'; admin.kind = 'Kampus'; admin.level = 'Institusi Kampus'
  const now = Date.now(), H = 3600000
  const posts: Post[] = [
    { id: 'p1', title: '[Contoh] Ringkasan pointer & array sebelum kuis', body: 'Catatan ringkas buatan sendiri: beda pointer dan array, cara membaca deklarasi, dan tiga jebakan yang sering muncul di kuis. Tulis ulang dengan kata-katamu sendiri biar nempel. Ada yang mau nambah contoh soal latihan?', course: 'COMP6047001', category: 'Materi', semester: 1, authorId: nadia.id, createdAt: now - 2 * H, seed: true, tags: ['pointer', 'kuis'] },
    { id: 'p2', title: '[Contoh] Diskusi: kapan pakai hash map vs tree?', body: 'Lagi ngerjain latihan struktur data. Menurut kalian, untuk data yang sering dicari tapi jarang diubah, hash map selalu menang? Bagaimana kalau butuh urutan terurut? Ceritakan alasan dan contoh kasusnya.', course: 'COMP6100001', category: 'Diskusi', semester: 2, authorId: mhs.id, createdAt: now - 5 * H, seed: true, tags: ['hashmap', 'tree'] },
    { id: 'p3', title: '[Contoh] Checklist normalisasi 1NF sampai 3NF', body: 'Urutan cek yang kupakai: pisahkan atribut berulang (1NF), hilangkan dependensi parsial (2NF), hilangkan dependensi transitif (3NF). Lampirkan contoh tabel kalian di komentar, kita bedah bareng.', course: 'COMP6570001', category: 'Materi', semester: 3, authorId: nadia.id, createdAt: now - 9 * H, seed: true, tags: ['normalisasi', 'erd'] },
    { id: 'p4', title: '[Contoh] Tanya tugas: validasi form tanpa library', body: 'Tugas web programming minggu ini minta validasi form manual. Lebih rapi pakai satu fungsi validator per field atau satu skema besar? Tolong jangan kirim jawaban jadi, cukup arah dan alasannya saja ya.', course: 'COMP6598001', category: 'Tugas', semester: 4, authorId: mhs.id, createdAt: now - 14 * H, seed: true, tags: ['validasi', 'form'] },
    { id: 'p5', title: '[Contoh] Strategi belajar UTS statistik dasar', body: 'Bagi materi jadi tiga blok: deskriptif, peluang, distribusi. Kerjakan soal lama dengan timer, lalu catat jenis kesalahanmu. Yang paling sering salah biasanya bukan hitungan, tapi membaca soalnya.', course: 'STAT6178001', category: 'Ujian', semester: 2, authorId: nadia.id, createdAt: now - 26 * H, seed: true, tags: ['uts', 'strategi'] },
    { id: 'p6', title: '[Contoh] Info: kelompok belajar matematika diskrit', body: 'Kami bikin kelompok belajar kecil tiap akhir pekan di perpustakaan kampus, fokus logika dan induksi. Terbuka untuk semester 1, bawa soal yang belum paham. Ini info contoh, sesuaikan jadwal aslinya di komentar.', course: 'MATH6030001', category: 'Info', semester: 1, authorId: mod.id, createdAt: now - 32 * H, seed: true, tags: ['belajar-bareng'] },
    { id: 'p7', title: '[Contoh] Bedah use case diagram yang rapi', body: 'Tips: aktor di luar sistem, use case berupa kata kerja, dan jangan gambar alur proses di use case diagram. Ada contoh diagram kelompok kalian yang mau direview?', course: 'ISYS6309001', category: 'Materi', semester: 4, authorId: mhs.id, createdAt: now - 50 * H, seed: true, tags: ['uml', 'use-case'] },
    { id: 'p8', title: '[Contoh] Diskusi: AI generatif untuk belajar, batasnya di mana?', body: 'Memakai AI untuk menjelaskan konsep terasa membantu, tapi untuk mengerjakan tugas utuh jelas melanggar integritas akademik. Di mana batas sehat menurut kalian? Bahas dengan sopan dan contoh nyata.', course: 'COMP6800001', category: 'Diskusi', semester: 6, authorId: nadia.id, createdAt: now - 70 * H, seed: true, tags: ['etika', 'ai'] },
    { id: 'p9', title: '[Contoh] Pitch deck: struktur 10 slide yang masuk akal', body: 'Masalah, solusi, pasar, produk, model bisnis, traksi, kompetisi, tim, keuangan, kebutuhan. Satu pesan per slide. Slide mana yang paling susah menurut kelompok kalian?', course: 'ENTR6005001', category: 'Tugas', semester: 5, authorId: mhs.id, createdAt: now - 90 * H, seed: true, tags: ['pitch', 'startup'] },
  ]
  const comments: Comment[] = [
    { id: 'c1', postId: 'p1', authorId: mhs.id, body: 'Bagian jebakan deklarasinya ngebantu banget, terima kasih.', createdAt: now - 1 * H },
    { id: 'c2', postId: 'p2', authorId: nadia.id, body: 'Kalau butuh range query, tree lebih masuk akal. Hash map menang di lookup persis.', createdAt: now - 3 * H },
    { id: 'c3', postId: 'p4', authorId: mod.id, body: 'Ingat aturan forum: diskusi arah boleh, jawaban tugas jadi tidak boleh ya.', createdAt: now - 10 * H },
  ]
  const classes: Kelas[] = [
    { id: 'k1', name: '[Contoh] Kelas Bedah Algoritma', desc: 'Latihan soal algoritma tiap minggu, dibahas pelan-pelan dari konsep sampai kode.', course: 'COMP6047001', ownerId: nadia.id, createdAt: now - 80 * H, seed: true },
    { id: 'k2', name: '[Contoh] Kelas Database Santai', desc: 'ERD, normalisasi, dan SQL dasar dengan contoh tabel nyata.', course: 'COMP6570001', ownerId: mod.id, createdAt: now - 60 * H, seed: true },
  ]
  posts[0].classId = 'k1'; posts[2].classId = 'k2'
  posts.forEach((x) => { x.status = 'approved'; x.scope = 'Akademik' })
  posts.push({ id: 'p10', title: '[Contoh] Dari teori Software Engineering ke praktik industri', body: 'Di kuliah kita belajar requirement dan UML. Di industri, yang paling terasa beda adalah negosiasi scope dan dokumentasi keputusan. Tanya apa saja soal transisi kuliah ke kerja, saya jawab dari pengalaman.', course: 'COMP6721001', category: 'Karier & Industri', semester: 5, authorId: alumni.id, createdAt: now - 6 * H, seed: true, tags: ['industri', 'alumni'], status: 'approved', scope: 'Non-akademik' })
  classes[0].schedule = 'Sabtu 10.00-11.30 WIB (contoh)'; classes[0].capacity = 30
  classes[1].schedule = 'Minggu 13.00-14.30 WIB (contoh)'; classes[1].capacity = 25
  return { users: [admin, mod, mhs, nadia, alumni], posts, comments, classes, bookings: { k1: [mhs.id] }, downvotes: {},
    follows: { [nadia.id]: [mhs.id, mod.id], [mhs.id]: [nadia.id] },
    classMembers: { k1: [nadia.id, mhs.id], k2: [mod.id, nadia.id] },
    audit: [{ id: 'a1', actorId: admin.id, action: 'trusted_granted', target: 'u/nadia.contoh', reason: 'Contoh pengguna trusted', createdAt: now - 81 * H }],
    votes: { p1: [mhs.id, mod.id], p2: [nadia.id], p3: [mhs.id, admin.id, mod.id], p5: [mhs.id] } }
}

export default function App() {
  const [db, setDb] = useState<DB | null>(null)
  const [session, setSession] = useState<string | null>(() => localStorage.getItem(KEY + '-session'))
  const [route, setRoute] = useState(location.hash.slice(2) || '')
  const [theme, setTheme] = useState(localStorage.getItem(KEY + '-theme') || 'dark')
  const [toast, setToast] = useState('')
  const [loading, setLoading] = useState(true)
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem(KEY + '-theme', theme) }, [theme])
  useEffect(() => {
    const raw = localStorage.getItem(KEY)
    if (raw) { try { const d = JSON.parse(raw); d.follows ??= {}; d.classes ??= []; d.classMembers ??= {}; d.audit ??= []; d.bookings ??= {}; d.downvotes ??= {}; d.posts.forEach((x: Post) => { x.status ??= 'approved'; x.scope ??= 'Akademik' }); d.users.forEach((x: User) => { x.kind ??= 'Mahasiswa' }); setDb(d); setTimeout(() => setLoading(false), 500); return } catch { /* reseed */ } }
    seedDB().then((d) => { setDb(d); localStorage.setItem(KEY, JSON.stringify(d)); setTimeout(() => setLoading(false), 500) })
  }, [])
  useEffect(() => { if (db) localStorage.setItem(KEY, JSON.stringify(db)) }, [db])
  useEffect(() => {
    const on = () => { setRoute(location.hash.slice(2) || ''); scrollTo({ top: 0 }) }
    addEventListener('hashchange', on); return () => removeEventListener('hashchange', on)
  }, [])
  const me = db?.users.find((u) => u.id === session) ?? null
  const go = (r: string) => { location.hash = '#/' + r }
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(''), 3200) }
  const update = (fn: (d: DB) => DB) => setDb((d) => (d ? fn(structuredClone(d)) : d))
  const needLogin = () => { say('Masuk dulu untuk melanjutkan.'); go('masuk') }

  if (!db) return <div className="boot">Memuat Knowledge Hub Binusian…</div>
  const parts = route.split('/')
  let view: React.ReactNode
  if (parts[0] === 'post' && parts[1]) view = <Detail db={db} id={parts[1]} me={me} update={update} go={go} say={say} needLogin={needLogin} />
  else if (parts[0] === 'matkul') view = <Courses db={db} go={go} />
  else if (parts[0] === 'matkul-detail' && parts[1]) view = <Feed db={db} me={me} update={update} go={go} say={say} needLogin={needLogin} fixedCourse={parts[1]} loading={loading} />
  else if (parts[0] === 'kelas') view = <Classes db={db} me={me} update={update} go={go} say={say} needLogin={needLogin} />
  else if (parts[0] === 'kelas-detail' && parts[1]) view = <ClassDetail db={db} me={me} update={update} go={go} say={say} needLogin={needLogin} id={parts[1]} />
  else if (parts[0] === 'buka-kelas') view = me ? <OpenClass db={db} me={me} update={update} go={go} say={say} /> : <Auth db={db} update={update} setSession={setSession} go={go} say={say} />
  else if (parts[0] === 'statistik') view = <Stats db={db} />
  else if (parts[0] === 'tentang') view = <About go={go} />
  else if (parts[0] === 'baru') view = me ? <PostForm db={db} me={me} update={update} go={go} say={say} /> : <Auth db={db} update={update} setSession={setSession} go={go} say={say} />
  else if (parts[0] === 'edit' && parts[1]) view = me ? <PostForm db={db} me={me} update={update} go={go} say={say} editId={parts[1]} /> : <Auth db={db} update={update} setSession={setSession} go={go} say={say} />
  else if (parts[0] === 'masuk' || parts[0] === 'daftar') view = <Auth db={db} update={update} setSession={setSession} go={go} say={say} initial={parts[0]} />
  else if (parts[0] === 'lupa') view = <Forgot db={db} update={update} go={go} say={say} />
  else if (parts[0] === 'moderasi') view = <Moderation db={db} me={me} update={update} go={go} say={say} />
  else if (parts[0] === 'profil' && parts[1]) view = <Profile db={db} username={parts[1]} me={me} update={update} go={go} say={say} needLogin={needLogin} />
  else view = <Feed db={db} me={me} update={update} go={go} say={say} needLogin={needLogin} loading={loading} />

  const nav = [
    ['', '⌂', 'Beranda'], ['matkul', '▦', 'Mata Kuliah'], ['kelas', '🎓', 'Kelas'], ['statistik', '◔', 'Statistik'], ['tentang', '◎', 'Tentang & SDG 4'],
    ...(me && me.role !== 'user' ? [['moderasi', '🛡', 'Moderasi']] : []),
  ] as const
  return (
    <div className="shell">
      <header className="topbar">
        <button className="brand" onClick={() => go('')}><span className="logo">R</span><span>Ruang<b>Materi</b><small>Knowledge Hub Binusian</small></span></button>
        <div className="top-actions">
          <button className="icon-btn" aria-label="Ganti tema" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? '☀' : '☾'}</button>
          <button className="btn primary hide-mobile" onClick={() => (me ? go('baru') : needLogin())}>+ Buat Postingan</button>
          {me ? <>
            <button className="avatar" title={'u/' + me.username} onClick={() => go('profil/' + me.username)}>{me.name.slice(0, 2).toUpperCase()}</button>
            <button className="btn ghost" onClick={() => { setSession(null); localStorage.removeItem(KEY + '-session'); say('Sudah keluar. Sampai jumpa!'); go('') }}>Keluar</button>
          </> : <button className="btn primary" onClick={() => go('masuk')}>Masuk</button>}
        </div>
      </header>
      <div className="layout">
        <aside className="sidebar">
          {nav.map(([r, icon, label]) => <button key={r} className={route === r ? 'nav active' : 'nav'} onClick={() => go(r)}><span>{icon}</span>{label}</button>)}
          <button className="nav" onClick={() => (me ? go('baru') : needLogin())}><span>＋</span>Buat Postingan</button>
          <div className="side-note"><b>SDG 4 · Quality Education</b><p>Sharing information & knowledge hub untuk mahasiswa dan alumni Binusian, lintas angkatan. Komunitas tidak resmi, bukan situs resmi BINUS University.</p></div>
        </aside>
        <main className="main">{view}</main>
        <aside className="rail">
          <section className="card"><h3>Mata kuliah ramai</h3>{COURSES.map((c) => ({ c, n: db.posts.filter((p) => p.course === c.code && !p.hidden).length })).sort((a, b) => b.n - a.n).slice(0, 5).map(({ c, n }) => <button key={c.code} className="rail-row" onClick={() => go('matkul-detail/' + c.code)}><span>{c.name}<small>{c.code} · Semester {c.sem}</small></span><b>{n}</b></button>)}</section>
          <section className="card"><h3>Aturan singkat</h3><ul className="rules"><li>Diskusi dan arah belajar boleh, jawaban tugas jadi tidak.</li><li>Jangan unggah materi bajakan atau data pribadi.</li><li>Sebut sumber ringkasan buatanmu.</li><li>Sopan ke sesama Binusian.</li></ul></section>
        </aside>
      </div>
      <nav className="bottom-nav">
        <button onClick={() => go('')}>⌂<small>Beranda</small></button>
        <button onClick={() => go('matkul')}>▦<small>Matkul</small></button>
        <button className="fab" onClick={() => (me ? go('baru') : needLogin())}>＋</button>
        <button onClick={() => go('kelas')}>🎓<small>Kelas</small></button>
        <button onClick={() => (me ? go('profil/' + me.username) : go('masuk'))}>◎<small>{me ? 'Profil' : 'Masuk'}</small></button>
      </nav>
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  )
}

type Ctx = { db: DB; me: User | null; update: (fn: (d: DB) => DB) => void; go: (r: string) => void; say: (t: string) => void; needLogin: () => void }
const author = (db: DB, id: string) => db.users.find((u) => u.id === id)
const audit = (d: DB, actorId: string, action: string, target: string, reason?: string) => { d.audit.unshift({ id: uid(), actorId, action, target, reason, createdAt: Date.now() }) }

function PostCard({ p, ctx }: { p: Post; ctx: Ctx }) {
  const a = author(ctx.db, p.authorId)
  const up = ctx.db.votes[p.id]?.length ?? 0
  const down = ctx.db.downvotes?.[p.id]?.length ?? 0
  const score = up - down
  const myVote = ctx.me ? (ctx.db.votes[p.id]?.includes(ctx.me.id) ? 1 : ctx.db.downvotes?.[p.id]?.includes(ctx.me.id) ? -1 : 0) : 0
  const comments = ctx.db.comments.filter((c) => c.postId === p.id).length
  const vote = (dir: 1 | -1) => {
    if (!ctx.me) return ctx.needLogin()
    if (p.authorId === ctx.me.id) return ctx.say('Tidak bisa memberi vote pada postingan sendiri.')
    ctx.update((d) => {
      d.downvotes ??= {}
      const u = d.votes[p.id] ?? []; const dn = d.downvotes[p.id] ?? []
      d.votes[p.id] = dir === 1 && !u.includes(ctx.me!.id) ? [...u, ctx.me!.id] : u.filter((x) => x !== ctx.me!.id)
      d.downvotes[p.id] = dir === -1 && !dn.includes(ctx.me!.id) ? [...dn, ctx.me!.id] : dn.filter((x) => x !== ctx.me!.id)
      return d
    })
  }
  const share = async () => {
    const url = location.origin + location.pathname + '#/post/' + p.id
    try { await navigator.clipboard.writeText(url); ctx.say('Tautan disalin.') } catch { ctx.say(url) }
  }
  return (
    <article className="post-card reddit">
      <div className="vote-col" aria-label="Vote postingan">
        <button className={myVote === 1 ? 'vote-arrow active-up' : 'vote-arrow'} onClick={() => vote(1)} aria-pressed={myVote === 1} aria-label="Vote naik">▲</button>
        <b className="vote-score">{score}</b>
        <button className={myVote === -1 ? 'vote-arrow active-down' : 'vote-arrow'} onClick={() => vote(-1)} aria-pressed={myVote === -1} aria-label="Vote turun">▼</button>
      </div>
      <div className="post-main">
        <div className="post-meta">
          <button className="course-chip" onClick={() => ctx.go('matkul-detail/' + p.course)}>r/{courseName(p.course).replace(/\s+/g, '')}</button>
          <span>·</span>
          {a ? <button className="meta-author" onClick={() => ctx.go('profil/' + a.username)}>u/{a.username}</button> : <span>u/pengguna</span>}
          {a?.kind && <span className="badge b-kind">{a.kind}{a.level ? ' · ' + a.level : ''}</span>}
          {a?.trusted && <span className="trusted-badge">✓ Trusted</span>}
          <span>·</span><span>{ago(p.createdAt)}</span>
          <span className={'badge b-' + p.category}>{p.category}</span>
          <span className="badge">{p.scope ?? 'Akademik'}</span>
          <span>Semester {p.semester}</span>
          {p.seed && <span className="badge b-contoh">Contoh</span>}
          {p.classId && <button className="badge b-kelas" onClick={() => ctx.go('kelas-detail/' + p.classId)}>🎓 {ctx.db.classes.find((k) => k.id === p.classId)?.name.replace('[Contoh] ', '') ?? 'Kelas'}</button>}
          {p.status === 'pending' && <span className="badge b-pending">Menunggu moderasi</span>}
          {p.status === 'rejected' && <span className="badge b-hidden">Ditolak moderator</span>}
          {p.hidden && <span className="badge b-hidden">Disembunyikan</span>}
        </div>
        <h2><button className="title-link" onClick={() => ctx.go('post/' + p.id)}>{p.title}</button></h2>
        <p className="excerpt">{p.body}</p>
        <div className="post-foot">
          <button className="ghost-btn" onClick={() => ctx.go('post/' + p.id)}>💬 {comments} Komentar</button>
          <button className="ghost-btn" onClick={share}>↗ Bagikan</button>
          <span className="muted small">{up} naik · {down} turun</span>
        </div>
      </div>
    </article>
  )
}

function Feed({ fixedCourse, loading, ...ctx }: Ctx & { fixedCourse?: string; loading?: boolean }) {
  const [q, setQ] = useState(''); const [cat, setCat] = useState('Semua'); const [course, setCourse] = useState(fixedCourse ?? 'Semua')
  const [sem, setSem] = useState('Semua'); const [sort, setSort] = useState('terbaru'); const [scope, setScope] = useState('Semua')
  useEffect(() => { if (fixedCourse) setCourse(fixedCourse) }, [fixedCourse])
  const posts = useMemo(() => {
    let list = ctx.db.posts.filter((p) => (isApproved(p) && !p.hidden) || (ctx.me && ctx.me.role !== 'user') || ctx.me?.id === p.authorId)
    if (q.trim()) { const s = q.toLowerCase(); list = list.filter((p) => (p.title + p.body + courseName(p.course) + p.tags.join(' ')).toLowerCase().includes(s)) }
    if (cat !== 'Semua') list = list.filter((p) => p.category === cat)
    if (course !== 'Semua') list = list.filter((p) => p.course === course)
    if (sem !== 'Semua') list = list.filter((p) => p.semester === Number(sem))
    if (scope !== 'Semua') list = list.filter((p) => (p.scope ?? 'Akademik') === scope)
    return list.sort((a, b) => sort === 'dukungan' ? ((ctx.db.votes[b.id]?.length ?? 0) - (ctx.db.downvotes?.[b.id]?.length ?? 0)) - ((ctx.db.votes[a.id]?.length ?? 0) - (ctx.db.downvotes?.[a.id]?.length ?? 0)) : b.createdAt - a.createdAt)
  }, [ctx.db, q, cat, course, sem, sort, scope, ctx.me])
  return (
    <>
      <section className="hero">
        <p className="eyebrow">KNOWLEDGE HUB BINUSIAN · SDG 4 QUALITY EDUCATION</p>
        <h1>{fixedCourse ? courseName(fixedCourse) : 'Teori kuliah ketemu praktik industri, di sini.'}</h1>
        <p>{fixedCourse ? `${fixedCourse} · diskusi, ringkasan, dan tanya jawab mata kuliah ini.` : 'Forum tanya jawab dan kumpulan materi mahasiswa serta alumni Binusian lintas angkatan — akademik maupun non-akademik, terbuka dan gampang dicari lagi.'}</p>
        <div className="search-box"><span>⌕</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari materi, tugas, kata kunci…" aria-label="Cari postingan" /></div>
      </section>
      <div className="filters">
        <div className="chips">{['Semua', ...CATEGORIES].map((c) => <button key={c} className={cat === c ? 'chip active' : 'chip'} onClick={() => setCat(c)}>{c}</button>)}</div>
        <div className="filter-row">
          <select value={course} onChange={(e) => setCourse(e.target.value)} aria-label="Filter mata kuliah"><option>Semua</option>{COURSES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select>
          <select value={sem} onChange={(e) => setSem(e.target.value)} aria-label="Filter semester"><option>Semua</option>{[1,2,3,4,5,6,7,8].map((s) => <option key={s} value={s}>Semester {s}</option>)}</select>
          <select value={scope} onChange={(e) => setScope(e.target.value)} aria-label="Filter lingkup"><option>Semua</option><option>Akademik</option><option>Non-akademik</option></select>
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Urutkan"><option value="terbaru">Terbaru</option><option value="dukungan">Skor vote tertinggi</option></select>
        </div>
      </div>
      {loading ? <>{[1,2,3].map((i) => <div key={i} className="skeleton" aria-hidden="true"><i /><i /><i /></div>)}</>
        : posts.length ? posts.map((p) => <PostCard key={p.id} p={p} ctx={ctx} />)
        : <div className="card empty"><h3>Tidak ada postingan yang cocok</h3><p>Coba longgarkan filter, atau jadi yang pertama membuka diskusi.</p><button className="btn primary" onClick={() => (ctx.me ? ctx.go('baru') : ctx.needLogin())}>Buat Postingan</button></div>}
    </>
  )
}

function Detail({ id, ...ctx }: Ctx & { id: string }) {
  const [body, setBody] = useState(''); const [reason, setReason] = useState(''); const [replyTo, setReplyTo] = useState<string | undefined>(undefined)
  const p = ctx.db.posts.find((x) => x.id === id)
  if (!p) return <div className="card empty"><h3>Postingan tidak ditemukan</h3><button className="btn primary" onClick={() => ctx.go('')}>Kembali ke Beranda</button></div>
  if (!isApproved(p) && !(ctx.me && (ctx.me.role !== 'user' || ctx.me.id === p.authorId)))
    return <div className="card empty"><h3>{p.status === 'rejected' ? 'Postingan ditolak moderator' : 'Postingan menunggu moderasi'}</h3><p>{p.status === 'rejected' ? 'Alasan: ' + (p.rejectReason || 'melanggar aturan forum') + '.' : 'Postingan baru ditinjau moderator sebelum tampil di Knowledge Hub.'}</p></div>
  if (p.hidden && !(ctx.me && (ctx.me.role !== 'user' || ctx.me.id === p.authorId)))
    return <div className="card empty"><h3>Postingan disembunyikan moderator</h3><p>Alasan: {p.hideReason || 'melanggar aturan forum'}.</p></div>
  const comments = ctx.db.comments.filter((c) => c.postId === id).sort((a, b) => a.createdAt - b.createdAt)
  const own = ctx.me?.id === p.authorId
  const send = () => {
    if (!ctx.me) return ctx.needLogin()
    if (body.trim().length < 2) return ctx.say('Komentar terlalu pendek.')
    ctx.update((d) => { d.comments.push({ id: uid(), postId: id, authorId: ctx.me!.id, body: body.trim(), createdAt: Date.now(), parentId: replyTo }); return d })
    setBody(''); setReplyTo(undefined); ctx.say('Komentar terkirim.')
  }
  return (
    <>
      <button className="back" onClick={() => ctx.go('')}>← Beranda</button>
      <PostCard p={p} ctx={ctx} />
      <section className="card detail-body"><h3>Isi postingan</h3><p>{p.body}</p>
        {p.tags.length > 0 && <p className="tags">{p.tags.map((t) => <span key={t}>#{t}</span>)}</p>}
        {p.editedAt && <small>Diedit {ago(p.editedAt)}</small>}
        <div className="actions">
          {own && <><button className="btn ghost" onClick={() => ctx.go('edit/' + p.id)}>Edit</button>
          <button className="btn danger" onClick={() => { if (confirm('Hapus postingan ini?')) { ctx.update((d) => { d.posts = d.posts.filter((x) => x.id !== id); d.comments = d.comments.filter((c) => c.postId !== id); return d }); ctx.say('Postingan dihapus.'); ctx.go('') } }}>Hapus</button></>}
          {ctx.me && ctx.me.role !== 'user' && !p.hidden && <span className="mod-inline"><input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Alasan sembunyikan (min. 5 karakter)" />
            <button className="btn danger" onClick={() => { if (reason.trim().length < 5) return ctx.say('Alasan minimal 5 karakter.'); ctx.update((d) => { const x = d.posts.find((y) => y.id === id)!; x.hidden = true; x.hideReason = reason.trim(); return d }); ctx.say('Postingan disembunyikan.') }}>Sembunyikan</button></span>}
          {ctx.me && ctx.me.role !== 'user' && p.hidden && <button className="btn primary" onClick={() => { ctx.update((d) => { const x = d.posts.find((y) => y.id === id)!; x.hidden = false; x.hideReason = undefined; return d }); ctx.say('Postingan ditampilkan lagi.') }}>Tampilkan lagi</button>}
        </div>
      </section>
      <section className="card"><h3>Komentar ({comments.length})</h3>
        {comments.filter((c) => !c.parentId).map((c) => {
          const renderComment = (cm: Comment, depth: number): React.ReactNode => { const a = author(ctx.db, cm.authorId); return (
            <div key={cm.id} className="comment" style={{ marginLeft: Math.min(depth, 4) * 22 }}>
              <b>{a ? 'u/' + a.username : 'pengguna'}</b>{a?.kind && <span className="badge b-kind">{a.kind}</span>}<small>{ago(cm.createdAt)}</small><p>{cm.body}</p>
              <span className="comment-actions">
                <button className="link-btn" onClick={() => { if (!ctx.me) return ctx.needLogin(); setReplyTo(cm.id) }}>Balas</button>
                {(ctx.me?.id === cm.authorId || (ctx.me && ctx.me.role !== 'user')) && <button className="link-danger" onClick={() => ctx.update((d) => { d.comments = d.comments.filter((x) => x.id !== cm.id && x.parentId !== cm.id); return d })}>Hapus</button>}
              </span>
              {comments.filter((x) => x.parentId === cm.id).map((child) => renderComment(child, depth + 1))}
            </div>) }
          return renderComment(c, 0)
        })}
        {!comments.length && <p className="muted">Belum ada komentar. Buka diskusinya.</p>}
        {replyTo && <p className="muted">Membalas komentar u/{author(ctx.db, comments.find((c) => c.id === replyTo)?.authorId ?? '')?.username} <button className="link-btn" onClick={() => setReplyTo(undefined)}>batal</button></p>}
        <div className="comment-box"><textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder={ctx.me ? 'Tulis komentar yang membantu…' : 'Masuk untuk berkomentar'} rows={3} />
        <button className="btn primary" onClick={send}>Kirim Komentar</button></div>
      </section>
    </>
  )
}

function PostForm({ db, me, update, go, say, editId }: { db: DB; me: User; update: Ctx['update']; go: Ctx['go']; say: Ctx['say']; editId?: string }) {
  const existing = editId ? db.posts.find((p) => p.id === editId) : undefined
  const [title, setTitle] = useState(existing?.title ?? ''); const [body, setBody] = useState(existing?.body ?? '')
  const [course, setCourse] = useState(existing?.course ?? COURSES[0].code); const [category, setCategory] = useState<Category>(existing?.category ?? 'Diskusi')
  const [semester, setSemester] = useState(existing?.semester ?? me.semester); const [scope, setScope] = useState<'Akademik' | 'Non-akademik'>(existing?.scope ?? 'Akademik'); const [tags, setTags] = useState(existing?.tags.join(', ') ?? ''); const [classId, setClassId] = useState(existing?.classId ?? new URLSearchParams(location.hash.split('?')[1] ?? '').get('kelas') ?? '')
  if (editId && (!existing || existing.authorId !== me.id)) return <div className="card empty"><h3>Tidak bisa mengedit postingan ini</h3></div>
  const submit = () => {
    if (title.trim().length < 8) return say('Judul minimal 8 karakter.')
    if (body.trim().length < 20) return say('Isi minimal 20 karakter, jelaskan konteksnya.')
    const tagList = tags.split(',').map((t) => t.trim().toLowerCase().replace(/^#/, '')).filter(Boolean).slice(0, 5)
    if (existing) {
      update((d) => { const p = d.posts.find((x) => x.id === existing.id)!; Object.assign(p, { title: title.trim(), body: body.trim(), course, category, semester, scope, tags: tagList, classId: classId || undefined, editedAt: Date.now(), status: autoApprove(me) ? 'approved' : 'pending' }); return d })
      say(autoApprove(me) ? 'Postingan diperbarui.' : 'Perubahan dikirim, menunggu tinjauan moderator.'); go('post/' + existing.id)
    } else {
      const id = uid()
      update((d) => { d.posts.unshift({ id, title: title.trim(), body: body.trim(), course, category, semester, scope, authorId: me.id, createdAt: Date.now(), tags: tagList, classId: classId || undefined, status: autoApprove(me) ? 'approved' : 'pending' }); audit(d, me.id, autoApprove(me) ? 'post_published' : 'post_submitted_review', title.trim()); return d })
      say(autoApprove(me) ? 'Postingan diterbitkan.' : 'Postingan masuk antrean moderator dan tampil setelah disetujui.'); go('post/' + id)
    }
  }
  return (
    <section className="card form-card"><h1>{existing ? 'Edit Postingan' : 'Buat Postingan'}</h1>
      <p className="muted">Bagikan ringkasan buatanmu, tanya arah belajar, atau buka diskusi akademik dan non-akademik. Postingan pengguna biasa ditinjau moderator sebelum tampil; Trusted, alumni, moderator, dan admin langsung terbit. Jangan unggah materi bajakan atau jawaban tugas jadi.</p>
      <label>Judul<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Contoh: Ringkasan ERD sebelum kuis" /></label>
      <div className="grid2">
        <label>Mata kuliah<select value={course} onChange={(e) => setCourse(e.target.value)}>{COURSES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
        <label>Lingkup<select value={scope} onChange={(e) => setScope(e.target.value as 'Akademik' | 'Non-akademik')}><option>Akademik</option><option>Non-akademik</option></select></label>
        <label>Kategori<select value={category} onChange={(e) => setCategory(e.target.value as Category)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Semester<select value={semester} onChange={(e) => setSemester(Number(e.target.value))}>{[1,2,3,4,5,6,7,8].map((s) => <option key={s} value={s}>Semester {s}</option>)}</select></label>
        <label>Postingan di kelas (opsional)<select value={classId} onChange={(e) => setClassId(e.target.value)}><option value="">Forum umum</option>{db.classes.filter((k) => k.ownerId === me.id || db.classMembers[k.id]?.includes(me.id)).map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></label>
        <label>Tag (pisah koma)<input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="kuis, ringkasan" /></label>
      </div>
      <label>Isi<textarea rows={8} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Tulis konteks, yang sudah kamu coba, dan pertanyaan spesifikmu…" /></label>
      <button className="btn primary big" onClick={submit}>{existing ? 'Simpan Perubahan' : autoApprove(me) ? 'Terbitkan Postingan' : 'Kirim untuk Ditinjau Moderator'}</button>
    </section>
  )
}

function Courses({ db, go }: { db: DB; go: Ctx['go'] }) {
  const [q, setQ] = useState('')
  const list = COURSES.filter((c) => (c.name + c.code).toLowerCase().includes(q.toLowerCase()))
  return (<><section className="hero"><p className="eyebrow">MATA KULIAH</p><h1>Pilih ruang diskusimu</h1>
    <div className="search-box"><span>⌕</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama atau kode mata kuliah…" /></div></section>
    <div className="course-grid">{list.map((c) => { const n = db.posts.filter((p) => p.course === c.code && !p.hidden).length
      return <button key={c.code} className="course-card" onClick={() => go('matkul-detail/' + c.code)}><small>{c.code} · Semester {c.sem}</small><h3>{c.name}</h3><p>{n} postingan</p></button> })}</div></>)
}

function Stats({ db }: { db: DB }) {
  const visible = db.posts.filter((p) => !p.hidden && isApproved(p))
  const maxCat = Math.max(1, ...CATEGORIES.map((c) => visible.filter((p) => p.category === c).length))
  return (<><section className="hero"><p className="eyebrow">STATISTIK</p><h1>Forum dalam angka</h1><p>Angka dari data forum ini, termasuk postingan contoh berlabel.</p></section>
    <div className="stat-grid">
      <div className="card stat"><b>{visible.length}</b><span>Postingan</span></div>
      <div className="card stat"><b>{db.comments.length}</b><span>Komentar</span></div>
      <div className="card stat"><b>{db.users.length}</b><span>Akun terdaftar</span></div>
      <div className="card stat"><b>{Object.values(db.votes).reduce((a, v) => a + v.length, 0)}</b><span>Dukungan</span></div>
    </div>
    <section className="card"><h3>Postingan per kategori</h3>{CATEGORIES.map((c) => { const n = visible.filter((p) => p.category === c).length
      return <div key={c} className="bar-row"><span>{c}</span><div className="bar"><i style={{ width: (n / maxCat) * 100 + '%' }} /></div><b>{n}</b></div> })}</section>
    <section className="card"><h3>Mata kuliah teraktif</h3>{COURSES.map((c) => ({ c, n: visible.filter((p) => p.course === c.code).length })).sort((a, b) => b.n - a.n).slice(0, 5).map(({ c, n }) => <div key={c.code} className="bar-row"><span>{c.name}</span><b>{n} postingan</b></div>)}</section></>)
}

function Profile({ username, ...ctx }: Ctx & { username: string }) {
  const u = ctx.db.users.find((x) => x.username === username)
  if (!u) return <div className="card empty"><h3>Profil tidak ditemukan</h3></div>
  const posts = ctx.db.posts.filter((p) => p.authorId === u.id && (!p.hidden || ctx.me?.id === u.id))
  const followers = followerCount(ctx.db, u.id)
  const following = Object.values(ctx.db.follows).filter((v) => v.includes(u.id)).length
  const isFollowing = !!ctx.me && (ctx.db.follows[u.id]?.includes(ctx.me.id) ?? false)
  const toggleFollow = () => { if (!ctx.me) return ctx.needLogin(); ctx.update((d) => { const v = d.follows[u.id] ?? []; d.follows[u.id] = v.includes(ctx.me!.id) ? v.filter((x) => x !== ctx.me!.id) : [...v, ctx.me!.id]; return d }); ctx.say(isFollowing ? 'Berhenti mengikuti u/' + u.username : 'Mengikuti u/' + u.username) }
  return (<><section className="card profile-head"><span className="avatar big-avatar">{u.name.slice(0, 2).toUpperCase()}</span>
    <div><h1>{u.name}{u.trusted && <span className="trusted-badge big">✓ Trusted</span>}</h1><p>u/{u.username} · {u.kind ?? 'Mahasiswa'}{u.level ? ' · ' + u.level : ''} · Semester {u.semester} · {u.role === 'user' ? 'Warga' : u.role}{u.adminVerified ? ' · ✓ Terverifikasi admin' : ''}</p>
    <p className="follow-stats"><b>{followers}</b> follower · <b>{following}</b> mengikuti</p>
    {ctx.me?.id !== u.id && <button className={isFollowing ? 'btn ghost' : 'btn primary'} onClick={toggleFollow}>{isFollowing ? 'Mengikuti ✓' : 'Ikuti'}</button>}
    </div></section>
    <section className="card"><h3>Syarat Buka Kelas</h3>
      {canOpenClass(ctx.db, u)
        ? <p className="muted">✓ Memenuhi syarat{u.trusted ? ' lewat badge Trusted' : followers >= CLASS_FOLLOWER_THRESHOLD ? ` lewat ${followers} follower` : ' lewat role moderator/admin'}. Bisa membuka kelas.</p>
        : <><p className="muted">Butuh badge Trusted dari admin <b>atau</b> {CLASS_FOLLOWER_THRESHOLD} follower. Progres: {followers}/{CLASS_FOLLOWER_THRESHOLD} follower.</p>
          <div className="bar progress"><i style={{ width: Math.min(100, followers / CLASS_FOLLOWER_THRESHOLD * 100) + '%' }} /></div></>}
      {ctx.me?.id === u.id && <button className="btn primary" style={{ marginTop: 12 }} onClick={() => ctx.go('buka-kelas')}>🎓 Buka Kelas</button>}
    </section>
    <h2 className="section-title">Postingan ({posts.length})</h2>
    {posts.length ? posts.map((p) => <PostCard key={p.id} p={p} ctx={ctx} />) : <div className="card empty">Belum ada postingan.</div>}</>)
}

function Moderation({ db, me, update, go, say }: { db: DB; me: User | null; update: Ctx['update']; go: Ctx['go']; say: Ctx['say'] }) {
  const [reason, setReason] = useState<Record<string, string>>({})
  const [tab, setTab] = useState('antrean')
  if (!me || me.role === 'user') return <div className="card empty"><h3>Khusus moderator dan admin</h3><p>Masuk dengan akun moderator/admin untuk membuka panel ini.</p><button className="btn primary" onClick={() => go('masuk')}>Masuk</button></div>
  const hidePost = (post: Post) => {
    if ((reason[post.id] ?? '').trim().length < 5) return say('Alasan minimal 5 karakter.')
    update((d) => { const x = d.posts.find((y) => y.id === post.id)!; x.hidden = true; x.hideReason = reason[post.id].trim(); audit(d, me.id, 'post_hidden', post.title, x.hideReason); return d }); say('Postingan disembunyikan.')
  }
  return (<><section className="hero"><p className="eyebrow">PANEL ADMIN</p><h1>Moderasi & Role</h1><p>Warga, Trusted, Moderator, Admin. Semua tindakan tercatat di audit.</p></section>
    <div className="chips">{[['antrean','Antrean Moderasi'],['postingan','Postingan'],['komentar','Komentar'],['pengguna','Pengguna & Role'],['audit','Log Keamanan & Audit'],...(me.role === 'admin' ? [['sistem','Sistem & Backup']] : [])].map(([k,l]) => <button key={k} className={tab===k?'chip active':'chip'} onClick={() => setTab(k)}>{l}</button>)}</div>
    {tab === 'antrean' && (db.posts.filter((x) => x.status === 'pending').length ? db.posts.filter((x) => x.status === 'pending').map((post) => <div key={post.id} className="card mod-row"><div><b>{post.title}</b><small>{courseName(post.course)} · {post.category} · {post.scope ?? 'Akademik'} · u/{author(db, post.authorId)?.username} · {ago(post.createdAt)}</small><small>{post.body.slice(0, 180)}</small></div>
      <span className="mod-inline"><button className="btn primary" onClick={() => { update((d) => { const x = d.posts.find((y) => y.id === post.id)!; x.status = 'approved'; audit(d, me.id, 'post_approved', post.title); return d }); say('Postingan disetujui dan tampil di Knowledge Hub.') }}>Setujui</button>
      <input value={reason[post.id] ?? ''} onChange={(e) => setReason({ ...reason, [post.id]: e.target.value })} placeholder="Alasan tolak (min. 5)" />
      <button className="btn danger" onClick={() => { if ((reason[post.id] ?? '').trim().length < 5) return say('Alasan penolakan minimal 5 karakter.'); update((d) => { const x = d.posts.find((y) => y.id === post.id)!; x.status = 'rejected'; x.rejectReason = reason[post.id].trim(); audit(d, me.id, 'post_rejected', post.title, x.rejectReason); return d }); say('Postingan ditolak.') }}>Tolak</button></span></div>)
      : <div className="card empty">Antrean kosong. Semua postingan sudah ditinjau.</div>)}
    {tab === 'postingan' && db.posts.map((post) => <div key={post.id} className="card mod-row"><div><b>{post.title}</b><small>{courseName(post.course)} · {post.category} · u/{author(db, post.authorId)?.username}{post.hidden ? ` · Disembunyikan: ${post.hideReason}` : ''}</small></div>
      {post.hidden
        ? <button className="btn primary" onClick={() => { update((d) => { const x = d.posts.find((y) => y.id === post.id)!; x.hidden = false; x.hideReason = undefined; audit(d, me.id, 'post_unhidden', post.title); return d }); say('Ditampilkan lagi.') }}>Tampilkan</button>
        : <span className="mod-inline"><input value={reason[post.id] ?? ''} onChange={(e) => setReason({ ...reason, [post.id]: e.target.value })} placeholder="Alasan (min. 5)" />
          <button className="btn danger" onClick={() => hidePost(post)}>Sembunyikan</button></span>}
    </div>)}
    {tab === 'komentar' && (db.comments.length ? db.comments.map((c) => <div key={c.id} className="card mod-row"><div><b>u/{author(db, c.authorId)?.username}</b><small>{c.body}</small></div>
      <span className="mod-inline"><input value={reason[c.id] ?? ''} onChange={(e) => setReason({ ...reason, [c.id]: e.target.value })} placeholder="Alasan hapus (min. 5)" />
      <button className="btn danger" onClick={() => { if ((reason[c.id] ?? '').trim().length < 5) return say('Alasan minimal 5 karakter.'); update((d) => { d.comments = d.comments.filter((x) => x.id !== c.id); audit(d, me.id, 'comment_removed', c.body.slice(0, 60), reason[c.id].trim()); return d }); say('Komentar dihapus.') }}>Hapus</button></span></div>)
      : <div className="card empty">Tidak ada komentar.</div>)}
    {tab === 'pengguna' && db.users.map((u) => <div key={u.id} className="card mod-row"><div><b>{u.name}{u.trusted && <span className="trusted-badge">✓ Trusted</span>}</b>
      <small>u/{u.username} · {u.kind ?? 'Mahasiswa'}{u.level ? ' · ' + u.level : ''} · {u.role === 'user' ? 'Warga' : u.role} · {followerCount(db, u.id)} follower · Semester {u.semester}{u.adminVerified ? ' · ✓ Terverifikasi admin' : ' · Belum diverifikasi admin'}</small></div>
      {me.role === 'admin' && u.id !== me.id ? <span className="mod-inline">
        <button className="btn ghost" onClick={() => { update((d) => { const x = d.users.find((y) => y.id === u.id)!; x.adminVerified = !x.adminVerified; audit(d, me.id, x.adminVerified ? 'user_verified' : 'user_unverified', 'u/' + u.username); return d }); say(u.adminVerified ? 'Verifikasi admin dicabut.' : 'Pengguna diverifikasi admin.') }}>{u.adminVerified ? 'Cabut Verifikasi' : 'Verifikasi Pengguna'}</button>
        <button className="btn ghost" onClick={() => { update((d) => { const x = d.users.find((y) => y.id === u.id)!; x.trusted = !x.trusted; audit(d, me.id, x.trusted ? 'trusted_granted' : 'trusted_revoked', 'u/' + u.username); return d }); say(u.trusted ? 'Badge Trusted dicabut.' : 'Badge Trusted diberikan.') }}>{u.trusted ? 'Cabut Trusted' : 'Jadikan Trusted'}</button>
        <select value={u.role} aria-label={'Role u/' + u.username} onChange={(e) => { const role = e.target.value as Role; update((d) => { const x = d.users.find((y) => y.id === u.id)!; x.role = role; audit(d, me.id, 'role_changed', 'u/' + u.username, role); return d }); say('Role diperbarui.') }}>
          <option value="user">Warga</option><option value="moderator">Moderator</option><option value="admin">Admin</option></select>
      </span> : <small className="muted">{u.id === me.id ? 'Akunmu' : 'Promosi hanya oleh admin'}</small>}
    </div>)}
    {tab === 'sistem' && me.role === 'admin' && <SystemPanel db={db} me={me} update={update} say={say} />}
    {tab === 'audit' && (db.audit.length ? db.audit.map((a) => <div key={a.id} className="card mod-row"><div><b>{a.action}</b><small>{a.target}{a.reason ? ' · ' + a.reason : ''} · oleh u/{author(db, a.actorId)?.username} · {ago(a.createdAt)}</small></div></div>)
      : <div className="card empty">Belum ada catatan audit.</div>)}
  </>)
}

function EmailField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const domains = ['@binus.ac.id', '@gmail.com', '@outlook.com']
  const at = value.indexOf('@')
  const local = at >= 0 ? value.slice(0, at) : value
  const domain = at >= 0 ? value.slice(at) : '@binus.ac.id'
  const [custom, setCustom] = useState(!domains.includes(domain))
  const set = (l: string, d: string) => onChange(l.trim() + d)
  return (
    <div className="field"><span>Email</span>
      <div className="email-row">
        <input value={local} onChange={(e) => {
          const v = e.target.value
          if (v.includes('@')) { onChange(v.trim()); setCustom(!domains.some((d) => v.endsWith(d))) }
          else set(v, custom ? domain : domain)
        }} placeholder="nama.kamu" autoComplete="email" />
        {custom
          ? <input value={domain} onChange={(e) => set(local, e.target.value.startsWith('@') ? e.target.value : '@' + e.target.value)} aria-label="Domain email" />
          : <span className="domain-lock">{domain}</span>}
      </div>
      <div className="chips small">
        {domains.map((d) => <button type="button" key={d} className={!custom && domain === d ? 'chip active' : 'chip'} onClick={() => { setCustom(false); set(local, d) }}>{d === '@binus.ac.id' ? 'Binusian' : d.slice(1)}</button>)}
        <button type="button" className={custom ? 'chip active' : 'chip'} onClick={() => setCustom(true)}>Lainnya</button>
      </div>
      <small className="muted">Email Binusian memakai domain @binus.ac.id. Atau tempel email lengkap.</small>
    </div>
  )
}

function Auth({ db, update, setSession, go, say, initial }: { db: DB; update: Ctx['update']; setSession: (s: string) => void; go: Ctx['go']; say: Ctx['say']; initial?: string }) {
  const [mode, setMode] = useState(initial === 'daftar' ? 'daftar' : 'masuk')
  const [name, setName] = useState(''); const [username, setUsername] = useState('')
  const [email, setEmail] = useState('@binus.ac.id'); const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('')
  const [semester, setSemester] = useState(1); const [kind, setKind] = useState<UserKind>('Mahasiswa'); const [level, setLevel] = useState('Freshman'); const [otp, setOtp] = useState(''); const [pending, setPending] = useState<{ user: User; code: string } | null>(null)
  const [hint, setHint] = useState('')
  const timer = useRef<number>(0)
  const debouncedHint = (t: string) => { clearTimeout(timer.current); timer.current = window.setTimeout(() => setHint(t), 500) }
  const login = async () => {
    const u = db.users.find((x) => x.email === email.toLowerCase())
    if (!u || (await hash(pw, u.salt)) !== u.passHash) { if (u) update((d) => { audit(d, u.id, 'login_failed', 'u/' + u.username); return d }); return say('Email atau kata sandi salah.') }
    update((d) => { audit(d, u.id, 'login_success', 'u/' + u.username); return d })
    setSession(u.id); localStorage.setItem(KEY + '-session', u.id); say('Selamat datang, ' + u.name + '.'); go('')
  }
  const register = async () => {
    if (name.trim().length < 2) return say('Nama belum diisi.')
    if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) return say('Username 3-32 karakter: huruf kecil, angka, titik, garis bawah.')
    if (db.users.some((u) => u.username === username)) return say('Username sudah dipakai.')
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return say('Format email belum benar.')
    if (db.users.some((u) => u.email === email.toLowerCase())) return say('Email sudah terdaftar. Coba masuk.')
    if (pw.length < 8) return say('Kata sandi minimal 8 karakter.')
    if (pw !== pw2) return say('Konfirmasi kata sandi belum sama.')
    const salt = uid()
    const user: User = { id: uid(), name: name.trim(), username, email: email.toLowerCase(), salt, passHash: await hash(pw, salt), role: 'user', semester, verified: false, kind, level }
    const code = String(Math.floor(100000 + Math.random() * 900000))
    setPending({ user, code }); say('Kode verifikasi dibuat.')
  }
  const verify = () => {
    if (!pending) return
    if (otp.trim() !== pending.code) return say('Kode verifikasi salah.')
    const user = { ...pending.user, verified: true }
    update((d) => { d.users.push(user); return d })
    setSession(user.id); localStorage.setItem(KEY + '-session', user.id); say('Akun terverifikasi. Selamat datang!'); go('')
  }
  return (
    <section className="card form-card auth-card">
      <h1>{mode === 'masuk' ? 'Masuk ke RuangMateri' : 'Daftar jadi Binusian di sini'}</h1>
      <p className="muted">Forum komunitas tidak resmi. Data akun tersimpan aman ter-hash di perangkat ini pada versi awal.</p>
      <div className="tabs"><button className={mode === 'masuk' ? 'active' : ''} onClick={() => setMode('masuk')}>Masuk</button><button className={mode === 'daftar' ? 'active' : ''} onClick={() => setMode('daftar')}>Daftar</button></div>
      {pending ? <>
        <div className="notice">Mode demo lokal: kode verifikasi untuk <b>{pending.user.email}</b> adalah <b className="mono">{pending.code}</b>. Di versi server, kode ini dikirim ke email.</div>
        <label>Kode verifikasi 6 digit<input value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" placeholder="123456" /></label>
        <button className="btn primary big" onClick={verify}>Verifikasi & Masuk</button>
      </> : <>
        {mode === 'daftar' && <>
          <label>Nama tampilan<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nama kamu" /></label>
          <label>Username<input value={username} onChange={(e) => { const v = e.target.value.toLowerCase(); setUsername(v); debouncedHint(v && !/^[a-z0-9][a-z0-9._-]{2,31}$/.test(v) ? 'Username belum sesuai format.' : db.users.some((u) => u.username === v) ? 'Username sudah dipakai.' : v ? 'Username tersedia.' : '') }} placeholder="nama.kamu" /></label>
          <label>Saya adalah<select value={kind} onChange={(e) => { const k = e.target.value as UserKind; setKind(k); setLevel(k === 'Alumni' ? 'Alumni Praktisi' : k === 'Kampus' ? 'Institusi Kampus' : 'Freshman') }}><option>Mahasiswa</option><option>Alumni</option><option>Kampus</option></select></label>
          <label>Tingkat<select value={level} onChange={(e) => setLevel(e.target.value)}>{(kind === 'Mahasiswa' ? ['Freshman','Junior','Senior'] : kind === 'Alumni' ? ['Alumni Praktisi'] : ['Institusi Kampus','Program Studi','Dosen']).map((l) => <option key={l}>{l}</option>)}</select></label>
          <label>Semester<select value={semester} onChange={(e) => setSemester(Number(e.target.value))}>{[1,2,3,4,5,6,7,8].map((s) => <option key={s} value={s}>Semester {s}</option>)}</select></label>
        </>}
        <EmailField value={email} onChange={setEmail} />
        <label>Kata sandi<input type="password" value={pw} onChange={(e) => { setPw(e.target.value); if (mode === 'daftar') debouncedHint(e.target.value.length >= 8 ? 'Kata sandi cukup panjang.' : 'Kata sandi minimal 8 karakter.') }} autoComplete={mode === 'masuk' ? 'current-password' : 'new-password'} /></label>
        {mode === 'daftar' && <label>Konfirmasi kata sandi<input type="password" value={pw2} onChange={(e) => { setPw2(e.target.value); debouncedHint(!e.target.value ? '' : pw.startsWith(e.target.value) || e.target.value === pw ? (e.target.value === pw ? 'Konfirmasi sama.' : '') : 'Konfirmasi belum sama.') }} autoComplete="new-password" /></label>}
        {hint && <p className="hint" aria-live="polite">{hint}</p>}
        <button className="btn primary big" onClick={mode === 'masuk' ? login : register}>{mode === 'masuk' ? 'Masuk' : 'Daftar & Kirim Kode Verifikasi'}</button>
        {mode === 'masuk' && <button className="forgot-link" onClick={() => go('lupa')}>Lupa kata sandi?</button>}
        <div className="demo-box"><b>Akun contoh</b><span>mahasiswa@binus.ac.id / mhs12345</span><span>moderator@binus.ac.id / mod12345</span><span>admin@binus.ac.id / admin123</span><span>alumni@binus.ac.id / alumni123</span></div>
      </>}
    </section>
  )
}

function Forgot({ db, update, go, say }: { db: DB; update: Ctx['update']; go: Ctx['go']; say: Ctx['say'] }) {
  const [email, setEmail] = useState('@binus.ac.id'); const [code, setCode] = useState(''); const [sent, setSent] = useState('')
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('')
  const request = () => {
    const u = db.users.find((x) => x.email === email.toLowerCase())
    const c = String(Math.floor(100000 + Math.random() * 900000))
    setSent(u ? c : ''); say('Jika email punya akun, kode reset dibuat.')
  }
  const reset = async () => {
    const u = db.users.find((x) => x.email === email.toLowerCase())
    if (!u || !sent || code.trim() !== sent) return say('Kode reset salah atau kedaluwarsa.')
    if (pw.length < 8) return say('Kata sandi baru minimal 8 karakter.')
    if (pw !== pw2) return say('Konfirmasi kata sandi belum sama.')
    const salt = uid(); const passHash = await hash(pw, salt)
    update((d) => { const x = d.users.find((y) => y.id === u.id)!; x.salt = salt; x.passHash = passHash; return d })
    say('Kata sandi berhasil diganti. Masuk dengan kata sandi baru.'); go('masuk')
  }
  return (
    <section className="card form-card auth-card"><h1>Lupa kata sandi</h1>
      <p className="muted">Masukkan email akunmu. Respons selalu sama agar keberadaan akun tidak bocor.</p>
      <EmailField value={email} onChange={setEmail} />
      <button className="btn ghost big" onClick={request}>Buat Kode Reset</button>
      {sent && <div className="notice">Mode demo lokal: kode resetmu <b className="mono">{sent}</b>. Di versi server, kode dikirim ke email dan berlaku singkat.</div>}
      <label>Kode reset<input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" /></label>
      <label>Kata sandi baru<input type="password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
      <label>Konfirmasi kata sandi baru<input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>
      <button className="btn primary big" onClick={reset}>Ganti Kata Sandi</button>
      <button className="forgot-link" onClick={() => go('masuk')}>Kembali masuk</button>
    </section>
  )
}

function Classes(ctx: Ctx) {
  const { db, me } = ctx
  const followers = me ? followerCount(db, me.id) : 0
  return (<>
    <section className="hero"><p className="eyebrow">KELAS KOMUNITAS</p><h1>Belajar bareng di kelas Binusian</h1>
      <p>Kelas dibuka oleh pengguna Trusted atau yang follower-nya mencapai {CLASS_FOLLOWER_THRESHOLD}. Anggota bisa join dan posting materi di dalam kelas.</p></section>
    <section className="card"><h3>Syarat Buka Kelas</h3>
      {!me ? <><p className="muted">Masuk dulu untuk melihat progresmu.</p><button className="btn primary" onClick={() => ctx.go('masuk')}>Masuk</button></>
      : canOpenClass(db, me) ? <><p className="muted">✓ Kamu memenuhi syarat{me.trusted ? ' lewat badge Trusted' : followers >= CLASS_FOLLOWER_THRESHOLD ? ` lewat ${followers} follower` : ' lewat role moderator/admin'}.</p>
          <button className="btn primary" onClick={() => ctx.go('buka-kelas')}>🎓 Buka Kelas Baru</button></>
      : <><p className="muted">Butuh badge <b>Trusted</b> dari admin <b>atau</b> <b>{CLASS_FOLLOWER_THRESHOLD} follower</b>. Progresmu: {followers}/{CLASS_FOLLOWER_THRESHOLD} follower.</p>
          <div className="bar progress"><i style={{ width: Math.min(100, followers / CLASS_FOLLOWER_THRESHOLD * 100) + '%' }} /></div>
          <p className="muted">Bagikan postingan bermanfaat dan ikuti pengguna lain untuk menumbuhkan follower.</p></>}
    </section>
    <div className="course-grid">{db.classes.map((k) => { const owner = author(db, k.ownerId); const members = db.classMembers[k.id]?.length ?? 0
      const posts = db.posts.filter((p) => p.classId === k.id && !p.hidden).length
      return <button key={k.id} className="course-card" onClick={() => ctx.go('kelas-detail/' + k.id)}>
        <small>{courseName(k.course)}{k.seed ? ' · Contoh' : ''}</small><h3>{k.name}</h3><p>{k.desc}</p>
        <p>👥 {members} anggota · 📝 {posts} postingan · u/{owner?.username}{owner?.trusted ? ' ✓ Trusted' : ''}</p>{k.schedule && <p>🗓 {k.schedule} · 🎟 Booking {db.bookings?.[k.id]?.length ?? 0}/{k.capacity ?? '∞'} kursi</p>}</button> })}
    </div>
    {!db.classes.length && <div className="card empty">Belum ada kelas. Pengguna Trusted pertama bisa membukanya.</div>}
  </>)
}

function OpenClass({ db, me, update, go, say }: { db: DB; me: User; update: Ctx['update']; go: Ctx['go']; say: Ctx['say'] }) {
  const [name, setName] = useState(''); const [desc, setDesc] = useState(''); const [course, setCourse] = useState(COURSES[0].code); const [schedule, setSchedule] = useState(''); const [capacity, setCapacity] = useState(30)
  const followers = followerCount(db, me.id)
  if (!canOpenClass(db, me)) return (
    <section className="card form-card"><h1>Belum bisa membuka kelas</h1>
      <p className="muted">Syaratnya badge <b>Trusted</b> dari admin <b>atau</b> <b>{CLASS_FOLLOWER_THRESHOLD} follower</b>. Progresmu {followers}/{CLASS_FOLLOWER_THRESHOLD} follower.</p>
      <div className="bar progress"><i style={{ width: Math.min(100, followers / CLASS_FOLLOWER_THRESHOLD * 100) + '%' }} /></div>
      <button className="btn primary big" onClick={() => go('kelas')}>Lihat Kelas yang Ada</button></section>)
  const submit = () => {
    if (name.trim().length < 5) return say('Nama kelas minimal 5 karakter.')
    if (desc.trim().length < 20) return say('Deskripsi kelas minimal 20 karakter.')
    const id = uid()
    update((d) => { d.classes.unshift({ id, name: name.trim(), desc: desc.trim(), course, ownerId: me.id, createdAt: Date.now(), schedule: schedule.trim() || undefined, capacity }); d.classMembers[id] = [me.id]; d.bookings ??= {}; d.bookings[id] = []; audit(d, me.id, 'class_created', name.trim()); return d })
    say('Kelas dibuka. Selamat mengajar!'); go('kelas-detail/' + id)
  }
  return (
    <section className="card form-card"><h1>🎓 Buka Kelas</h1>
      <p className="muted">Kamu memenuhi syarat{me.trusted ? ' lewat badge Trusted' : followers >= CLASS_FOLLOWER_THRESHOLD ? ` lewat ${followers} follower` : ' lewat role moderator/admin'}. Sebagai pemilik, kamu memoderasi postingan di kelasmu.</p>
      <label>Nama kelas<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Contoh: Kelas Bedah Algoritma" /></label>
      <label>Mata kuliah utama<select value={course} onChange={(e) => setCourse(e.target.value)}>{COURSES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
      <div className="grid2"><label>Jadwal kelas<input value={schedule} onChange={(e) => setSchedule(e.target.value)} placeholder="Contoh: Sabtu 10.00-11.30 WIB" /></label><label>Kapasitas booking<input type="number" min={1} max={500} value={capacity} onChange={(e) => setCapacity(Math.max(1, Number(e.target.value) || 1))} /></label></div>
      <label>Deskripsi<textarea rows={5} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Kelas ini untuk siapa, bahas apa, jadwal atau cara belajarnya bagaimana…" /></label>
      <button className="btn primary big" onClick={submit}>Buka Kelas</button>
    </section>)
}

function ClassDetail({ id, ...ctx }: Ctx & { id: string }) {
  const k = ctx.db.classes.find((x) => x.id === id)
  const [reason, setReason] = useState<Record<string, string>>({})
  if (!k) return <div className="card empty"><h3>Kelas tidak ditemukan</h3><button className="btn primary" onClick={() => ctx.go('kelas')}>Lihat Kelas</button></div>
  const owner = author(ctx.db, k.ownerId)
  const members = ctx.db.classMembers[id] ?? []
  const joined = !!ctx.me && members.includes(ctx.me.id)
  const isOwner = ctx.me?.id === k.ownerId
  const posts = ctx.db.posts.filter((p) => p.classId === id && ((isApproved(p) && !p.hidden) || isOwner || (ctx.me && ctx.me.role !== 'user') || ctx.me?.id === p.authorId)).sort((a, b) => b.createdAt - a.createdAt)
  const toggleJoin = () => {
    if (!ctx.me) return ctx.needLogin()
    if (isOwner) return ctx.say('Kamu pemilik kelas ini.')
    ctx.update((d) => { const v = d.classMembers[id] ?? []; d.classMembers[id] = v.includes(ctx.me!.id) ? v.filter((x) => x !== ctx.me!.id) : [...v, ctx.me!.id]; return d })
    ctx.say(joined ? 'Keluar dari kelas.' : 'Bergabung ke kelas. Selamat belajar!')
  }
  return (<>
    <button className="back" onClick={() => ctx.go('kelas')}>← Semua Kelas</button>
    <section className="hero"><p className="eyebrow">{courseName(k.course).toUpperCase()}{k.seed ? ' · CONTOH' : ''}</p>
      <h1>{k.name}</h1><p>{k.desc}</p>
      <p style={{ marginTop: 12 }}>👥 {members.length} anggota · Pemilik u/{owner?.username}{owner?.trusted ? ' ✓ Trusted' : ''}</p>
      {k.schedule && <p>🗓 Jadwal: {k.schedule}</p>}
      <p>🎟 Booking: {ctx.db.bookings?.[id]?.length ?? 0}/{k.capacity ?? '∞'} kursi terisi</p>
      <div className="actions">
        <button className="btn primary" onClick={toggleJoin}>{isOwner ? 'Kelas Milikmu' : joined ? 'Keluar Kelas' : 'Join Kelas'}</button>
        {(joined || isOwner) && <button className="btn" onClick={() => { location.hash = '#/baru?kelas=' + id }}>+ Posting Materi di Kelas</button>}
        {!isOwner && (() => { const booked = !!ctx.me && (ctx.db.bookings?.[id]?.includes(ctx.me.id) ?? false); const full = !!k.capacity && (ctx.db.bookings?.[id]?.length ?? 0) >= k.capacity && !booked
          return <button className="btn" disabled={full} onClick={() => { if (!ctx.me) return ctx.needLogin(); ctx.update((d) => { d.bookings ??= {}; const v = d.bookings[id] ?? []; d.bookings[id] = booked ? v.filter((x) => x !== ctx.me!.id) : [...v, ctx.me!.id]; audit(d, ctx.me!.id, booked ? 'class_booking_cancelled' : 'class_booked', k.name); return d }); ctx.say(booked ? 'Booking kelas dibatalkan.' : 'Kursi kelas berhasil dibooking.') }}>{booked ? 'Batalkan Booking' : full ? 'Booking Penuh' : '🎟 Booking Kelas'}</button> })()}
      </div></section>
    {isOwner && <section className="card"><h3>Booking masuk ({ctx.db.bookings?.[id]?.length ?? 0})</h3>{(ctx.db.bookings?.[id] ?? []).length ? (ctx.db.bookings?.[id] ?? []).map((uid2) => <p key={uid2} className="muted">🎟 u/{author(ctx.db, uid2)?.username} · {author(ctx.db, uid2)?.kind ?? 'Mahasiswa'}</p>) : <p className="muted">Belum ada booking.</p>}</section>}
    <h2 className="section-title">Materi & diskusi kelas ({posts.length})</h2>
    {posts.length ? posts.map((p) => <div key={p.id}><PostCard p={p} ctx={ctx} />
      {isOwner && !p.hidden && <div className="card mod-row"><small className="muted">Moderasi pemilik kelas</small>
        <span className="mod-inline"><input value={reason[p.id] ?? ''} onChange={(e) => setReason({ ...reason, [p.id]: e.target.value })} placeholder="Alasan sembunyikan (min. 5)" />
        <button className="btn danger" onClick={() => { if ((reason[p.id] ?? '').trim().length < 5) return ctx.say('Alasan minimal 5 karakter.'); ctx.update((d) => { const x = d.posts.find((y) => y.id === p.id)!; x.hidden = true; x.hideReason = reason[p.id].trim(); audit(d, ctx.me!.id, 'class_post_hidden', p.title, x.hideReason); return d }); ctx.say('Postingan kelas disembunyikan.') }}>Sembunyikan</button></span></div>}
    </div>) : <div className="card empty">Belum ada postingan di kelas ini.</div>}
  </>)
}


function About({ go }: { go: Ctx['go'] }) {
  return (<>
    <section className="hero"><p className="eyebrow">PLATFORM SHARING INFORMATION & KNOWLEDGE HUB FOR BINUSIAN</p>
      <h1>Menjembatani teori kuliah dengan standar praktik industri.</h1>
      <p>Ruang diskusi dan kumpulan materi mahasiswa serta alumni Binusian lintas angkatan, mendukung SDG 4: Quality Education. Komunitas tidak resmi, bukan situs resmi BINUS University.</p></section>
    <section className="card"><h3>Rumusan masalah</h3><p className="muted">Bagaimana menjembatani kesenjangan antara teori perkuliahan yang abstrak dengan standar praktis dunia kerja? Dan bagaimana menyediakan wadah berbagi informasi yang inklusif dan merata bagi seluruh mahasiswa?</p></section>
    <div className="course-grid">
      <section className="card"><h3>Tujuan</h3><ul className="rules"><li>Menyediakan ruang diskusi memahami materi kuliah secara praktis.</li><li>Mendorong kolaborasi lintas angkatan.</li><li>Menjembatani teori perkuliahan dengan standar praktik industri.</li></ul></section>
      <section className="card"><h3>Manfaat</h3><ul className="rules"><li>Berbagi ilmu dan kealumnian, menyambung relasi dengan talenta kerja potensial.</li><li>Mendukung pencapaian target SDG 4.</li><li>Membantu memantau kualitas lulusan.</li></ul></section>
      <section className="card"><h3>Siapa di sini</h3><ul className="rules"><li><b>Mahasiswa</b> Freshman, Junior, Senior: mencari solusi akademik dan non-akademik.</li><li><b>Alumni praktisi</b>: berbagi ilmu, pengalaman, dan membuka kelas.</li><li><b>Pihak kampus</b>: memantau kualitas konten.</li></ul></section>
      <section className="card"><h3>Lingkup</h3><ul className="rules"><li>Forum diskusi dan tanya jawab lintas angkatan.</li><li>Knowledge Hub: kumpulan materi mahasiswa dan alumni.</li><li>Moderasi menyaring posting sebelum tampil.</li><li>Di luar lingkup: pengguna umum di luar civitas Binus dan transaksi keuangan.</li></ul></section>
    </div>
    <section className="card"><h3>Cara kerja</h3><p className="muted">Daftar atau masuk, lalu cari topik, buat postingan, dan berkomentar. Postingan pengguna biasa masuk antrean moderator dan tampil setelah disetujui. Pengguna Trusted, alumni, moderator, dan admin langsung terbit. Pengguna Trusted atau yang follower-nya mencapai 50 dapat membuka kelas, dan anggota dapat mem-booking kursi kelas.</p>
      <div className="actions"><button className="btn primary" onClick={() => go('')}>Lihat Forum</button><button className="btn" onClick={() => go('kelas')}>Lihat Kelas</button></div></section>
    <section className="card"><h3>Tim proyek</h3><p className="muted">Agha Dustin Raihansyah · Arjuna Putra Lasmana · Favian Arga Abinaya · Rafa Adrien</p></section>
  </>)
}

function SystemPanel({ db, me, update, say }: { db: DB; me: User; update: Ctx['update']; say: Ctx['say'] }) {
  const fileRef = useRef<HTMLInputElement>(null)
  const backup = () => {
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'ruangmateri-backup.json'; a.click(); URL.revokeObjectURL(a.href)
    update((d) => { audit(d, me.id, 'backup_exported', 'database lokal'); return d }); say('Backup diunduh.')
  }
  const restore = async (f: File) => {
    try {
      const data = JSON.parse(await f.text())
      if (!Array.isArray(data.users) || !Array.isArray(data.posts)) throw new Error('format')
      localStorage.setItem(KEY + '-rollback', JSON.stringify(db))
      update(() => { const d = data as DB; d.audit ??= []; audit(d, me.id, 'backup_restored', f.name); return d })
      say('Backup dipulihkan. Snapshot rollback tersimpan.')
    } catch { say('File backup tidak valid.') }
  }
  const rollback = () => {
    const raw = localStorage.getItem(KEY + '-rollback')
    if (!raw) return say('Belum ada snapshot rollback.')
    update(() => { const d = JSON.parse(raw) as DB; audit(d, me.id, 'rollback_applied', 'snapshot sebelum restore'); return d }); say('Rollback diterapkan.')
  }
  const pending = db.posts.filter((x) => x.status === 'pending').length
  const rejected = db.posts.filter((x) => x.status === 'rejected').length
  return (<>
    <section className="card"><h3>Evaluasi umum</h3>
      <p className="muted">{db.users.length} pengguna ({db.users.filter((u) => u.kind === 'Alumni').length} alumni) · {db.posts.filter(isApproved).length} postingan tampil · {pending} menunggu moderasi · {rejected} ditolak · {db.classes.length} kelas · {Object.values(db.bookings ?? {}).reduce((a, v) => a + v.length, 0)} booking</p></section>
    <section className="card"><h3>Backup & rollback</h3>
      <p className="muted">Unduh backup data forum, pulihkan dari file backup, atau rollback ke snapshot sebelum restore terakhir. Semua tercatat di log keamanan.</p>
      <div className="actions"><button className="btn primary" onClick={backup}>⬇ Unduh Backup</button>
      <button className="btn" onClick={() => fileRef.current?.click()}>Pulihkan dari Backup</button>
      <button className="btn danger" onClick={rollback}>Rollback</button></div>
      <input ref={fileRef} type="file" accept="application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void restore(f) }} /></section>
  </>)
}
