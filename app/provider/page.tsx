'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { DRIVER_CSS } from '../driver/driverStyles'

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5001'

type Hours = { label: string; days: number[]; open: string; close: string }
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const TYPE_LABEL: Record<string, string> = { pharmacy: 'Pharmacy', clinic: 'Clinic', shop: 'Shop' }
const TYPE_ICON: Record<string, string> = { pharmacy: '💊', clinic: '🏥', shop: '🛍️' }

// Tap-to-add service ideas, by kind of business. Labels only, never medical advice.
const SUGGESTIONS: Record<string, string[]> = {
  pharmacy: ['Prescriptions', 'Over-the-counter medicines', 'Health products', 'Blood pressure checks', 'Delivery'],
  clinic: ['General consultation', 'Laboratory tests', 'Pharmacy', 'Emergency care', 'Antenatal care'],
  shop: ['Groceries', 'Stationery', 'Phone accessories', 'Printing', 'Delivery'],
}

const PRESETS: { label: string; hours: Hours[]; open24h?: boolean }[] = [
  { label: 'Mon – Fri, 8am – 6pm', hours: [{ label: 'Mon - Fri', days: [1, 2, 3, 4, 5], open: '08:00', close: '18:00' }] },
  { label: 'Mon – Sat, 8am – 8pm', hours: [{ label: 'Mon - Sat', days: [1, 2, 3, 4, 5, 6], open: '08:00', close: '20:00' }] },
  { label: 'Every day, 8am – 10pm', hours: [{ label: 'Every day', days: [0, 1, 2, 3, 4, 5, 6], open: '08:00', close: '22:00' }] },
  { label: 'Open 24 hours', hours: [], open24h: true },
]

