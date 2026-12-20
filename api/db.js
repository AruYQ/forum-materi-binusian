// RuangMateri backend API (Vercel Function).
// Storage utama: Supabase Postgres project khusus RuangMateri
// (tabel ruangmateri_state, akses service-role dari function ini saja),
// terpisah total dari Komplain Jabar. Vercel Blob hanya fallback selama
// env Supabase belum terpasang, agar live tidak putus saat migrasi.
// Auth server-side: scrypt password hash, OTP hash + expiry + attempt limit,
// sesi token HMAC. Email OTP via Resend bila RESEND_API_KEY terpasang;
// tanpa itu, kode hanya ditampilkan bila ALLOW_DEMO_OTP=true (mode demo jujur).
import { put, get } from '@vercel/blob'
import crypto from 'node:crypto'

const PATH = 'ruangmateri/state-v1.json'
const SECRET = process.env.AUTH_SECRET || 'dev-only-change-me'
const ADMIN_EMAILS = (process.env.ADMIN_EMAILS || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean)
const uid = () => crypto.randomBytes(9).toString('base64url')
const now = () => Date.now()
const H = 3600000

function seed() {
  const t = now()
  const U = (id, name, username, kind, level, trusted) => ({
    id, name, username, email: '', passHash: null, salt: null, role: 'user',
    semester: 3, verified: true, trusted: !!trusted, kind, level, adminVerified: true, seed: true,
  })
  const nadia = U('seed-nadia', 'Nadia Contoh', 'nadia.contoh', 'Mahasiswa', 'Senior', true)
  const raka = U('seed-raka', 'Raka Alumni Contoh', 'raka.alumni', 'Alumni', 'Alumni Praktisi', true)
  const sari = U('seed-sari', 'Sari Contoh', 'sari.contoh', 'Mahasiswa', 'Freshman')
  const bimo = U('seed-bimo', 'Bimo Contoh', 'bimo.contoh', 'Mahasiswa', 'Junior')
  const P = (p) => ({ tags: [], status: 'approved', scope: 'Akademik', seed: true, semester: 1, ...p })
  const posts = [
    P({ id: 'p1', title: '[Contoh] Kenapa pointer ke array bikin bingung? Bedanya apa sih?', body: 'Aku sudah baca slide dua kali tapi masih ketuker antara pointer, array, dan alamat memori. Ada yang bisa jelasin pakai analogi sederhana plus contoh deklarasi yang benar? Besok ada kuis.', course: 'Pemrograman', category: 'Tanya Jawab', authorId: sari.id, createdAt: t - 2 * H, tags: ['pointer', 'kuis'] }),
    P({ id: 'p2', title: '[Contoh] Ringkasan normalisasi 1NF sampai 3NF buat belajar bareng', body: 'Urutan cek yang kupakai: pisahkan atribut berulang (1NF), hilangkan dependensi parsial (2NF), hilangkan dependensi transitif (3NF). Lampirkan contoh tabel kalian di komentar, kita bedah bareng.', course: 'Basis Data', category: 'Materi', semester: 3, authorId: nadia.id, createdAt: t - 5 * H, tags: ['normalisasi', 'erd'], classId: 'k2' }),
    P({ id: 'p3', title: '[Contoh] Kapan pakai hash map, kapan tree?', body: 'Untuk data yang sering dicari tapi jarang diubah, hash map selalu menang? Bagaimana kalau butuh urutan terurut dan range query?', course: 'Struktur Data', category: 'Tanya Jawab', semester: 2, authorId: bimo.id, createdAt: t - 8 * H, tags: ['hashmap', 'tree'] }),
    P({ id: 'p4', title: '[Contoh] Dari teori kuliah ke praktik industri, apa yang paling beda?', body: 'Di kuliah kita belajar requirement dan UML. Di industri, yang paling terasa beda adalah negosiasi scope dan dokumentasi keputusan. Tanya apa saja soal transisi kuliah ke kerja.', course: 'Karier', category: 'Karier', semester: 5, authorId: raka.id, createdAt: t - 12 * H, tags: ['industri', 'alumni'], scope: 'Non-akademik' }),
    P({ id: 'p5', title: '[Contoh] Strategi belajar ujian statistik dalam 3 hari', body: 'Bagi materi jadi tiga blok: deskriptif, peluang, distribusi. Kerjakan soal lama dengan timer, lalu catat jenis kesalahanmu.', course: 'Statistik', category: 'Ujian', semester: 2, authorId: nadia.id, createdAt: t - 30 * H, tags: ['ujian', 'strategi'] }),
    P({ id: 'p6', title: '[Contoh] AI generatif untuk belajar, batas sehatnya di mana?', body: 'Memakai AI untuk menjelaskan konsep terasa membantu, tapi untuk mengerjakan tugas utuh jelas melanggar integritas akademik. Di mana batas sehat menurut kalian?', course: 'Teknologi', category: 'Diskusi', semester: 6, authorId: nadia.id, createdAt: t - 70 * H, tags: ['etika', 'ai'] }),
  ]
  posts[0].bestAnswerId = 'c1'
  return {
    version: 1,
    otps: {},
    db: {
      users: [nadia, raka, sari, bimo], posts,
      comments: [
        { id: 'c1', postId: 'p1', authorId: nadia.id, body: 'Anggap array itu deretan loker, pointer itu kertas berisi nomor lokernya. int *p artinya p menyimpan alamat, *p artinya isi di alamat itu.', createdAt: t - H },
        { id: 'c2', postId: 'p1', authorId: raka.id, body: 'Jebakan kuis biasanya beda sizeof(array) vs sizeof(pointer). Di fungsi, array berubah jadi pointer.', createdAt: t - H },
        { id: 'c3', postId: 'p3', authorId: nadia.id, body: 'Kalau butuh range query, tree lebih masuk akal. Hash map menang di lookup persis.', createdAt: t - 6 * H },
      ],
      classes: [
        { id: 'k1', name: '[Contoh] Kelas Bedah Algoritma', desc: 'Latihan soal algoritma tiap minggu, dibahas pelan-pelan dari konsep sampai kode.', course: 'Pemrograman', ownerId: nadia.id, createdAt: t - 80 * H, seed: true, schedule: 'Sabtu 10.00-11.30 WIB', capacity: 30, price: 0, materials: ['Slide pointer & array (ringkasan)'] },
        { id: 'k2', name: '[Contoh] Kelas Database Santai', desc: 'ERD, normalisasi, dan SQL dasar dengan contoh tabel nyata, dibimbing alumni praktisi data.', course: 'Basis Data', ownerId: raka.id, createdAt: t - 60 * H, seed: true, schedule: 'Minggu 13.00-14.30 WIB', capacity: 25, price: 50000, materials: ['Checklist normalisasi'] },
      ],
      votes: { p1: [bimo.id, nadia.id], p2: [bimo.id], p4: [bimo.id, nadia.id, sari.id] },
      downvotes: {}, follows: { [nadia.id]: [bimo.id, sari.id], [raka.id]: [bimo.id, nadia.id] },
      courseFollows: {}, classMembers: { k1: [nadia.id], k2: [raka.id, nadia.id] },
      bookings: {}, bookmarks: {}, notifications: [], audit: [], snapshots: [],
    },
  }
}

