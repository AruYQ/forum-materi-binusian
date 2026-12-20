import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

/* RuangMateri — Knowledge Hub Binusian.
   Pola UI/UX disalin dari Komplain Jabar (layout tiga kolom, kartu, vote pill,
   skeleton, toast, share menu, auth), isi dan fitur forum materi kuliah.
   Backend server terpisah (API + storage privat), bukan database Komplain Jabar. */

type Role = 'user' | 'moderator' | 'admin'
type Category = 'Tanya Jawab' | 'Materi' | 'Tugas' | 'Ujian' | 'Diskusi' | 'Karier' | 'Teknologi' | 'Bahasa' | 'Info' | 'Lainnya'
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
  { code: 'Pemrograman', name: 'Pemrograman', sem: 1 },
  { code: 'Struktur Data', name: 'Struktur Data', sem: 2 },
  { code: 'Basis Data', name: 'Basis Data', sem: 3 },
  { code: 'Web', name: 'Web', sem: 4 },
  { code: 'Matematika', name: 'Matematika', sem: 1 },
  { code: 'Statistik', name: 'Statistik', sem: 2 },
  { code: 'Teknologi', name: 'Teknologi', sem: 6 },
  { code: 'Karier', name: 'Karier', sem: 5 },
  { code: 'Bahasa Inggris', name: 'Bahasa Inggris', sem: 1 },
  { code: 'Umum', name: 'Umum', sem: 1 },
]
const CATEGORIES: Category[] = ['Tanya Jawab', 'Materi', 'Tugas', 'Ujian', 'Diskusi', 'Karier', 'Teknologi', 'Bahasa', 'Info', 'Lainnya']
const isApproved = (p: Post) => p.status === 'approved'
const autoApprove = (u: User) => u.trusted || u.role !== 'user' || u.kind === 'Alumni'
const isQuestion = (p: Post) => p.category === 'Tanya Jawab'
const KEY = 'ruangmateri-binusian-v2'
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
async function api(payload: Record<string, unknown>) {
  const r = await fetch('/api/db', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(data.error || 'Terjadi gangguan. Coba lagi.'), { data })
  return data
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

type Ctx = { db: DB; me: User | null; update: (fn: (d: DB) => DB) => void; go: (r: string) => void; say: (t: string, err?: boolean) => void; needLogin: () => void }

const ICON_PATHS: Record<string, React.ReactNode> = {
  home: <path d="M3 10.5L12 3l9 7.5M5.5 9v11h13V9" />,
  grid: <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />,
  grad: <path d="M2.5 9L12 4.5 21.5 9 12 13.5zM6.5 11.5V16c0 1.7 2.5 3 5.5 3s5.5-1.3 5.5-3v-4.5M21.5 9v5" />,
  bookmark: <path d="M6.5 3.5h11V21L12 16.8 6.5 21z" />,
  bell: <path d="M6 9.5a6 6 0 1 1 12 0c0 4.5 1.8 5.8 1.8 5.8H4.2S6 14 6 9.5M10 19.5a2.2 2.2 0 0 0 4 0" />,
  shield: <path d="M12 3l7 2.8v5.4c0 4.8-3 7.9-7 9.8-4-1.9-7-5-7-9.8V5.8z" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.4-4.4" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M4.9 4.9l1.7 1.7M17.4 17.4l1.7 1.7M19.1 4.9l-1.7 1.7M6.6 17.4l-1.7 1.7" /></>,
  moon: <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  plus: <path d="M12 5v14M5 12h14" />,
  up: <path d="M6 14.5L12 8l6 6.5" />,
  down: <path d="M6 9.5L12 16l6-6.5" />,
  msg: <path d="M21 12a8 8 0 0 1-8 8H4l2.2-2.9A8 8 0 1 1 21 12z" />,
  share: <path d="M12 15V3.5M7.5 7.5L12 3l4.5 4.5M5 13v7h14v-7" />,
  check: <path d="M4.5 12.5l5 5L19.5 7" />,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" /></>,
  filter: <path d="M4 5h16M7 12h10M10 19h4" />,
  back: <path d="M15 5l-7 7 7 7" />,
  link: <path d="M10 14a5 5 0 0 0 7.1 0l2.4-2.4a5 5 0 1 0-7.1-7.1L11 5.9M14 10a5 5 0 0 0-7.1 0L4.5 12.4a5 5 0 1 0 7.1 7.1L13 18.1" />,
  mail: <><rect x="3" y="5.5" width="18" height="13" rx="2" /><path d="M3.5 7L12 13l8.5-6" /></>,
  help: <><circle cx="12" cy="12" r="9" /><path d="M9.5 9.3A2.6 2.6 0 1 1 12 12v1.5M12 17h.01" /></>,
}
const Icon = ({ n, size = 18 }: { n: string; size?: number }) => (
  <svg className="ico" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICON_PATHS[n]}</svg>
)
const TrustedCheck = () => (
  <span className="trusted-check" title="Trusted" aria-label="Trusted">
    <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4.5 12.5l5 5L19.5 7" /></svg>
  </span>
)