const CSS = `
.pv{--glow-open:rgba(34,197,94,.4);--glow-busy:rgba(250,204,21,.38);--glow-closed:rgba(239,68,68,.38)}
.pv-wrap{max-width:1040px;margin:0 auto;padding:18px 16px 110px}
.pv-grid{display:grid;grid-template-columns:1fr;gap:16px;align-items:start}
@media (min-width:960px){.pv-grid{grid-template-columns:1.25fr .85fr}.pv-side{position:sticky;top:16px}}
.pv-card{background:var(--card);border:1px solid var(--line);border-radius:20px;padding:20px}
.pv-card h2{font-size:17px;font-weight:800;margin:0}
.pv-sub{color:var(--mut);font-size:12px;margin:3px 0 0}
.pv-hero{background:linear-gradient(135deg,#0c3d27,#14532d 55%,#166534);border:1px solid rgba(255,255,255,.14);border-radius:22px;padding:22px;position:relative;overflow:hidden}
.pv-hero::after{content:'';position:absolute;right:-60px;top:-60px;width:220px;height:220px;border-radius:50%;background:rgba(255,255,255,.06)}
.pv-hero>*{position:relative;z-index:1}
.pv-live{display:inline-flex;align-items:center;gap:8px;background:rgba(0,0,0,.28);border-radius:999px;padding:5px 12px;font-size:12px;font-weight:700}
.pv-dot{width:9px;height:9px;border-radius:50%;background:#22c55e;box-shadow:0 0 0 0 rgba(34,197,94,.6);animation:pv-pulse 1.8s ease-out infinite}
@keyframes pv-pulse{0%{box-shadow:0 0 0 0 rgba(34,197,94,.55)}70%{box-shadow:0 0 0 10px rgba(34,197,94,0)}100%{box-shadow:0 0 0 0 rgba(34,197,94,0)}}
.pv-status{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:16px}
.pv-sbtn{border:2px solid rgba(255,255,255,.16);background:rgba(0,0,0,.25);color:#fff;border-radius:16px;padding:16px 6px;font-size:15px;font-weight:800;transition:transform .15s,box-shadow .2s,border-color .2s,background .2s}
.pv-sbtn:active{transform:scale(.97)}
.pv-sbtn.on.open{border-color:#22c55e;background:rgba(34,197,94,.22);box-shadow:0 0 26px var(--glow-open)}
.pv-sbtn.on.busy{border-color:#facc15;background:rgba(250,204,21,.2);box-shadow:0 0 26px var(--glow-busy)}
.pv-sbtn.on.closed{border-color:#ef4444;background:rgba(239,68,68,.2);box-shadow:0 0 26px var(--glow-closed)}
.pv-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:14px}
.pv-stat{background:rgba(255,255,255,.05);border:1px solid var(--line);border-radius:14px;padding:12px;text-align:center}
.pv-stat b{display:block;font-size:26px;font-weight:900;line-height:1.1}
.pv-stat small{color:var(--mut);font-size:11px}
.pv-bars{display:flex;align-items:flex-end;gap:8px;height:88px;margin-top:16px}
.pv-bar{flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:4px;height:100%}
.pv-bar i{display:block;width:100%;border-radius:6px 6px 2px 2px;background:linear-gradient(180deg,#4ade80,#16a34a);min-height:3px;transition:height .5s}
.pv-bar small{font-size:10px;color:var(--mut)}
.pv-ring{--p:0;width:74px;height:74px;border-radius:50%;background:conic-gradient(#22c55e calc(var(--p)*1%),rgba(255,255,255,.1) 0);display:grid;place-items:center;flex-shrink:0}
.pv-ring span{width:58px;height:58px;border-radius:50%;background:var(--card);display:grid;place-items:center;font-weight:900;font-size:17px}
.pv-checks{display:flex;gap:6px;flex-wrap:wrap;margin-top:12px}
.pv-chk{border:1px solid var(--line);background:transparent;color:var(--mut);border-radius:999px;padding:5px 11px;font-size:12px;font-weight:600}
.pv-chk.done{background:rgba(34,197,94,.14);border-color:rgba(34,197,94,.5);color:#86efac}
.pv-tabs{display:flex;gap:6px;background:rgba(255,255,255,.06);border-radius:14px;padding:4px;margin:16px 0}
.pv-tabs button{flex:1;border:0;background:none;color:var(--mut);padding:11px;border-radius:10px;font-size:14px;font-weight:700}
.pv-tabs button.on{background:var(--accent);color:var(--accent-ink)}
.pv-sec{margin-top:22px;padding-top:6px}
.pv-sec:first-child{margin-top:0}
.pv-sec h3{font-size:14px;font-weight:800;margin:0 0 2px}
.pv-pre{background:#0e1c15;border:1px solid var(--line);border-radius:18px;padding:16px}
.pv-pre .nm{font-size:16px;font-weight:800}
.pv-pill{display:inline-block;border-radius:999px;padding:3px 10px;font-size:11px;font-weight:800;white-space:nowrap}
.pv-pill.open{background:#dcfce7;color:#15803d}.pv-pill.busy{background:#fef3c7;color:#92400e}.pv-pill.closed{background:#fee2e2;color:#b91c1c}.pv-pill.unknown{background:#1f2937;color:#9ca3af}
.pv-chip{background:rgba(255,255,255,.08);border-radius:999px;padding:3px 10px;font-size:11px;font-weight:600}
.pv-savebar{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:60;width:calc(100% - 28px);max-width:560px;background:#0b1511;border:1px solid var(--accent);border-radius:16px;padding:12px 14px;display:flex;align-items:center;gap:10px;box-shadow:0 14px 40px rgba(0,0,0,.55);animation:pv-up .25s ease}
@keyframes pv-up{from{opacity:0;transform:translate(-50%,14px)}to{opacity:1;transform:translate(-50%,0)}}
.pv-toast{position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:80;padding:11px 18px;border-radius:12px;font-size:13px;font-weight:700;box-shadow:0 10px 30px rgba(0,0,0,.4);animation:pv-down .25s ease}
.pv-toast.ok{background:#14532d;color:#dcfce7}.pv-toast.bad{background:#7f1d1d;color:#fee2e2}
@keyframes pv-down{from{opacity:0;transform:translate(-50%,-10px)}to{opacity:1;transform:translate(-50%,0)}}
.pv-row{display:flex;gap:8px;align-items:center}
.pv-presets{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}
.pv-presets button{border:1px solid var(--line);background:rgba(255,255,255,.05);color:var(--ink);border-radius:999px;padding:7px 13px;font-size:12px;font-weight:600}
.pv-presets button:hover{border-color:var(--accent)}
.pv-sug{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}
.pv-sug button{border:1px dashed var(--line);background:none;color:var(--mut);border-radius:999px;padding:5px 11px;font-size:12px}
.pv-sug button:hover{color:var(--ink);border-color:var(--accent)}
@media (prefers-reduced-motion:reduce){.pv *{animation:none!important;transition:none!important}}
`