const SB_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '')
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || ''
const hasSupabase = () => !!(SB_URL && SB_KEY)
async function sbFetch(path, init = {}) {
  const r = await fetch(SB_URL + '/rest/v1/' + path, {
    ...init,
    headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, 'Content-Type': 'application/json', ...(init.headers || {}) },
  })
  if (!r.ok) throw new Error('supabase_storage_unavailable_' + r.status)
  return r
}
async function load() {
  if (hasSupabase()) {
    const r = await sbFetch('ruangmateri_state?id=eq.1&select=doc')
    const rows = await r.json()
    if (rows?.[0]?.doc?.db?.users) return rows[0].doc
    // First Supabase load: migrate the existing Blob document (accounts,
    // posts) instead of reseeding, so nothing live is lost in the switch.
    let doc = null
    try {
      const r = await get(PATH, { access: 'private', useCache: false })
      if (r?.stream) { const d = JSON.parse(await new Response(r.stream).text()); if (d?.db?.users) doc = d }
    } catch { /* no blob yet */ }
    if (!doc) doc = seed()
    await save(doc)
    return doc
  }
  try {
    const r = await get(PATH, { access: 'private', useCache: false })
    if (r?.stream) {
      const text = await new Response(r.stream).text()
      const doc = JSON.parse(text)
      if (doc?.db?.users) return doc
    }
  } catch { /* first run */ }
  const doc = seed()
  await save(doc)
  return doc
}
async function save(doc) {
  if (hasSupabase()) {
    await sbFetch('ruangmateri_state', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ id: 1, version: doc.version, doc, updated_at: new Date().toISOString() }),
    })
    return
  }
  await put(PATH, JSON.stringify(doc), { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 60 })
}