export default function App() {
  const [db, setDb] = useState<DB | null>(null)
  const [session, setSessionState] = useState<string | null>(() => localStorage.getItem(KEY + '-me'))
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(KEY + '-token'))
  const versionRef = useRef(0)
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [route, setRoute] = useState(location.hash.slice(2) || '')
  const [theme, setTheme] = useState(localStorage.getItem(KEY + '-theme') || 'dark')
  const [toasts, setToasts] = useState<{ id: string; text: string; err?: boolean }[]>([])
  const [loading, setLoading] = useState(true)
  const [drawer, setDrawer] = useState(false)
  const [topQ, setTopQ] = useState('')
  const setSession = (id: string | null, tok?: string | null) => {
    setSessionState(id)
    if (id) localStorage.setItem(KEY + '-me', id); else localStorage.removeItem(KEY + '-me')
    if (tok !== undefined) { setToken(tok); if (tok) localStorage.setItem(KEY + '-token', tok); else localStorage.removeItem(KEY + '-token') }
  }
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.dataset.themeReady = 'true'
    localStorage.setItem(KEY + '-theme', theme)
  }, [theme])
  useEffect(() => {
    api({ action: 'state', token: localStorage.getItem(KEY + '-token') })
      .then((d) => { versionRef.current = d.version; setDb(d.db); setSessionState(d.meId); if (!d.meId) setSession(null, null) })
      .catch(() => say('Gagal memuat data server. Periksa koneksi lalu muat ulang.', true))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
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
  const update = (fn: (d: DB) => DB) => setDb((d) => {
    if (!d) return d
    const next = fn(structuredClone(d))
    if (token) {
      if (syncTimer.current) clearTimeout(syncTimer.current)
      syncTimer.current = setTimeout(() => {
        api({ action: 'mutate', token, baseVersion: versionRef.current, db: next })
          .then((r) => { versionRef.current = r.version })
          .catch((e) => {
            if (e.data?.db) { versionRef.current = e.data.version; setDb(e.data.db); say('Data diperbarui dari server, perubahan terakhir perlu diulang.', true) }
            else say(e.message || 'Gagal menyimpan ke server.', true)
          })
      }, 250)
    }
    return next
  })
  const applyServer = (d: { version: number; db: DB; meId: string; token?: string }) => {
    versionRef.current = d.version; setDb(d.db); setSession(d.meId, d.token ?? token)
  }
  const needLogin = () => { say('Masuk dulu untuk melanjutkan.', true); go('masuk') }
  if (!db) return <BootShell route={route} theme={theme} setTheme={setTheme} />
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
  else if (parts[0] === 'buka-kelas') view = me ? <OpenClass {...ctx} me={me} /> : <Auth applyServer={applyServer} go={go} say={say} />
  else if (parts[0] === 'notifikasi') view = <Notifications {...ctx} />
  else if (parts[0] === 'tersimpan') view = <Bookmarks {...ctx} loading={loading} />
  else if (parts[0] === 'tentang') view = <About go={go} />
  else if (parts[0] === 'aturan') view = <Rules />
  else if (parts[0] === 'baru') view = me ? <PostForm {...ctx} me={me} /> : <Auth applyServer={applyServer} go={go} say={say} />
  else if (parts[0] === 'edit' && parts[1]) view = me ? <PostForm {...ctx} me={me} editId={parts[1]} /> : <Auth applyServer={applyServer} go={go} say={say} />
  else if (parts[0] === 'masuk' || parts[0] === 'daftar') view = <Auth applyServer={applyServer} go={go} say={say} initial={parts[0]} />
  else if (parts[0] === 'lupa') view = <Forgot go={go} say={say} />
  else if (parts[0] === 'moderasi') view = <Moderation {...ctx} />
  else if (parts[0] === 'profil' && parts[1]) view = <Profile {...ctx} username={parts[1]} />
  else view = <Feed {...ctx} loading={loading} />

  const navItems: [string, string, string][] = [
    ['', 'home', 'Beranda'], ['matkul', 'grid', 'Topik'], ['kelas', 'grad', 'Kelas'],
    ['tersimpan', 'bookmark', 'Tersimpan'], ['notifikasi', 'bell', 'Notifikasi'],
    ...(me && me.role !== 'user' ? [['moderasi', 'shield', 'Moderasi'] as [string, string, string]] : []),
  ]
  const followedCourses = me ? COURSES.filter((c) => db.courseFollows[c.code]?.includes(me.id)) : []
  const sidebar = (
    <>
      {navItems.map(([r, icon, label]) => (
        <button key={r} className={route.split('?')[0] === r ? 'nav-item active' : 'nav-item'} onClick={() => go(r)}>
          <Icon n={icon} size={19} />{label}
          {r === 'notifikasi' && unread > 0 && <span className="nav-count">{unread}</span>}
        </button>
      ))}
      {followedCourses.length > 0 && <>
        <div className="nav-section">Diikuti</div>
        {followedCourses.map((c) => (
          <button key={c.code} className="nav-item" onClick={() => go('matkul-detail/' + c.code)}>
            <span className="muted" style={{ fontWeight: 600 }}>r/</span>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{courseSlug(c.code)}</span>
          </button>
        ))}
      </>}
      <div className="nav-foot">
        <button onClick={() => go('tentang')}>Tentang</button>
        <button onClick={() => go('aturan')}>Aturan</button>
      </div>
    </>
  )
  return (
    <div className={isAuth ? 'shell auth-shell' : 'shell'}>
      <header className="topbar"><div className="topbar-inner">
        <div className="top-left">
          <button className="icon-btn hamburger" aria-label="Menu" onClick={() => setDrawer(true)}><Icon n="menu" size={20} /></button>
          <button className="brand" onClick={() => go('')}>
            <span className="logo">R</span>
            <span className="brand-name">RuangMateri</span>
          </button>
        </div>
        <form className="top-search" onSubmit={(e) => { e.preventDefault(); go('cari?q=' + encodeURIComponent(topQ)) }}>
          <Icon n="search" size={17} />
          <input value={topQ} onChange={(e) => setTopQ(e.target.value)} placeholder="Cari pertanyaan, materi, topik, orang…" aria-label="Cari" />
          <span className="kbd-hint hide-mobile">Enter</span>
        </form>
        <div className="top-actions">
          <button className="icon-btn" aria-label="Ganti tema" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}><Icon n={theme === 'dark' ? 'sun' : 'moon'} size={19} /></button>
          {me && <button className="icon-btn" aria-label="Notifikasi" onClick={() => go('notifikasi')}><Icon n="bell" size={19} />{unread > 0 && <span className="bell-badge">{unread}</span>}</button>}
          <button className="btn primary hide-mobile" onClick={() => (me ? go('baru') : needLogin())}><Icon n="plus" size={16} />Buat Postingan</button>
          {me ? <>
            <button className="avatar" title={'u/' + me.username} onClick={() => go('profil/' + me.username)}>{me.name.slice(0, 2).toUpperCase()}</button>
            <button className="btn ghost hide-mobile" onClick={() => { setSession(null, null); say('Sudah keluar. Sampai jumpa!'); go('') }}>Keluar</button>
          </> : <button className="btn primary" onClick={() => go('masuk')}>Masuk</button>}
        </div>
      </div></header>
      {isAuth ? <main className="center-col" style={{ padding: '1rem' }}>{view}</main> : (
        <div className="layout-frame">
          <aside className="left-col"><div className="sticky-rail">{sidebar}</div></aside>
          <div className="workspace">
            <main className="center-col" key={route}>{view}</main>
            <aside className="right-col"><div className="right-rail">
              <section className="widget"><h3>Kelas terbuka</h3>
                {db.classes.slice(0, 4).map((k) => <button key={k.id} className="rail-row" onClick={() => go('kelas-detail/' + k.id)}>
                  <span>{k.name.replace('[Contoh] ', '')}<small>{k.schedule} · {rupiah(k.price)}</small></span></button>)}
                {!db.classes.length && <p className="muted small" style={{ margin: 0 }}>Belum ada kelas.</p>}
                <button className="link-btn" style={{ marginTop: 8 }} onClick={() => go('kelas')}>Lihat semua kelas</button>
              </section>
            </div></aside>
          </div>
        </div>
      )}
      {drawer && <div className="drawer-backdrop" onClick={() => setDrawer(false)}>
        <div className="drawer" onClick={(e) => e.stopPropagation()}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '.3rem .4rem .7rem' }}>
            <b>RuangMateri</b><button className="icon-btn" aria-label="Tutup menu" onClick={() => setDrawer(false)}><Icon n="x" size={19} /></button>
          </div>
          {sidebar}
        </div>
      </div>}
      <nav className="bottom-nav">
        <button className={route === '' ? 'active' : ''} onClick={() => go('')}><Icon n="home" size={21} /><small>Beranda</small></button>
        <button className={parts[0] === 'matkul' ? 'active' : ''} onClick={() => go('matkul')}><Icon n="grid" size={21} /><small>Topik</small></button>
        <button className="fab" aria-label="Buat postingan" onClick={() => (me ? go('baru') : needLogin())}><Icon n="plus" size={23} /></button>
        <button className={parts[0] === 'kelas' ? 'active' : ''} onClick={() => go('kelas')}><Icon n="grad" size={21} /><small>Kelas</small></button>
        <button className={parts[0] === 'profil' ? 'active' : ''} onClick={() => (me ? go('profil/' + me.username) : go('masuk'))}><Icon n="user" size={21} /><small>{me ? 'Profil' : 'Masuk'}</small></button>
      </nav>
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={t.err ? 'toast err' : 'toast'} role="status"><span>{t.text}</span>
          <button aria-label="Tutup" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}><Icon n="x" size={16} /></button></div>)}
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
      setPos({ top: flip ? Math.max(8, r.top - 252) : r.bottom + 6, left: Math.max(8, Math.min(r.left, innerWidth - 228)) })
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
    <button ref={btnRef} className="foot-btn" aria-haspopup="menu" aria-expanded={open} onClick={toggle}><Icon n="share" size={17} />Bagikan</button>
    {open && createPortal(
      <div className="share-menu" role="menu" style={{ top: pos.top, left: pos.left }}>
        <button onClick={copy}><Icon n="link" size={16} />Salin tautan</button>
        <button onClick={() => ext('https://wa.me/?text=')}>WhatsApp</button>
        <button onClick={() => ext('https://twitter.com/intent/tweet?url=')}>X</button>
        <button onClick={() => ext('https://www.facebook.com/sharer/sharer.php?u=')}>Facebook</button>
        <button onClick={() => ext('https://t.me/share/url?url=')}>Telegram</button>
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
        <button className="meta-topic" onClick={() => ctx.go('matkul-detail/' + p.course)}>r/{courseSlug(p.course)}</button>
        <span className="sep">·</span>
        {a ? <button className="meta-author" onClick={() => ctx.go('profil/' + a.username)}>u/{a.username}{a.trusted && <TrustedCheck />}</button> : <span>u/pengguna</span>}
        <span className="sep">·</span><span className="meta-note">{ago(p.createdAt)}</span>
        <span className="sep">·</span><span className="meta-note">{p.category}</span>
        {a?.kind === 'Alumni' && <><span className="sep">·</span><span className="meta-note">Alumni</span></>}
        {isQuestion(p) && <><span className="sep">·</span>
          <span className={p.bestAnswerId ? 'meta-status ok' : 'meta-status open'}>{p.bestAnswerId ? 'Terjawab' : 'Belum terjawab'}</span></>}
        {p.seed && <><span className="sep">·</span><span className="meta-note">Contoh</span></>}
        {p.status === 'pending' && <><span className="sep">·</span><span className="meta-note">Menunggu moderasi</span></>}
        {p.status === 'rejected' && <><span className="sep">·</span><span className="meta-note">Ditolak</span></>}
        {p.hidden && <><span className="sep">·</span><span className="meta-note">Disembunyikan</span></>}
        {!followingCourse && <button className="join-btn" onClick={toggleCourse}>Ikuti</button>}
      </div>
      <h2 className="post-title"><button className="title-link" onClick={() => ctx.go('post/' + p.id)}>{p.title}</button></h2>
      <p className="excerpt">{p.body}</p>
      <div className="post-foot">
        <span className="vote-pill">
          <button className={myVote === 1 ? 'vote-btn active-up' : 'vote-btn'} onClick={() => vote(1)} aria-pressed={myVote === 1} aria-label="Dukung"><Icon n="up" size={17} /></button>
          <span className="vote-score">{up - down}</span>
          <button className={myVote === -1 ? 'vote-btn active-down' : 'vote-btn'} onClick={() => vote(-1)} aria-pressed={myVote === -1} aria-label="Turunkan"><Icon n="down" size={17} /></button>
        </span>
        <button className="foot-btn" onClick={() => ctx.go('post/' + p.id)}><Icon n="msg" size={17} />{comments} {isQuestion(p) ? 'Jawaban' : 'Komentar'}</button>
        <ShareMenu post={p} ctx={ctx} />
        <button className={saved ? 'foot-btn saved' : 'foot-btn'} onClick={toggleSave} aria-pressed={saved}><Icon n="bookmark" size={16} />{saved ? 'Tersimpan' : 'Simpan'}</button>
      </div>
    </article>
  )
}
const SkeletonCard = () => (
  <div className="skeleton-card" aria-hidden="true">
    <div className="skeleton-block sk-meta" />
    <div className="skeleton-block sk-title" />
    <div className="skeleton-block sk-title2" />
    <div className="skeleton-block sk-line" />
    <div className="skeleton-block sk-line2" />
    <div className="sk-foot"><div className="skeleton-block sk-pill" /><div className="skeleton-block sk-pill2" /></div>
  </div>
)
const SkeletonFeed = () => <div role="status" aria-label="Memuat postingan">{[1, 2, 3].map((i) => <SkeletonCard key={i} />)}</div>
const SkeletonRows = () => (
  <div role="status" aria-label="Memuat">
    <div className="skeleton-block" style={{ width: 180, height: 20, marginBottom: 16 }} aria-hidden="true" />
    {[1, 2, 3, 4].map((i) => (
      <div key={i} className="skeleton-card" aria-hidden="true">
        <div className="sk-row"><div className="skeleton-block sk-circle" style={{ width: 36, height: 36 }} />
          <div className="sk-grow"><div className="skeleton-block" style={{ width: '52%', marginBottom: 7 }} />
          <div className="skeleton-block" style={{ width: '34%', height: 10 }} /></div></div>
      </div>))}
  </div>
)
const SkeletonProfile = () => (
  <div role="status" aria-label="Memuat profil">
    <div className="skeleton-block" style={{ height: 96, borderRadius: 12, marginBottom: -40 }} aria-hidden="true" />
    <div className="skeleton-card" style={{ paddingTop: 52 }} aria-hidden="true">
      <div className="sk-row"><div className="skeleton-block sk-circle" style={{ width: 64, height: 64 }} />
        <div className="sk-grow"><div className="skeleton-block" style={{ width: '44%', height: 19, marginBottom: 9 }} />
        <div className="skeleton-block" style={{ width: '68%', height: 11 }} /></div></div>
    </div>
    <SkeletonCard /><SkeletonCard />
  </div>
)
const SkeletonAuth = () => (
  <div className="auth-wrap" role="status" aria-label="Memuat halaman masuk">
    <div className="skeleton-card" style={{ minHeight: 420 }} aria-hidden="true">
      <div className="skeleton-block sk-circle" style={{ width: 40, height: 40, borderRadius: 9, marginBottom: 18 }} />
      <div className="skeleton-block" style={{ width: '82%', height: 24, marginBottom: 10 }} />
      <div className="skeleton-block" style={{ width: '60%', height: 24, marginBottom: 28 }} />
      {[1, 2, 3].map((i) => <div key={i} className="sk-row" style={{ marginBottom: 18 }}>
        <div className="skeleton-block" style={{ width: 36, height: 36, borderRadius: 9 }} />
        <div className="sk-grow"><div className="skeleton-block" style={{ width: '38%', marginBottom: 7 }} />
        <div className="skeleton-block" style={{ width: '72%', height: 10 }} /></div></div>)}
    </div>
    <div className="skeleton-card" style={{ minHeight: 420 }} aria-hidden="true">
      <div className="skeleton-block" style={{ width: '58%', height: 22, marginBottom: 12 }} />
      <div className="skeleton-block" style={{ width: '76%', height: 11, marginBottom: 22 }} />
      <div className="skeleton-block" style={{ height: 40, borderRadius: 999, marginBottom: 22 }} />
      {[1, 2].map((i) => <div key={i}><div className="skeleton-block" style={{ width: '26%', marginBottom: 8 }} />
        <div className="skeleton-block" style={{ height: 42, borderRadius: 8, marginBottom: 18 }} /></div>)}
      <div className="skeleton-block" style={{ height: 46, borderRadius: 999 }} />
    </div>
  </div>
)
function BootShell({ route, theme, setTheme }: { route: string; theme: string; setTheme: (t: string) => void }) {
  const head = route.split('?')[0].split('/')[0]
  const isAuth = ['masuk', 'daftar', 'lupa'].includes(head)
  const body = isAuth ? <SkeletonAuth />
    : head === 'profil' ? <SkeletonProfile />
    : ['kelas', 'matkul', 'cari', 'notifikasi', 'moderasi', 'kelas-detail'].includes(head) ? <SkeletonRows />
    : <SkeletonFeed />
  return (
    <div className={isAuth ? 'shell auth-shell' : 'shell'} aria-busy="true">
      <header className="topbar"><div className="topbar-inner">
        <div className="top-left"><span className="brand"><span className="logo">R</span><span className="brand-name">RuangMateri</span></span></div>
        <div className="top-search"><Icon n="search" size={17} /><input disabled placeholder="Cari pertanyaan, materi, topik, orang…" aria-label="Cari" /></div>
        <div className="top-actions">
          <button className="icon-btn" aria-label="Ganti tema" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
            <Icon n={theme === 'dark' ? 'sun' : 'moon'} size={19} /></button>
        </div>
      </div></header>
      {isAuth ? <main className="center-col" style={{ padding: 16 }}>{body}</main> : (
        <div className="layout-frame">
          <aside className="left-col"><div className="sticky-rail" aria-hidden="true">
            {[132, 104, 92, 118, 126].map((w, i) => (
              <div key={i} className="sk-row" style={{ padding: '9px 11px' }}>
                <div className="skeleton-block" style={{ width: 19, height: 19, borderRadius: 5 }} />
                <div className="skeleton-block" style={{ width: w, height: 12 }} /></div>))}
          </div></aside>
          <div className="workspace">
            <main className="center-col">{body}</main>
            <aside className="right-col"><div className="right-rail" aria-hidden="true">
              <div className="skeleton-card">
                <div className="skeleton-block" style={{ width: '52%', height: 14, marginBottom: 14 }} />
                {[1, 2, 3].map((i) => <div key={i} style={{ marginBottom: 14 }}>
                  <div className="skeleton-block" style={{ width: '86%', marginBottom: 6 }} />
                  <div className="skeleton-block" style={{ width: '58%', height: 10 }} /></div>)}
              </div>
            </div></aside>
          </div>
        </div>
      )}
    </div>
  )
}