// ----- Nigerian time helpers, used for the live preview -----
const WEEKDAY: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }
function lagosNow(d: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d)
  const g = (t: string) => parts.find(p => p.type === t)?.value || ''
  return { day: WEEKDAY[g('weekday')] ?? 0, mins: (parseInt(g('hour'), 10) % 24) * 60 + parseInt(g('minute'), 10) }
}
const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m }

// Mirrors the server's rule so the preview matches what students see
function previewStatus(form: any, live: string, updatedAt: string | null, now: Date) {
  const fresh = updatedAt && now.getTime() - new Date(updatedAt).getTime() < 12 * 3600 * 1000
  if (fresh && live === 'closed') return { state: 'closed', text: 'Closed' }
  if (fresh && live === 'busy') return { state: 'busy', text: 'Open · busy right now' }
  if (fresh && live === 'open') return { state: 'open', text: 'Open now' }
  if (form.open24h) return { state: 'open', text: 'Open 24 hours' }
  if (!form.hours.length) return { state: 'unknown', text: 'Opening hours not set' }
  const { day, mins } = lagosNow(now)
  const open = form.hours.some((h: Hours) => h.days.includes(day) && mins >= toMin(h.open) && mins < toMin(h.close))
  return open ? { state: 'open', text: 'Open now' } : { state: 'closed', text: 'Closed right now' }
}

const sameForm = (a: any, b: any) => JSON.stringify(a) === JSON.stringify(b)