const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 64).toString('hex')
const otpHash = (email, code) => crypto.createHmac('sha256', SECRET).update(email + ':' + code).digest('hex')
function signToken(userId, pwv) {
  const body = Buffer.from(JSON.stringify({ sub: userId, pwv, exp: now() + 30 * 24 * H })).toString('base64url')
  const sig = crypto.createHmac('sha256', SECRET).update(body).digest('base64url')
  return body + '.' + sig
}
function verifyToken(token, db) {
  if (!token || typeof token !== 'string') return null
  const [body, sig] = token.split('.')
  if (!body || !sig) return null
  const expect = crypto.createHmac('sha256', SECRET).update(body).digest('base64url')
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString())
    if (p.exp < now()) return null
    const u = db.users.find((x) => x.id === p.sub)
    if (!u || (u.pwv || 0) !== (p.pwv || 0)) return null
    return u
  } catch { return null }
}
const publicDb = (db) => ({
  ...db,
  users: db.users.map(({ passHash, salt, email, pwv, ...u }) => ({ ...u, email: '' })),
  snapshots: [],
})
const audit = (db, actorId, action, target, reason) =>
  db.audit.unshift({ id: uid(), actorId, action, target, reason, createdAt: now() })

async function sendOtp(email, code, purpose) {
  if (process.env.RESEND_API_KEY) {
    const from = process.env.OTP_FROM_EMAIL || 'RuangMateri <otp@mail.iciclee.cv>'
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from, to: [email],
        subject: purpose === 'reset' ? 'Kode reset kata sandi RuangMateri' : 'Kode verifikasi RuangMateri',
        text: `Kode kamu: ${code}. Berlaku 15 menit, sekali pakai. Abaikan email ini bila kamu tidak memintanya.`,
      }),
    })
    if (!r.ok) throw new Error('otp_delivery_unavailable')
    return { emailed: true }
  }
  if (process.env.ALLOW_DEMO_OTP === 'true') return { emailed: false, demoCode: code }
  throw new Error('otp_delivery_unavailable')
}
async function issueOtp(doc, email, purpose) {
  const code = String(crypto.randomInt(100000, 1000000))
  doc.otps[email] = { hash: otpHash(email, code), purpose, exp: now() + 15 * 60000, attempts: 0, last: now() }
  return sendOtp(email, code, purpose)
}
function checkOtp(doc, email, code, purpose) {
  const o = doc.otps[email]
  if (!o || o.purpose !== purpose || o.exp < now()) return false
  if (o.attempts >= 5) return false
  if (otpHash(email, String(code).trim()) !== o.hash) { o.attempts++; return false }
  delete doc.otps[email]
  return true
}
const emailOk = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) && !/@(gmail|outlook|hotmail|yahoo)\.(coo|con|cm|vom)$/.test(e)

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' })
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {})
  const doc = await load()
  const db = doc.db
  const me = verifyToken(body.token, db)
  const fail = (status, error) => res.status(status).json({ error })
  try {
    switch (body.action) {
      case 'state':
        return res.json({ version: doc.version, db: publicDb(db), meId: me?.id ?? null })
      case 'register': {
        const email = String(body.email || '').toLowerCase().trim()
        const username = String(body.username || '').toLowerCase().trim()
        if (!emailOk(email)) return fail(400, 'Format email belum benar.')
        if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) return fail(400, 'Username 3-32 karakter: huruf kecil, angka, titik, garis bawah.')
        if (String(body.name || '').trim().length < 2) return fail(400, 'Nama belum diisi.')
        if (String(body.password || '').length < 8) return fail(400, 'Kata sandi minimal 8 karakter.')
        if (db.users.some((u) => u.username === username)) return fail(409, 'Username sudah dipakai. Coba yang lain.')
        let u = db.users.find((x) => x.email === email)
        if (u?.verified) return fail(409, 'Email sudah terdaftar. Coba masuk, atau lupa kata sandi.')
        const salt = uid()
        if (!u) {
          u = { id: uid(), email, username, name: String(body.name).trim(), role: ADMIN_EMAILS.includes(email) ? 'admin' : 'user',
            semester: Number(body.semester) || 1, verified: false, kind: body.kind || 'Mahasiswa', level: body.level || '',
            trusted: ADMIN_EMAILS.includes(email), pwv: 0 }
          db.users.push(u)
        }
        Object.assign(u, { username, name: String(body.name).trim(), salt, passHash: hashPw(body.password, salt),
          kind: body.kind || u.kind, level: body.level || u.level, semester: Number(body.semester) || u.semester })
        const sent = await issueOtp(doc, email, 'daftar')
        doc.version++; await save(doc)
        return res.json({ ok: true, ...sent })
      }
      case 'verify-register': {
        const email = String(body.email || '').toLowerCase().trim()
        const u = db.users.find((x) => x.email === email)
        if (!u || !checkOtp(doc, email, body.code, 'daftar')) { await save(doc); return fail(400, 'Kode salah atau kedaluwarsa. Minta kode baru.') }
        u.verified = true
        audit(db, u.id, 'user_registered', 'u/' + u.username)
        doc.version++; await save(doc)
        return res.json({ token: signToken(u.id, u.pwv || 0), version: doc.version, db: publicDb(db), meId: u.id })
      }
      case 'login': {
        const email = String(body.email || '').toLowerCase().trim()
        const u = db.users.find((x) => x.email === email && x.passHash)
        if (!u || hashPw(String(body.password || ''), u.salt) !== u.passHash) {
          if (u) { audit(db, u.id, 'login_failed', 'u/' + u.username); doc.version++; await save(doc) }
          return fail(401, 'Email atau kata sandi salah. Periksa lagi, atau gunakan Lupa kata sandi.')
        }
        if (!u.verified || body.use2fa) {
          const sent = await issueOtp(doc, email, u.verified ? '2fa' : 'daftar')
          doc.version++; await save(doc)
          return res.json({ needOtp: true, purpose: u.verified ? '2fa' : 'daftar', ...sent })
        }
        audit(db, u.id, 'login_success', 'u/' + u.username)
        doc.version++; await save(doc)
        return res.json({ token: signToken(u.id, u.pwv || 0), version: doc.version, db: publicDb(db), meId: u.id })
      }
      case 'verify-login': {
        const email = String(body.email || '').toLowerCase().trim()
        const u = db.users.find((x) => x.email === email)
        const purpose = body.purpose === 'daftar' ? 'daftar' : '2fa'
        if (!u || !checkOtp(doc, email, body.code, purpose)) { await save(doc); return fail(400, 'Kode salah atau kedaluwarsa. Minta kode baru.') }
        u.verified = true
        audit(db, u.id, 'login_success', 'u/' + u.username)
        doc.version++; await save(doc)
        return res.json({ token: signToken(u.id, u.pwv || 0), version: doc.version, db: publicDb(db), meId: u.id })
      }
      case 'forgot': {
        const email = String(body.email || '').toLowerCase().trim()
        if (!emailOk(email)) return fail(400, 'Format email belum benar.')
        const u = db.users.find((x) => x.email === email && x.verified && x.passHash)
        let sent = {}
        if (u) sent = await issueOtp(doc, email, 'reset')
        doc.version++; await save(doc)
        return res.json({ ok: true, ...sent })
      }
      case 'reset': {
        const email = String(body.email || '').toLowerCase().trim()
        if (String(body.password || '').length < 8) return fail(400, 'Kata sandi baru minimal 8 karakter.')
        const u = db.users.find((x) => x.email === email)
        if (!u || !checkOtp(doc, email, body.code, 'reset')) { await save(doc); return fail(400, 'Kode reset salah atau kedaluwarsa. Minta kode baru.') }
        u.salt = uid(); u.passHash = hashPw(body.password, u.salt); u.pwv = (u.pwv || 0) + 1
        audit(db, u.id, 'password_reset', 'u/' + u.username)
        doc.version++; await save(doc)
        return res.json({ ok: true })
      }
      case 'mutate': {
        if (!me) return fail(401, 'Sesi berakhir. Masuk lagi.')
        if (body.baseVersion !== doc.version) return res.status(409).json({ error: 'version_conflict', version: doc.version, db: publicDb(db), meId: me.id })
        const incoming = body.db || {}
        const isAdmin = me.role === 'admin', isMod = me.role !== 'user'
        // Users: server is authority for secrets, email, role, trusted, verified.
        const serverUsers = new Map(db.users.map((u) => [u.id, u]))
        for (const cu of incoming.users || []) {
          const su = serverUsers.get(cu.id)
          if (!su) continue
          if (cu.id === me.id || isAdmin) {
            su.name = String(cu.name || su.name).slice(0, 80)
            su.bio = cu.bio ? String(cu.bio).slice(0, 300) : su.bio
            su.semester = Number(cu.semester) || su.semester
            su.kind = cu.kind || su.kind; su.level = cu.level || su.level
          }
          if (isAdmin && cu.id !== me.id) {
            if (['user', 'moderator', 'admin'].includes(cu.role)) su.role = cu.role
            su.trusted = !!cu.trusted; su.verified = !!cu.verified; su.adminVerified = !!cu.adminVerified
          }
        }
        // Content collections from client, with basic shape guards.
        const arr = (v, max) => (Array.isArray(v) ? v.slice(0, max) : [])
        const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
        db.posts = arr(incoming.posts, 2000)
        db.comments = arr(incoming.comments, 5000)
        db.classes = arr(incoming.classes, 500)
        db.votes = obj(incoming.votes); db.downvotes = obj(incoming.downvotes)
        db.follows = obj(incoming.follows); db.courseFollows = obj(incoming.courseFollows)
        db.classMembers = obj(incoming.classMembers); db.bookings = obj(incoming.bookings)
        db.bookmarks = obj(incoming.bookmarks)
        db.notifications = arr(incoming.notifications, 2000)
        if (isMod) db.audit = arr(incoming.audit, 1000)
        else {
          const known = new Set(db.audit.map((a) => a.id))
          for (const a of arr(incoming.audit, 50)) if (!known.has(a.id) && a.actorId === me.id) db.audit.unshift(a)
          db.audit = db.audit.slice(0, 1000)
        }
        db.snapshots = isAdmin ? arr(incoming.snapshots, 20) : db.snapshots
        doc.version++; await save(doc)
        return res.json({ ok: true, version: doc.version })
      }
      default:
        return fail(400, 'Aksi tidak dikenal.')
    }
  } catch (e) {
    if (e.message === 'otp_delivery_unavailable')
      return fail(503, 'Pengiriman kode email belum terkonfigurasi. Coba lagi nanti.')
    console.error('api/db error', e)
    return fail(500, 'Terjadi gangguan server. Coba lagi sebentar.')
  }
}