function Feed({ fixedCourse, loading, ...ctx }: Ctx & { fixedCourse?: string; loading?: boolean }) {
  const [cat, setCat] = useState('Semua')
  const [course, setCourse] = useState(fixedCourse ?? 'Semua')
  const [sem, setSem] = useState('Semua'); const [sort, setSort] = useState('terbaru')
  const [scope, setScope] = useState('Semua'); const [onlyUnanswered, setOnlyUnanswered] = useState(false)
  const [filterOpen, setFilterOpen] = useState(false)
  const [dim, setDim] = useState(false)
  const firstFilter = useRef(true)
  useEffect(() => { if (fixedCourse) setCourse(fixedCourse) }, [fixedCourse])
  useEffect(() => {
    if (firstFilter.current) { firstFilter.current = false; return }
    setDim(true)
    const t = setTimeout(() => setDim(false), 200)
    return () => clearTimeout(t)
  }, [cat, course, sem, sort, scope, onlyUnanswered])
  useEffect(() => {
    if (!filterOpen) return
    const close = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('.sort-bar')) setFilterOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setFilterOpen(false) }
    addEventListener('mousedown', close); addEventListener('keydown', esc)
    return () => { removeEventListener('mousedown', close); removeEventListener('keydown', esc) }
  }, [filterOpen])
  const posts = useMemo(() => {
    let list = ctx.db.posts.filter((p) => (isApproved(p) && !p.hidden) || (ctx.me && ctx.me.role !== 'user') || ctx.me?.id === p.authorId)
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
  }, [ctx.db, cat, course, sem, sort, scope, onlyUnanswered, ctx.me])
  const following = !!ctx.me && !!fixedCourse && (ctx.db.courseFollows[fixedCourse]?.includes(ctx.me.id) ?? false)
  const activeFilters = (cat !== 'Semua' ? 1 : 0) + (!fixedCourse && course !== 'Semua' ? 1 : 0)
    + (sem !== 'Semua' ? 1 : 0) + (scope !== 'Semua' ? 1 : 0)
  const sortTab = (key: string, label: string) => (
    <button key={key} className={!onlyUnanswered && sort === key ? 'sort-tab active' : 'sort-tab'}
      aria-pressed={!onlyUnanswered && sort === key}
      onClick={() => { setOnlyUnanswered(false); setSort(key) }}>{label}</button>
  )
  return (
    <>
      {fixedCourse && (
        <div className="page-head">
          <div><h1>r/{courseSlug(fixedCourse)}</h1>
            <p>{courseName(fixedCourse)} · Semester {COURSES.find((c) => c.code === fixedCourse)?.sem}</p></div>
          {ctx.me && <button className={following ? 'btn ghost' : 'btn primary'} onClick={() => {
            ctx.update((d) => { const v = d.courseFollows[fixedCourse] ?? []; d.courseFollows[fixedCourse] = v.includes(ctx.me!.id) ? v.filter((x) => x !== ctx.me!.id) : [...v, ctx.me!.id]; return d })
            ctx.say(following ? 'Berhenti mengikuti topik ini.' : 'Mengikuti topik ini. Postingan baru memberi notifikasi.')
          }}>{following ? 'Mengikuti' : 'Ikuti'}</button>}
        </div>
      )}
      <div className="sort-bar">
        {sortTab('terbaru', 'Terbaru')}
        {sortTab('dukungan', 'Skor')}
        {sortTab('diskusi', 'Diskusi')}
        <button className={onlyUnanswered ? 'sort-tab active' : 'sort-tab'} aria-pressed={onlyUnanswered}
          onClick={() => setOnlyUnanswered(!onlyUnanswered)}>Belum terjawab</button>
        <button className="filter-btn" aria-haspopup="true" aria-expanded={filterOpen} onClick={() => setFilterOpen(!filterOpen)}>
          <Icon n="filter" size={16} />Filter{activeFilters > 0 && <span className="dot" aria-label={activeFilters + ' filter aktif'} />}
        </button>
        {filterOpen && (
          <div className="filter-pop">
            <div className="group"><h4>Kategori</h4>
              <div className="chips small">{['Semua', ...CATEGORIES].map((c) => (
                <button key={c} className={cat === c ? 'chip active' : 'chip'} onClick={() => setCat(c)}>{c}</button>))}</div>
            </div>
            {!fixedCourse && <div className="group"><h4>Topik</h4>
              <select value={course} onChange={(e) => setCourse(e.target.value)} aria-label="Filter topik">
                <option>Semua</option>{COURSES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></div>}
            <div className="group"><h4>Semester</h4>
              <select value={sem} onChange={(e) => setSem(e.target.value)} aria-label="Filter semester">
                <option>Semua</option>{[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>Semester {n}</option>)}</select></div>
            <div className="group"><h4>Lingkup</h4>
              <select value={scope} onChange={(e) => setScope(e.target.value)} aria-label="Filter lingkup">
                <option>Semua</option><option>Akademik</option><option>Non-akademik</option></select></div>
            {activeFilters > 0 && <button className="link-btn" onClick={() => {
              setCat('Semua'); if (!fixedCourse) setCourse('Semua'); setSem('Semua'); setScope('Semua')
            }}>Reset filter</button>}
          </div>
        )}
      </div>
      {loading ? <SkeletonFeed /> : (
        <div className={dim ? 'feed-list dim' : 'feed-list'} aria-busy={dim}>
          {posts.length ? posts.map((p) => <PostCard key={p.id} p={p} ctx={ctx} />)
            : <div className="card empty"><h3>Tidak ada postingan yang cocok</h3><p>Coba longgarkan filter, atau jadi yang pertama bertanya.</p>
              <button className="btn primary" onClick={() => (ctx.me ? ctx.go('baru') : ctx.needLogin())}>Buat Postingan</button></div>}
        </div>
      )}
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
      <div className="page-head"><div><h1>Pencarian</h1></div></div>
      <div className="search-box" style={{ marginBottom: 14 }}><Icon n="search" size={17} />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pertanyaan, materi, topik, kelas, orang…" aria-label="Cari" /></div>
      <div className="sort-bar">
        {['Semua', 'Postingan', 'Kelas', 'Topik', 'Profil'].map((t) => (
          <button key={t} className={scopeTab === t ? 'sort-tab active' : 'sort-tab'} aria-pressed={scopeTab === t}
            onClick={() => setScopeTab(t)}>{t}</button>))}
        <span className="filter-btn" style={{ cursor: 'default' }}>
          <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Kategori"
            style={{ border: 0, background: 'none', fontWeight: 600, color: 'inherit' }}>
            <option value="Semua">Semua kategori</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </span>
      </div>
      {(scopeTab === 'Semua' || scopeTab === 'Postingan') && <>
        <h2 className="section-title">Postingan ({posts.length})</h2>
        {posts.length ? posts.map((p) => <PostCard key={p.id} p={p} ctx={ctx} />) : <div className="card empty">Tidak ada postingan cocok.</div>}
      </>}
      {(scopeTab === 'Semua' || scopeTab === 'Kelas') && <>
        <h2 className="section-title">Kelas ({classes.length})</h2>
        {classes.map((k) => <ClassCard key={k.id} k={k} ctx={ctx} />)}
        {!classes.length && <div className="card empty">Tidak ada kelas cocok.</div>}
      </>}
      {(scopeTab === 'Semua' || scopeTab === 'Topik') && <>
        <h2 className="section-title">Topik ({courses.length})</h2>
        <div className="course-grid">{courses.map((c) => <button key={c.code} className="course-card" onClick={() => ctx.go('matkul-detail/' + c.code)}>
          <h3>r/{courseSlug(c.code)}</h3><p>Semester {c.sem} · {ctx.db.posts.filter((p) => p.course === c.code && isApproved(p)).length} postingan</p></button>)}</div>
      </>}
      {(scopeTab === 'Semua' || scopeTab === 'Profil') && <>
        <h2 className="section-title">Profil ({people.length})</h2>
        {people.map((u) => <div key={u.id} className="card mod-row"><div><b>{u.name}{u.trusted && <TrustedCheck />}</b>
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
      if (p.authorId !== ctx.me!.id) notify(d, p.authorId, 'bell', `u/${ctx.me!.username} ${isQuestion(p) ? 'menjawab pertanyaanmu' : 'berkomentar di postinganmu'}: ${p.title}`, 'post/' + id)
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
      if (!unmark && c && c.authorId !== ctx.me!.id) notify(d, c.authorId, 'bell', 'Jawabanmu ditandai sebagai jawaban terbaik: ' + p.title, 'post/' + id)
      return d
    })
    ctx.say(p.bestAnswerId === commentId ? 'Tanda jawaban terbaik dicabut.' : 'Ditandai sebagai jawaban terbaik. Pertanyaan terjawab.')
  }
  const renderComment = (cm: Comment, depth: number): React.ReactNode => {
    const a = author(ctx.db, cm.authorId)
    const isBest = p.bestAnswerId === cm.id
    return (
      <div key={cm.id} className={isBest ? 'comment best' : 'comment'} style={{ marginLeft: `min(${Math.min(depth, 4) * 22}px, ${Math.min(depth, 4) * 4}vw)` }}>
        <span className="comment-head"><b>{a ? 'u/' + a.username : 'pengguna'}{a?.trusted && <TrustedCheck />}</b>
          {a?.kind === 'Alumni' && <span>· Alumni</span>}
          {isBest && <span className="best-label"><Icon n="check" size={13} />Jawaban terbaik</span>}
          <span>· {ago(cm.createdAt)}</span></span>
        <p>{cm.body}</p>
        <span className="comment-actions">
          <button className="link-btn" onClick={() => { if (!ctx.me) return ctx.needLogin(); setReplyTo(cm.id) }}>Balas</button>
          {own && isQuestion(p) && cm.authorId !== ctx.me?.id && (
            <button className="link-btn" onClick={() => markBest(cm.id)}>{isBest ? 'Cabut tanda terbaik' : 'Tandai jawaban terbaik'}</button>)}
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
      <button className="back" onClick={() => ctx.go('')}><Icon n="back" size={15} />Beranda</button>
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
        {isQuestion(p) && !p.bestAnswerId && <p className="muted small">Penanya bisa menandai satu jawaban sebagai jawaban terbaik.</p>}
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
          .forEach((uid2) => notify(d, uid2, 'bell', `Postingan baru di r/${courseSlug(course)}: ${title.trim()}`, 'post/' + id))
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
        <label>Topik / mata kuliah<input value={course} list="topik-list" onChange={(e) => setCourse(e.target.value)} placeholder="Tulis topik bebas, mis. Kalkulus" />
          <datalist id="topik-list">{COURSES.map((c) => <option key={c.code} value={c.name} />)}</datalist>
          <span className="hint neutral">Topik bebas, tidak dibatasi daftar.</span></label>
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
    <div className="page-head"><div><h1>Topik</h1><p>Ikuti topik untuk notifikasi postingan baru. Topik baru bisa dibuat saat posting.</p></div></div>
    <div className="search-box" style={{ marginBottom: 14 }}><Icon n="search" size={17} />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari topik…" aria-label="Cari topik" /></div>
    <div className="course-grid">{list.map((c) => {
      const n = ctx.db.posts.filter((p) => p.course === c.code && isApproved(p) && !p.hidden).length
      const un = ctx.db.posts.filter((p) => p.course === c.code && isQuestion(p) && !p.bestAnswerId && isApproved(p)).length
      const fol = ctx.db.courseFollows[c.code]?.length ?? 0
      return <button key={c.code} className="course-card" onClick={() => ctx.go('matkul-detail/' + c.code)}>
        <h3>r/{courseSlug(c.code)}</h3>
        <p>Semester {c.sem} · {n} postingan · {un} belum terjawab · {fol} pengikut</p></button>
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
        <button className="meta-topic" onClick={() => ctx.go('matkul-detail/' + k.course)}>r/{courseSlug(k.course)}</button>
        <span className="sep">·</span><span className="meta-note">{k.price > 0 ? 'Berbayar' : 'Gratis'}</span>
        {k.seed && <><span className="sep">·</span><span className="meta-note">Contoh</span></>}
        <span className="price">{rupiah(k.price)}{k.price > 0 ? ' / kursi' : ''}</span>
      </div>
      <h3><button className="title-link" onClick={() => ctx.go('kelas-detail/' + k.id)}>{k.name}</button></h3>
      <p className="excerpt">{k.desc}</p>
      <div className="post-meta">
        <span className="meta-note">{owner ? 'u/' + owner.username : 'pengajar'}{owner?.trusted && <TrustedCheck />}{owner?.kind === 'Alumni' ? ' · Alumni' : ''}</span>
        <span className="sep">·</span><span className="meta-note">{k.schedule}</span>
        <span className="sep">·</span><span className="meta-note">{members} anggota</span>
        <span className="sep">·</span><span className="meta-note">{booked}/{k.capacity} kursi</span>
      </div>
      <div className="bar" style={{ marginTop: 10 }}><i style={{ width: Math.min(100, booked / Math.max(1, k.capacity) * 100) + '%' }} /></div>
    </article>
  )
}

function Classes(ctx: Ctx) {
  const [filter, setFilter] = useState('Semua')
  const list = ctx.db.classes.filter((k) => filter === 'Semua' || (filter === 'Gratis' ? k.price === 0 : k.price > 0))
  return (<>
    <div className="page-head">
      <div><h1>Kelas</h1><p>Trusted atau {CLASS_FOLLOWER_THRESHOLD} follower bisa membuka kelas. Pembayaran manual di luar platform.</p></div>
      <button className="btn primary" onClick={() => (ctx.me ? ctx.go('buka-kelas') : ctx.needLogin())}>Buka Kelas</button>
    </div>
    <div className="sort-bar">
      {['Semua', 'Gratis', 'Berbayar'].map((f) => (
        <button key={f} className={filter === f ? 'sort-tab active' : 'sort-tab'} aria-pressed={filter === f}
          onClick={() => setFilter(f)}>{f}</button>))}
    </div>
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
      <p>Progresmu: <b>{followers}/{CLASS_FOLLOWER_THRESHOLD} follower</b>{me.trusted ? ' · Trusted' : ' · belum Trusted'}</p>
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
        <label>Topik / mata kuliah<input value={course} list="topik-list" onChange={(e) => setCourse(e.target.value)} placeholder="Tulis topik bebas, mis. Kalkulus" />
          <datalist id="topik-list">{COURSES.map((c) => <option key={c.code} value={c.name} />)}</datalist>
          <span className="hint neutral">Topik bebas, tidak dibatasi daftar.</span></label>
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
      notify(d, k.ownerId, 'bell', `u/${ctx.me!.username} mem-booking kursi kelas ${k.name}`, 'kelas-detail/' + k.id)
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
      notify(d, userId, 'bell', 'Pembayaran kelas ' + k.name + ' ditandai lunas oleh pengajar.', 'kelas-detail/' + k.id)
      return d
    })
    ctx.say('Peserta ditandai lunas.')
  }
  return (<>
    <button className="back" onClick={() => ctx.go('kelas')}><Icon n="back" size={15} />Semua Kelas</button>
    <ClassCard k={k} ctx={ctx} />
    <section className="card">
      <h3>Tentang kelas</h3><p style={{ color: 'var(--secondary)' }}>{k.desc}</p>
      <p className="small muted">Pengajar: {owner ? 'u/' + owner.username : '-'}{owner?.trusted && <TrustedCheck />}{owner?.kind === 'Alumni' ? ' · Alumni praktisi' : ''}
        {' '}· Jadwal: {k.schedule} · Kapasitas: {k.capacity} kursi · Harga: <b>{rupiah(k.price)}</b>{k.price > 0 ? ' (bayar manual di luar platform)' : ''}</p>
      <div className="actions">
        {isOwner ? <span className="badge">Kelasmu</span>
          : myBooking ? <>
              <span className={myBooking.status === 'lunas' || myBooking.status === 'terdaftar' ? 'badge b-terjawab' : 'badge b-pending'}>
                {myBooking.status === 'lunas' ? 'Lunas' : myBooking.status === 'terdaftar' ? 'Terdaftar' : 'Menunggu pembayaran manual'}</span>
              <button className="btn ghost" onClick={cancel}>Batalkan Booking</button></>
          : <button className="btn primary" disabled={full} onClick={book}>{full ? 'Kursi Penuh' : k.price > 0 ? `Booking Kursi · ${rupiah(k.price)}` : 'Booking Kursi Gratis'}</button>}
        {(isMember || isOwner) && <button className="btn ghost" onClick={() => ctx.go('baru?kelas=' + k.id)}><Icon n="plus" size={15} />Posting di Kelas</button>}
      </div>
    </section>
    <section className="card"><h3>Materi kelas ({k.materials.length})</h3>
      {k.materials.length ? <ul className="rules">{k.materials.map((m, i) => <li key={i}>{m}</li>)}</ul>
        : <p className="muted">Belum ada materi tertulis. Materi dibagikan pengajar saat kelas berjalan.</p>}
      {isOwner && <div className="mod-inline" style={{ marginTop: '.7rem' }}>
        <input value={material} onChange={(e) => setMaterial(e.target.value)} placeholder="Judul materi / tautan ringkasan" style={{ flex: 1, minWidth: 0 }} />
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
      if (!v.includes(ctx.me!.id)) notify(d, u.id, 'bell', `u/${ctx.me!.username} mulai mengikutimu.`, 'profil/' + ctx.me!.username)
      return d
    })
    ctx.say(isFollowing ? 'Berhenti mengikuti u/' + u.username : 'Mengikuti u/' + u.username + '. Postingan barunya memberi notifikasi.')
  }
  return (<>
    <div className="banner" aria-hidden="true" />
    <section className="card profile-head" style={{ paddingTop: '3.2rem' }}>
      <span className="avatar big-avatar">{u.name.slice(0, 2).toUpperCase()}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h1>{u.name}{u.trusted && <TrustedCheck />}</h1>
        <p>u/{u.username} · {u.kind}{u.level ? ' · ' + u.level : ''} · Semester {u.semester} · {u.role === 'user' ? 'Warga' : u.role}{u.adminVerified ? ' · Terverifikasi admin' : ''}</p>
        <p><b>{followers}</b> follower · <b>{following}</b> mengikuti · <b>{answers.length}</b> jawaban/komentar · <b>{best}</b> jawaban terbaik</p>
        {ctx.me?.id !== u.id && <button className={isFollowing ? 'btn ghost' : 'btn primary'} onClick={toggleFollow}>{isFollowing ? 'Mengikuti' : 'Ikuti'}</button>}
      </div>
    </section>
    <section className="card"><h3>Syarat Buka Kelas</h3>
      {canOpenClass(ctx.db, u)
        ? <p className="muted">Memenuhi syarat{u.trusted ? ' lewat badge Trusted' : followers >= CLASS_FOLLOWER_THRESHOLD ? ` lewat ${followers} follower` : ' lewat role moderator/admin'}. Bisa membuka kelas gratis atau berbayar.</p>
        : <><p className="muted">Butuh badge Trusted dari admin <b>atau</b> {CLASS_FOLLOWER_THRESHOLD} follower. Progres: {followers}/{CLASS_FOLLOWER_THRESHOLD} follower.</p>
          <div className="bar"><i style={{ width: Math.min(100, followers / CLASS_FOLLOWER_THRESHOLD * 100) + '%' }} /></div></>}
      {ctx.me?.id === u.id && <button className="btn primary" style={{ marginTop: 12 }} onClick={() => ctx.go('buka-kelas')}>Buka Kelas</button>}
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
    <div className="page-head"><div><h1>Notifikasi</h1></div>
      {list.some((n) => !n.read) && <button className="btn ghost" onClick={() => ctx.update((d) => {
        d.notifications.forEach((n) => { if (n.userId === ctx.me!.id) n.read = true }); return d
      })}>Tandai semua dibaca</button>}
    </div>
    <section className="card">
      {list.length ? list.map((n) => (
        <button key={n.id} className={n.read ? 'notif-row' : 'notif-row unread'} onClick={() => open(n)}>
          <span className="notif-ico"><Icon n="bell" size={17} /></span>
          <span style={{ flex: 1 }}>{n.text}<small className="muted" style={{ display: 'block' }}>{ago(n.createdAt)}</small></span>
          {!n.read && <span className="unread-dot" aria-label="Belum dibaca" />}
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
    <div className="page-head"><div><h1>Tersimpan</h1></div></div>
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
  const domains = ['@gmail.com', '@outlook.com', '@microsoft.com', '@binus.ac.id']
  const at = value.indexOf('@')
  const local = at >= 0 ? value.slice(0, at) : value
  const domain = at >= 0 ? value.slice(at) : '@gmail.com'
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
          onClick={() => { setCustom(false); onChange(local + d) }}>{d === '@binus.ac.id' ? 'Binusian' : d.slice(1).replace('.com', '').replace(/^./, (c) => c.toUpperCase())}</button>)}
        <button type="button" className={custom ? 'chip active' : 'chip'} onClick={() => setCustom(true)}>Organisasi</button>
      </div>
      {local.length > 0 && (typo
        ? <span className="hint err" aria-live="polite">Domain sepertinya salah ketik. Maksudmu {debounced.replace(/\.(coo|con|cm|vom)$/, '.com')}?</span>
        : valid
          ? <span className="hint ok" aria-live="polite">✓ Format email benar. Ini tidak memeriksa keberadaan akun.</span>
          : <span className="hint neutral" aria-live="polite">Semua email boleh: Gmail, Outlook, Microsoft, Binusian, atau organisasi. Tempel email lengkap juga bisa.</span>)}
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
        <div className="step"><span className="step-ico"><Icon n="help" size={19} /></span><div><b>Bertanya</b><p>Tulis pertanyaan materi yang belum kamu pahami.</p></div></div>
        <div className="step"><span className="step-ico"><Icon n="msg" size={19} /></span><div><b>Dibantu</b><p>Alumni, Binusian, dan sesama mahasiswa menjawab.</p></div></div>
        <div className="step"><span className="step-ico"><Icon n="grad" size={19} /></span><div><b>Ikut kelas</b><p>Pengguna Trusted membuka kelas gratis dan berbayar.</p></div></div>
      </div>
      <p className="band">Komunitas tidak resmi, terbuka untuk semua pembelajar.</p>
    </aside>
  )
}

function Auth({ applyServer, go, say, initial }: {
  applyServer: (d: { version: number; db: DB; meId: string; token?: string }) => void; go: Ctx['go']; say: Ctx['say']; initial?: string
}) {
  const [mode, setMode] = useState(initial === 'daftar' ? 'daftar' : 'masuk')
  const [name, setName] = useState(''); const [username, setUsername] = useState('')
  const [email, setEmail] = useState('@gmail.com'); const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('')
  const [semester, setSemester] = useState(1); const [kind, setKind] = useState<UserKind>('Mahasiswa'); const [level, setLevel] = useState('Freshman')
  const [otp, setOtp] = useState(''); const [pending, setPending] = useState<{ email: string; code?: string; purpose: 'daftar' | '2fa' } | null>(null)
  const [use2fa, setUse2fa] = useState(true)
  const [error, setError] = useState('')
  const debouncedPw2 = useDebounced(pw2)
  const debouncedUsername = useDebounced(username)
  const score = pwScore(pw)
  const finishLogin = (d: { version: number; db: DB; meId: string; token?: string }) => {
    applyServer(d); say('Selamat datang di RuangMateri.'); go('')
  }
  const login = async () => {
    setError('')
    try {
      const d = await api({ action: 'login', email: email.toLowerCase(), password: pw, use2fa })
      if (d.needOtp) { setPending({ email: email.toLowerCase(), code: d.demoCode, purpose: d.purpose }); setOtp(''); say(d.emailed ? 'Kode dikirim ke email kamu.' : 'Kode dibuat (mode demo, tampil di layar).') }
      else finishLogin(d)
    } catch (e) { setError((e as Error).message) }
  }
  const register = async () => {
    setError('')
    if (pw !== pw2) return setError('Konfirmasi kata sandi belum sama.')
    try {
      const d = await api({ action: 'register', name, username, email: email.toLowerCase(), password: pw, semester, kind, level })
      setPending({ email: email.toLowerCase(), code: d.demoCode, purpose: 'daftar' }); setOtp('')
      say(d.emailed ? 'Kode verifikasi dikirim ke email kamu.' : 'Kode verifikasi dibuat (mode demo, tampil di layar).')
    } catch (e) { setError((e as Error).message) }
  }
  const verify = async () => {
    if (!pending) return
    setError('')
    try {
      const d = await api({ action: pending.purpose === 'daftar' ? 'verify-register' : 'verify-login', email: pending.email, code: otp, purpose: pending.purpose })
      setPending(null); finishLogin(d)
    } catch (e) { setError((e as Error).message) }
  }
  if (pending) return (
    <div className="auth-wrap"><AuthBrand />
      <section className="auth-card">
        <h1>{pending.purpose === '2fa' ? 'Pemeriksaan keamanan ekstra (2FA)' : 'Verifikasi email Anda'}</h1>
        <p className="muted">{pending.purpose === '2fa'
          ? <>Kata sandi benar. Masukkan kode 6 digit yang dikirim ke <b>{pending.email}</b> untuk menyelesaikan masuk.</>
          : <>Ini verifikasi email satu kali, bukan 2FA. Masukkan kode 6 digit yang dikirim ke <b>{pending.email}</b>.</>}</p>
        {pending.code && <div className="alert ok">Mode demo: kode kamu <b className="mono">{pending.code}</b>. Aktifkan RESEND_API_KEY agar kode hanya dikirim ke email.</div>}
        {error && <div className="alert err" role="alert">{error}</div>}
        <label>Kode 6 digit
          <input className="otp-input" inputMode="numeric" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} placeholder="••••••" />
          <span className="hint neutral">{otp.length}/6 digit terisi</span></label>
        <button className="btn primary big" onClick={verify}>{pending.purpose === '2fa' ? 'Verifikasi & Masuk' : 'Verifikasi & Buat Akun'}</button>
        <button className="forgot-link" onClick={() => { setPending(null); setError('') }}>Kembali</button>
      </section>
    </div>
  )
  return (
    <div className="auth-wrap"><AuthBrand />
      <section className="auth-card">
        <h1>{mode === 'masuk' ? 'Masuk ke RuangMateri' : 'Daftar RuangMateri'}</h1>
        <p className="muted" style={{ margin: 0 }}>{mode === 'masuk' ? 'Lanjut bertanya, menjawab, dan ikut kelas.' : 'Buat akun dengan email apa pun.'}</p>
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
          <div className="meter" aria-hidden="true"><i style={{ width: (score / 4 * 100) + '%', background: score <= 1 ? 'var(--error)' : score === 2 ? 'var(--warn)' : 'var(--ok)' }} /></div>
          <p className="hint neutral" style={{ marginTop: '.3rem' }}>Kekuatan kata sandi: {pw ? pwLabel[score] : pwLabel[0]}. Minimal 8 karakter.</p>
          <PasswordField label="Konfirmasi kata sandi" value={pw2} onChange={setPw2} autoComplete="new-password" />
          {debouncedPw2.length > 0 && (debouncedPw2 === pw
            ? <p className="hint ok" aria-live="polite">✓ Konfirmasi sama dengan kata sandi.</p>
            : pw.startsWith(debouncedPw2)
              ? <p className="hint neutral" aria-live="polite">Lanjutkan mengetik konfirmasi…</p>
              : <p className="hint err" aria-live="polite">Konfirmasi belum sama dengan kata sandi.</p>)}
          <div className="check-row" style={{ cursor: 'default' }}><span style={{ color: 'var(--accent)', marginTop: 2 }}><Icon n="mail" size={18} /></span><div>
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
        <p className="muted small">Terbuka untuk semua: mahasiswa, alumni, dan pembelajar umum. Email apa pun boleh.</p>
      </section>
    </div>
  )
}

function Forgot({ go, say }: { go: Ctx['go']; say: Ctx['say'] }) {
  const [email, setEmail] = useState('@gmail.com')
  const [step, setStep] = useState<'minta' | 'reset' | 'sukses'>('minta')
  const [code, setCode] = useState(''); const [otp, setOtp] = useState('')
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('')
  const [error, setError] = useState(''); const [cooldown, setCooldown] = useState(0)
  const debouncedPw2 = useDebounced(pw2)
  useEffect(() => { if (!cooldown) return; const t = setTimeout(() => setCooldown(cooldown - 1), 1000); return () => clearTimeout(t) }, [cooldown])
  const request = async () => {
    setError('')
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return setError('Format email belum benar.')
    try {
      const d = await api({ action: 'forgot', email: email.toLowerCase() })
      setCode(d.demoCode || ''); setStep('reset'); setCooldown(60)
      say('Jika email ini punya akun, kode reset akan dikirim.')
    } catch (e) { setError((e as Error).message) }
  }
  const reset = async () => {
    setError('')
    if (pw !== pw2) return setError('Konfirmasi kata sandi belum sama.')
    try {
      await api({ action: 'reset', email: email.toLowerCase(), code: otp, password: pw })
      setStep('sukses')
    } catch (e) { setError((e as Error).message) }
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
          {code && <div className="alert ok">Mode demo: kode reset kamu <b className="mono">{code}</b>.</div>}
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
        <div><button className="forgot-link" onClick={() => go('masuk')}>Kembali masuk</button></div>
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
    <div className="page-head"><div><h1>Moderasi</h1>
      <p>Postingan pengguna biasa ditinjau sebelum tampil. Semua tindakan tercatat di audit.</p></div></div>
    <div className="sort-bar" style={{ overflowX: 'auto' }}>
      {tabs.map(([k, l]) => <button key={k} className={tab === k ? 'sort-tab active' : 'sort-tab'} aria-pressed={tab === k}
        style={{ whiteSpace: 'nowrap' }} onClick={() => setTab(k)}>{l}
        {k === 'antrean' && db.posts.some((p) => p.status === 'pending') ? ` (${db.posts.filter((p) => p.status === 'pending').length})` : ''}</button>)}
    </div>
    {tab === 'antrean' && (db.posts.filter((x) => x.status === 'pending').length
      ? db.posts.filter((x) => x.status === 'pending').map((post) => (
        <div key={post.id} className="card mod-row"><div><b>{post.title}</b>
          <small>{courseName(post.course)} · {post.category} · {post.scope} · u/{author(db, post.authorId)?.username} · {ago(post.createdAt)}</small>
          <small>{post.body.slice(0, 200)}</small></div>
          <span className="mod-inline">
            <button className="btn primary" onClick={() => {
              update((d) => { const x = d.posts.find((y) => y.id === post.id)!; x.status = 'approved'; audit(d, me.id, 'post_approved', post.title)
                notify(d, post.authorId, 'bell', 'Postinganmu disetujui moderator: ' + post.title, 'post/' + post.id); return d })
              say('Postingan disetujui dan tampil.')
            }}>Setujui</button>
            <input value={reason[post.id] ?? ''} onChange={(e) => setReason({ ...reason, [post.id]: e.target.value })} placeholder="Alasan tolak (min. 5)" />
            <button className="btn danger" onClick={() => {
              if ((reason[post.id] ?? '').trim().length < 5) return say('Alasan penolakan minimal 5 karakter.', true)
              update((d) => { const x = d.posts.find((y) => y.id === post.id)!; x.status = 'rejected'; x.rejectReason = reason[post.id].trim(); audit(d, me.id, 'post_rejected', post.title, x.rejectReason)
                notify(d, post.authorId, 'bell', 'Postinganmu ditolak moderator: ' + x.rejectReason, 'post/' + post.id); return d })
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
      <div key={u.id} className="card mod-row"><div><b>{u.name}{u.trusted && <TrustedCheck />}</b>
        <small>u/{u.username} · {u.kind}{u.level ? ' · ' + u.level : ''} · {u.role === 'user' ? 'Warga' : u.role} · {followerCount(db, u.id)} follower · Semester {u.semester}{u.adminVerified ? ' · Terverifikasi admin' : ' · Belum diverifikasi admin'}</small></div>
        {me.role === 'admin' && u.id !== me.id ? <span className="mod-inline">
          <button className="btn ghost" onClick={() => { update((d) => { const x = d.users.find((y) => y.id === u.id)!; x.adminVerified = !x.adminVerified; audit(d, me.id, x.adminVerified ? 'user_verified' : 'user_unverified', 'u/' + u.username); return d }); say(u.adminVerified ? 'Verifikasi admin dicabut.' : 'Pengguna diverifikasi admin.') }}>{u.adminVerified ? 'Cabut Verifikasi' : 'Verifikasi Pengguna'}</button>
          <button className="btn ghost" onClick={() => { update((d) => { const x = d.users.find((y) => y.id === u.id)!; x.trusted = !x.trusted; audit(d, me.id, x.trusted ? 'trusted_granted' : 'trusted_revoked', 'u/' + u.username)
            if (x.trusted) notify(d, u.id, 'bell', 'Kamu mendapat badge Trusted. Sekarang bisa membuka kelas.', 'buka-kelas'); return d }); say(u.trusted ? 'Badge Trusted dicabut.' : 'Badge Trusted diberikan.') }}>{u.trusted ? 'Cabut Trusted' : 'Jadikan Trusted'}</button>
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
        <button className="btn primary" onClick={download}>Unduh Backup JSON</button>
        <label className="btn ghost" style={{ cursor: 'pointer' }}>Restore dari File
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
    <div className="page-head"><div>
      <h1>Tentang RuangMateri</h1>
      <p>Platform Sharing Information &amp; Knowledge Hub for Binusian, berlandaskan SDG 4 Quality Education.</p></div>
      <button className="btn primary" onClick={() => go('')}>Mulai Bertanya</button>
    </div>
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
    <div className="page-head"><div><h1>Aturan</h1><p>Supaya tanya jawab tetap membantu dan kredibel.</p></div></div>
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