export default function ProviderPortal() {
  const [p, setP] = useState<any>(null)
  const [form, setForm] = useState<any>(null)
  const [saved, setSaved] = useState<any>(null) // the last saved form, to detect unsaved changes
  const [stats, setStats] = useState<any>(null)
  const [tab, setTab] = useState<'overview' | 'edit'>('overview')
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null)
  const [serviceInput, setServiceInput] = useState('')
  const [locating, setLocating] = useState(false)
  const [, setTick] = useState(0)

  const token = () => localStorage.getItem('provider_token') || ''

  const api = useCallback(async (path: string, method = 'GET', body?: any) => {
    const res = await fetch(`${API_BASE}/api/providers${path}`, {
      method,
      headers: { Authorization: `Bearer ${token()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
    const data = await res.json().catch(() => null)
    if (res.status === 401) { localStorage.removeItem('provider_token'); window.location.href = '/provider-login' }
    return { ok: res.ok, data }
  }, [])

  const toForm = (d: any) => ({
    description: d.description || '', address: d.address || '', email: d.email || '',
    showPhone: d.showPhone !== false, open24h: !!d.open24h,
    hours: d.hours || [], services: d.services || [],
    location: d.location && d.location.lat != null ? d.location : null,
  })

  const load = useCallback(async () => {
    const r = await api('/me')
    if (!r.ok) return
    setP(r.data)
    const f = toForm(r.data)
    setForm(f)
    setSaved(f)
    if (r.data.accountStatus === 'approved') {
      const s = await api('/stats')
      if (s.ok) setStats(s.data)
    }
  }, [api])

  useEffect(() => {
    if (!localStorage.getItem('provider_token')) { window.location.href = '/provider-login'; return }
    load()
  }, [load])

  // Waiting for approval: check every minute. Approved: keep the clock and countdown fresh.
  useEffect(() => {
    const t = setInterval(() => { if (p?.accountStatus === 'pending') load(); setTick(x => x + 1) }, 30000)
    return () => clearInterval(t)
  }, [p?.accountStatus, load])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3500)
    return () => clearTimeout(t)
  }, [toast])

  const dirty = form && saved && !sameForm(form, saved)

  // Warn before leaving the page with unsaved changes
  useEffect(() => {
    if (!dirty) return
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty])

  const signOut = () => { localStorage.removeItem('provider_token'); window.location.href = '/provider-login' }

  // ----- Listing completeness -----
  const checks = useMemo(() => {
    if (!form) return []
    return [
      { key: 'description', label: 'About your business', done: form.description.trim().length >= 15 },
      { key: 'address', label: 'Address', done: form.address.trim().length >= 3 },
      { key: 'pin', label: 'Map pin', done: !!form.location },
      { key: 'hours', label: 'Opening hours', done: form.open24h || form.hours.length > 0 },
      { key: 'services', label: 'Services', done: form.services.length > 0 },
      { key: 'contact', label: 'Contact', done: form.showPhone || !!form.email },
    ]
  }, [form])
  const score = checks.length ? Math.round((checks.filter(c => c.done).length / checks.length) * 100) : 0

  if (!p || !form) {
    return <div className="dv"><style>{DRIVER_CSS}</style><div className="dv-center" style={{ textAlign: 'center' }}><div><div style={{ fontSize: 54 }}>🏪</div><p style={{ color: 'var(--mut)' }}>Opening your portal…</p></div></div></div>
  }

  const Header = (
    <div className="dv-top">
      <span style={{ fontSize: 26 }}>{TYPE_ICON[p.type] || '🏪'}</span>
      <div className="who"><b>{p.businessName}</b><small>{TYPE_LABEL[p.type]} · {p.ownerName}</small></div>
      <button className="dv-mini" onClick={signOut}>Sign out</button>
    </div>
  )

  // ----- Waiting, rejected, suspended -----
  if (p.accountStatus !== 'approved') {
    const pending = p.accountStatus === 'pending'
    const rejected = p.accountStatus === 'rejected'
    return (
      <div className="dv"><style>{DRIVER_CSS}</style>
        {Header}
        <div className="dv-wrap" style={{ paddingTop: 36 }}>
          <div className="dv-card" style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 56 }}>{pending ? '⏳' : rejected ? '❌' : '🚫'}</div>
            <h2 style={{ fontSize: 22, fontWeight: 900, margin: '6px 0' }}>
              {pending ? 'Waiting for approval' : rejected ? 'Application not approved' : 'Account suspended'}
            </h2>
            {pending ? (
              <p style={{ color: 'var(--mut)', fontSize: 14 }}>The school’s health team is checking your details and may contact or visit you. This screen updates by itself once you are approved.</p>
            ) : (
              <>
                {p.statusReason && <div className="dv-alert warn" style={{ textAlign: 'left' }}><b>Reason:</b> {p.statusReason}</div>}
                <p style={{ color: 'var(--mut)', fontSize: 14, marginTop: 12 }}>Please contact the school’s health team if you think this is a mistake.</p>
              </>
            )}
            <button className="dv-btn g" style={{ marginTop: 16 }} onClick={load}>Check again</button>
          </div>
        </div>
      </div>
    )
  }

  // ----- Approved -----
  const setStatus = async (status: string) => {
    const r = await api('/status', 'PUT', { status })
    if (r.ok) { setP(r.data.provider); setToast({ ok: true, text: `You are now shown as ${status}` }) }
  }

  const save = async () => {
    setSaving(true)
    const r = await api('/me', 'PUT', form)
    setSaving(false)
    if (r.ok) {
      setP(r.data.provider)
      const f = toForm(r.data.provider)
      setForm(f); setSaved(f)
      setToast({ ok: true, text: 'Saved. Students see the new details.' })
    } else setToast({ ok: false, text: r.data?.message || 'Could not save' })
  }

  const pin = () => {
    if (!navigator.geolocation) return setToast({ ok: false, text: 'This phone cannot share its location.' })
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      pos => { setForm({ ...form, location: { lat: pos.coords.latitude, lng: pos.coords.longitude } }); setLocating(false) },
      () => { setLocating(false); setToast({ ok: false, text: 'Location was not shared. Stand at your business and try again.' }) },
      { enableHighAccuracy: true, timeout: 12000 }
    )
  }

  const updateRow = (i: number, patch: Partial<Hours>) => setForm({ ...form, hours: form.hours.map((h: Hours, j: number) => (j === i ? { ...h, ...patch } : h)) })
  const toggleDay = (i: number, d: number) => {
    const days = form.hours[i].days.includes(d) ? form.hours[i].days.filter((x: number) => x !== d) : [...form.hours[i].days, d].sort()
    updateRow(i, { days })
  }
  const addService = (name?: string) => {
    const v = (name ?? serviceInput).trim()
    if (v && !form.services.includes(v)) setForm({ ...form, services: [...form.services, v] })
    setServiceInput('')
  }
  const goto = (key: string) => {
    setTab('edit')
    setTimeout(() => document.getElementById(`pv-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  }

  const now = new Date()
  const status = previewStatus(form, p.liveStatus, p.liveStatusUpdatedAt, now)
  const fresh = p.liveStatusUpdatedAt && now.getTime() - new Date(p.liveStatusUpdatedAt).getTime() < 12 * 3600 * 1000
  const remainingMs = fresh ? 12 * 3600 * 1000 - (now.getTime() - new Date(p.liveStatusUpdatedAt).getTime()) : 0
  const remaining = `${Math.floor(remainingMs / 3600000)}h ${Math.floor((remainingMs % 3600000) / 60000)}m`
  const maxViews = Math.max(1, ...(stats?.series || []).map((d: any) => d.views))

  // How students see the listing, updating as the owner types
  const Preview = (
    <div className="pv-card pv-side">
      <h2>👀 How students see you</h2>
      <p className="pv-sub">This preview updates as you edit.</p>
      <div className="pv-pre" style={{ marginTop: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
          <div>
            <div className="nm">{p.businessName}</div>
            <div style={{ fontSize: 12, color: 'var(--mut)' }}>{TYPE_LABEL[p.type]} · {form.address || 'No address yet'}</div>
          </div>
          <span className={`pv-pill ${status.state}`}>{status.text}</span>
        </div>
        {form.description && <p style={{ fontSize: 13, color: '#cfe0d6', margin: '8px 0 0' }}>{form.description}</p>}
        {form.services.length > 0 && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>{form.services.map((s: string) => <span key={s} className="pv-chip">{s}</span>)}</div>}
        {!form.open24h && form.hours.length > 0 && <div style={{ fontSize: 12, color: 'var(--mut)', marginTop: 8 }}>{form.hours.map((h: Hours) => `${h.label || 'Open'} ${h.open}-${h.close}`).join(' · ')}</div>}
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          {form.showPhone && <span className="dv-mini" style={{ background: '#16a34a' }}>📞 Call</span>}
          {form.location && <span className="dv-mini">🧭 Directions</span>}
        </div>
      </div>
    </div>
  )

  const Overview = (
    <>
      <div className="pv-hero">
        <span className="pv-live"><span className="pv-dot" /> Live on UniWeb</span>
        <h1 style={{ fontSize: 24, fontWeight: 900, margin: '12px 0 2px', color: '#fff' }}>Right now, we are…</h1>
        <p style={{ color: 'rgba(255,255,255,.7)', fontSize: 13, margin: 0 }}>
          {fresh ? `Students see this now. It returns to your opening hours in ${remaining}.` : 'One tap and students see it straight away. It lasts 12 hours.'}
        </p>
        <div className="pv-status">
          {([['open', '🟢', 'Open'], ['busy', '🟡', 'Busy'], ['closed', '🔴', 'Closed']] as const).map(([k, e, l]) => (
            <button key={k} className={`pv-sbtn ${k}${fresh && p.liveStatus === k ? ' on' : ''}`} onClick={() => setStatus(k)}>
              <div style={{ fontSize: 22 }}>{e}</div>{l}
            </button>
          ))}
        </div>
      </div>

      <div className="pv-card" style={{ marginTop: 16 }}>
        <h2>📈 Your last 7 days</h2>
        <p className="pv-sub">Counts only. Students are never identified.</p>
        <div className="pv-stats">
          <div className="pv-stat"><b>{stats?.total.views ?? '–'}</b><small>listing views</small></div>
          <div className="pv-stat"><b>{stats?.total.calls ?? '–'}</b><small>calls</small></div>
          <div className="pv-stat"><b>{stats?.total.directions ?? '–'}</b><small>directions</small></div>
        </div>
        <div className="pv-bars" aria-label="Views per day">
          {(stats?.series || []).map((d: any) => (
            <div key={d.day} className="pv-bar" title={`${d.views} views`}>
              <i style={{ height: `${Math.max(4, (d.views / maxViews) * 100)}%` }} />
              <small>{new Date(d.day + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short' }).slice(0, 2)}</small>
            </div>
          ))}
        </div>
      </div>

      <div className="pv-card" style={{ marginTop: 16 }}>
        <div className="pv-row" style={{ gap: 16 }}>
          <div className="pv-ring" style={{ ['--p' as any]: score }}><span>{score}%</span></div>
          <div>
            <h2>{score === 100 ? 'Your listing is complete 🎉' : 'Complete your listing'}</h2>
            <p className="pv-sub">Complete listings are easier for students to trust and find.</p>
          </div>
        </div>
        <div className="pv-checks">
          {checks.map(c => (
            <button key={c.key} className={`pv-chk${c.done ? ' done' : ''}`} onClick={() => goto(c.key)}>{c.done ? '✓' : '+'} {c.label}</button>
          ))}
        </div>
      </div>
    </>
  )

  const Edit = (
    <div className="pv-card">
      <div className="pv-sec" id="pv-description">
        <h3>About your business</h3>
        <p className="pv-sub">One or two sentences about what you offer.</p>
        <textarea className="dv-input" style={{ marginTop: 10 }} rows={3} maxLength={500} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="e.g. Open 7 days, walking distance from the main gate" />
      </div>

      <div className="pv-sec" id="pv-address">
        <h3>Address</h3>
        <input className="dv-input" style={{ marginTop: 10 }} autoComplete="street-address" value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} placeholder="Where students can find you" />
      </div>

      <div className="pv-sec" id="pv-pin">
        <h3>Map pin</h3>
        <p className="pv-sub">Stand at your business and tap the button, so students can get directions.</p>
        <button type="button" className="dv-btn b" style={{ marginTop: 10 }} onClick={pin} disabled={locating}>
          {locating ? 'Finding you…' : form.location ? '📍 Update pin to where I am now' : '📍 Pin my business here'}
        </button>
        {form.location && (
          <p className="dv-hint">
            Pinned at {form.location.lat.toFixed(5)}, {form.location.lng.toFixed(5)} ·{' '}
            <a href={`https://www.google.com/maps?q=${form.location.lat},${form.location.lng}`} target="_blank" rel="noopener noreferrer" style={{ color: '#86efac' }}>check on the map ↗</a>
          </p>
        )}
      </div>

      <div className="pv-sec" id="pv-hours">
        <h3>Opening hours (Nigerian time)</h3>
        <div className="pv-presets">
          {PRESETS.map(pr => (
            <button key={pr.label} type="button" onClick={() => setForm({ ...form, hours: pr.hours, open24h: !!pr.open24h })}>{pr.label}</button>
          ))}
        </div>
        {!form.open24h && (
          <>
            {form.hours.map((h: Hours, i: number) => (
              <div key={i} style={{ border: '1px solid var(--line)', borderRadius: 14, padding: 12, marginTop: 10 }}>
                <input className="dv-input" value={h.label} placeholder="e.g. Mon - Sat" maxLength={40} onChange={e => updateRow(i, { label: e.target.value })} />
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '10px 0' }}>
                  {DAYS.map((d, di) => (
                    <button key={d} type="button" className={`dv-v${h.days.includes(di) ? ' on' : ''}`} style={{ padding: '8px 11px', flex: '0 0 auto' }} onClick={() => toggleDay(i, di)}>{d}</button>
                  ))}
                </div>
                <div className="pv-row">
                  <input className="dv-input" type="time" value={h.open} onChange={e => updateRow(i, { open: e.target.value })} />
                  <span>to</span>
                  <input className="dv-input" type="time" value={h.close} onChange={e => updateRow(i, { close: e.target.value })} />
                </div>
                <button type="button" className="dv-btn d" style={{ marginTop: 10, padding: 10, fontSize: 13 }} onClick={() => setForm({ ...form, hours: form.hours.filter((_: any, j: number) => j !== i) })}>Remove these hours</button>
              </div>
            ))}
            <button type="button" className="dv-btn g" style={{ marginTop: 10 }} onClick={() => setForm({ ...form, hours: [...form.hours, { label: '', days: [1, 2, 3, 4, 5, 6], open: '08:00', close: '18:00' }] })}>+ Add more opening hours</button>
          </>
        )}
        {form.open24h && <p className="dv-hint">Shown as “Open 24 hours”. Pick a preset above to switch back.</p>}
      </div>

      <div className="pv-sec" id="pv-services">
        <h3>What you offer</h3>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '10px 0' }}>
          {form.services.map((s: string) => (
            <span key={s} className="pv-chip" style={{ background: 'rgba(34,197,94,.16)', color: '#bbf7d0' }}>
              {s} <button type="button" aria-label={`Remove ${s}`} onClick={() => setForm({ ...form, services: form.services.filter((x: string) => x !== s) })} style={{ background: 'none', border: 0, color: 'inherit', cursor: 'pointer' }}>×</button>
            </span>
          ))}
        </div>
        <div className="pv-row">
          <input className="dv-input" value={serviceInput} maxLength={40} placeholder="Type a service and press Add" onChange={e => setServiceInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addService() } }} />
          <button type="button" className="dv-mini" onClick={() => addService()}>Add</button>
        </div>
        <div className="pv-sug">
          {(SUGGESTIONS[p.type] || []).filter(s => !form.services.includes(s)).map(s => (
            <button key={s} type="button" onClick={() => addService(s)}>+ {s}</button>
          ))}
        </div>
      </div>

      <div className="pv-sec" id="pv-contact">
        <h3>Contact</h3>
        <input className="dv-input" style={{ marginTop: 10 }} type="email" autoComplete="email" placeholder="Email (optional)" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
        <label className="dv-check">
          <input type="checkbox" checked={form.showPhone} onChange={e => setForm({ ...form, showPhone: e.target.checked })} />
          <span>Show my phone number ({p.phone}) to students so they can call me</span>
        </label>
      </div>

      <p className="dv-hint" style={{ textAlign: 'center', marginTop: 20 }}>Your business name and type can only be changed by the school’s health team.</p>
    </div>
  )

  return (
    <div className="dv pv">
      <style>{DRIVER_CSS}{CSS}</style>
      {Header}

      <div className="pv-wrap">
        <div className="pv-tabs" role="tablist">
          <button className={tab === 'overview' ? 'on' : ''} onClick={() => setTab('overview')}>📊 Overview</button>
          <button className={tab === 'edit' ? 'on' : ''} onClick={() => setTab('edit')}>✏️ Edit listing{dirty ? ' •' : ''}</button>
        </div>

        <div className="pv-grid">
          <div>{tab === 'overview' ? Overview : Edit}</div>
          {Preview}
        </div>
      </div>

      {dirty && (
        <div className="pv-savebar" role="status">
          <span style={{ flex: 1, fontSize: 13, fontWeight: 700 }}>You have unsaved changes</span>
          <button className="dv-mini" onClick={() => setForm(saved)}>Discard</button>
          <button className="dv-mini" style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }} disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      )}

      {toast && <div className={`pv-toast ${toast.ok ? 'ok' : 'bad'}`} role="status">{toast.text}</div>}
    </div>
  )
}