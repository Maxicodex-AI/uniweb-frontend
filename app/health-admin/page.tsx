'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { getAuthToken } from '../utils/auth'
import { useTheme } from '../context/ThemeContext'

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5001'

type Hours = { label: string; days: number[]; open: string; close: string }
type Settings = {
  centerName: string; centerPhone: string; emergencyPhone: string; securityPhone: string
  counsellingPhone: string; nationalEmergency: string; location: string
  open24h: boolean; hours: Hours[]; services: string[]
  updatedAt?: string | null; updatedBy?: { name?: string } | null
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const EMPTY: Settings = {
  centerName: 'School Medical Centre', centerPhone: '', emergencyPhone: '', securityPhone: '',
  counsellingPhone: '', nationalEmergency: '112', location: '', open24h: false, hours: [], services: [],
}

const fmt = (d?: string | null) =>
  d ? new Date(d).toLocaleString('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'

function describe(e: any): string {
  const a = e.actor?.name || 'System'
  const t = e.target?.label || ''
  const x = e.details || {}
  switch (e.action) {
    case 'head.appoint': return `${a} appointed ${t} as Health Head${x.replaced ? ` (replacing ${x.replaced})` : ''}`
    case 'head.remove': return `${a} removed ${t} as Health Head`
    case 'provider.register': return `${t || a} registered and is waiting for approval`
    case 'provider.approve': return `${a} approved ${t} (checked in person)`
    case 'provider.reject': return `${a} rejected ${t}${x.reason ? ` — “${x.reason}”` : ''}`
    case 'provider.suspend': return `${a} suspended ${t}${x.reason ? ` — “${x.reason}”` : ''}`
    case 'provider.reinstate': return `${a} reinstated ${t}`
    case 'settings.update': return `${a} updated the school health details (${(x.changed || []).join(', ')})`
    default: return `${a}: ${e.action}`
  }
}

// ===== Providers: approvals =====
const P_FILTERS: [string, string][] = [['pending', 'Pending'], ['approved', 'Approved'], ['suspended', 'Suspended'], ['rejected', 'Rejected'], ['', 'All']]
const P_TYPE: Record<string, string> = { pharmacy: 'Pharmacy', clinic: 'Clinic', shop: 'Shop' }

function ProvidersTab({ headers, colors, onChanged }: { headers: any; colors: any; onChanged: () => void }) {
  const { bgCard, bgSecondary, text, textSecondary, border } = colors
  const [filter, setFilter] = useState('pending')
  const [q, setQ] = useState('')
  const [list, setList] = useState<any[] | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [detail, setDetail] = useState<any>(null)
  const [checked, setChecked] = useState(false)
  const [reasonFor, setReasonFor] = useState<'reject' | 'suspend' | null>(null)
  const [reason, setReason] = useState('')
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    setList(null)
    const params = new URLSearchParams()
    if (filter) params.set('status', filter)
    if (q.trim()) params.set('q', q.trim())
    fetch(`${API_BASE}/api/health/providers?${params}`, { headers })
      .then(r => (r.ok ? r.json() : []))
      .then(setList)
      .catch(() => setList([]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, q, tick])

  useEffect(() => {
    setDetail(null); setChecked(false); setReasonFor(null); setReason(''); setNote(null)
    if (!openId) return
    fetch(`${API_BASE}/api/health/providers/${openId}`, { headers })
      .then(r => (r.ok ? r.json() : null))
      .then(setDetail)
      .catch(() => setDetail(null))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId, tick])

  const act = async (path: string, body?: any) => {
    const r = await fetch(`${API_BASE}/api/health/providers/${openId}/${path}`, { method: 'PUT', headers, body: JSON.stringify(body || {}) })
    const data = await r.json().catch(() => ({}))
    setNote({ ok: r.ok, text: data.message || (r.ok ? 'Done' : 'Something went wrong') })
    if (r.ok) { setReasonFor(null); setReason(''); setChecked(false); setTick(t => t + 1); onChanged() }
  }

  const p = detail?.provider
  const pill = (status: string): React.CSSProperties => ({
    borderRadius: 999, padding: '2px 10px', fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap',
    background: status === 'approved' ? '#dcfce7' : status === 'pending' ? '#fef3c7' : status === 'suspended' ? '#fee2e2' : bgSecondary,
    color: status === 'approved' ? '#166534' : status === 'pending' ? '#92400e' : status === 'suspended' ? '#b91c1c' : textSecondary,
  })
  const btn = (bg: string, color = '#fff'): React.CSSProperties => ({ background: bg, color, border: 'none', borderRadius: 9, padding: '10px 16px', fontWeight: 700, fontSize: 13, cursor: 'pointer' })

  return (
    <div>
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search by business, owner, phone or address…" style={{ width: '100%', padding: '10px 12px', borderRadius: 9, border: `1.5px solid ${border}`, background: bgCard, color: text, fontSize: 14, marginBottom: 10 }} />
      <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', marginBottom: 14 }}>
        {P_FILTERS.map(([k, l]) => (
          <button key={k} onClick={() => setFilter(k)} style={{ padding: '6px 14px', borderRadius: 999, border: `1px solid ${filter === k ? '#16a34a' : border}`, background: filter === k ? '#16a34a' : bgCard, color: filter === k ? '#fff' : text, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>{l}</button>
        ))}
      </div>

      {!list ? <p style={{ color: textSecondary }}>Loading…</p> : list.length === 0 ? (
        <div style={{ textAlign: 'center', color: textSecondary, padding: 30 }}>No providers here.</div>
      ) : list.map(x => (
        <div key={x._id} onClick={() => setOpenId(x._id)} style={{ background: bgCard, border: `1px solid ${border}`, borderRadius: 12, padding: '12px 14px', marginBottom: 8, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 700, color: text }}>{x.businessName} <span style={{ fontWeight: 500, color: textSecondary, fontSize: 12 }}>· {P_TYPE[x.type]}</span></div>
            <div style={{ fontSize: 12, color: textSecondary }}>{x.ownerName} · {x.phone} · {x.address}</div>
          </div>
          <span style={pill(x.accountStatus)}>{x.accountStatus}</span>
        </div>
      ))}

      {openId && (
        <div onClick={() => setOpenId(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.55)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: bgCard, color: text, borderRadius: 16, width: '100%', maxWidth: 560, maxHeight: '90vh', overflow: 'auto', padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 18 }}>{p ? p.businessName : 'Provider'}</h3>
              <button onClick={() => setOpenId(null)} aria-label="Close" style={{ background: 'none', border: 0, fontSize: 26, color: textSecondary, cursor: 'pointer' }}>×</button>
            </div>
            {!p ? <p style={{ color: textSecondary }}>Loading…</p> : (
              <>
                <div style={{ display: 'flex', gap: 8, margin: '8px 0 12px' }}>
                  <span style={pill(p.accountStatus)}>{p.accountStatus}</span>
                  <span style={pill('')}>{P_TYPE[p.type]}</span>
                  {p.verifiedInPerson && <span style={pill('approved')}>Checked in person</span>}
                </div>
                <div style={{ fontSize: 14, lineHeight: 1.7 }}>
                  <div><b>Owner:</b> {p.ownerName}</div>
                  <div><b>Phone:</b> <a href={`tel:${p.phone}`} style={{ color: '#16a34a' }}>{p.phone}</a></div>
                  {p.email && <div><b>Email:</b> {p.email}</div>}
                  <div><b>Address:</b> {p.address}</div>
                  {p.location?.lat != null && <div><b>Map pin:</b> <a href={`https://www.google.com/maps?q=${p.location.lat},${p.location.lng}`} target="_blank" rel="noopener noreferrer" style={{ color: '#16a34a' }}>open in Google Maps ↗</a></div>}
                  {p.description && <div><b>About:</b> {p.description}</div>}
                  {p.services?.length > 0 && <div><b>Services:</b> {p.services.join(', ')}</div>}
                  {p.open24h ? <div><b>Hours:</b> Open 24 hours</div> : p.hours?.length > 0 && <div><b>Hours:</b> {p.hours.map((h: any) => `${h.label || 'Open'} ${h.open}-${h.close}`).join(' · ')}</div>}
                  {p.statusReason && <div><b>Reason:</b> {p.statusReason}</div>}
                  <div style={{ color: textSecondary, fontSize: 12 }}>Registered {fmt(p.createdAt)}{p.reviewedBy?.name ? ` · last reviewed by ${p.reviewedBy.name}` : ''}</div>
                </div>

                {note && <div style={{ marginTop: 12, padding: '10px 12px', borderRadius: 10, fontSize: 13, background: note.ok ? '#f0fdf4' : '#fef2f2', color: note.ok ? '#166534' : '#b91c1c' }}>{note.text}</div>}

                <div style={{ marginTop: 16 }}>
                  {(p.accountStatus === 'pending' || p.accountStatus === 'rejected') && (
                    <>
                      <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 14, padding: 12, border: `1px solid ${border}`, borderRadius: 10, marginBottom: 10 }}>
                        <input type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} style={{ width: 20, height: 20, marginTop: 2 }} />
                        <span>I checked this business in person (or confirmed it with school management).</span>
                      </label>
                      <button disabled={!checked} onClick={() => act('approve', { verifiedInPerson: true })} style={{ ...btn('#16a34a'), opacity: checked ? 1 : 0.5, marginRight: 8 }}>Approve</button>
                    </>
                  )}
                  {p.accountStatus === 'pending' && <button onClick={() => setReasonFor('reject')} style={btn('#dc2626')}>Reject</button>}
                  {p.accountStatus === 'approved' && <button onClick={() => setReasonFor('suspend')} style={btn('#dc2626')}>Suspend (hides it from students)</button>}
                  {p.accountStatus === 'suspended' && <button onClick={() => act('reinstate')} style={btn('#16a34a')}>Reinstate</button>}
                </div>

                {reasonFor && (
                  <div style={{ marginTop: 12 }}>
                    <textarea value={reason} onChange={e => setReason(e.target.value)} maxLength={300} placeholder="Reason (the provider will see this)" style={{ width: '100%', minHeight: 70, padding: 10, borderRadius: 9, border: `1.5px solid ${border}`, background: bgSecondary, color: text, fontSize: 14 }} />
                    <button disabled={reason.trim().length < 3} onClick={() => act(reasonFor, { reason })} style={{ ...btn('#dc2626'), marginTop: 8, opacity: reason.trim().length < 3 ? 0.5 : 1 }}>Confirm {reasonFor}</button>
                  </div>
                )}

                {detail.history?.length > 0 && (
                  <div style={{ marginTop: 18 }}>
                    <div style={{ fontSize: 12, fontWeight: 800, color: textSecondary, textTransform: 'uppercase' }}>History</div>
                    {detail.history.map((e: any) => <div key={e._id} style={{ borderLeft: `3px solid ${border}`, paddingLeft: 10, margin: '8px 0', fontSize: 13 }}>{describe(e)}<div style={{ fontSize: 11, color: textSecondary }}>{fmt(e.createdAt)}</div></div>)}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default function HealthAdminPage() {
  const { bg, bgCard, bgSecondary, text, textSecondary, border } = useTheme()
  const token = getAuthToken()

  const [phase, setPhase] = useState<'loading' | 'denied' | 'ready'>('loading')
  const [actor, setActor] = useState<{ name: string; kind: string } | null>(null)
  const [tab, setTab] = useState<'settings' | 'providers' | 'activity'>('settings')
  const [pendingProviders, setPendingProviders] = useState(0)
  const [s, setS] = useState<Settings>(EMPTY)
  const [serviceInput, setServiceInput] = useState('')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [audit, setAudit] = useState<any[] | null>(null)

  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

  useEffect(() => {
    if (!token) { setPhase('denied'); return }
    ;(async () => {
      try {
        const me = await fetch(`${API_BASE}/api/health/me`, { headers })
        if (!me.ok) { setPhase('denied'); return }
        const meData = await me.json()
        setActor(meData.actor)
        setPendingProviders(meData.counts?.pendingProviders || 0)
        const r = await fetch(`${API_BASE}/api/health/settings`, { headers })
        if (r.ok) setS({ ...EMPTY, ...(await r.json()) })
        setPhase('ready')
      } catch { setPhase('denied') }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (phase !== 'ready' || tab !== 'activity') return
    fetch(`${API_BASE}/api/health/audit?limit=50`, { headers })
      .then(r => (r.ok ? r.json() : []))
      .then(setAudit)
      .catch(() => setAudit([]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, tab])

  const set = (k: keyof Settings) => (e: any) => setS({ ...s, [k]: e.target.value })

  const save = async () => {
    setSaving(true)
    setMsg(null)
    try {
      const res = await fetch(`${API_BASE}/api/health/settings`, { method: 'PUT', headers, body: JSON.stringify(s) })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        setS({ ...EMPTY, ...data.settings })
        setMsg({ ok: true, text: data.message === 'Saved' ? 'Saved. Students see the new details straight away.' : 'Nothing had changed.' })
      } else setMsg({ ok: false, text: data.message || 'Could not save' })
    } catch { setMsg({ ok: false, text: 'No connection. Please try again.' }) }
    setSaving(false)
  }

  const updateRow = (i: number, patch: Partial<Hours>) => setS({ ...s, hours: s.hours.map((h, j) => (j === i ? { ...h, ...patch } : h)) })
  const toggleDay = (i: number, d: number) => {
    const days = s.hours[i].days.includes(d) ? s.hours[i].days.filter(x => x !== d) : [...s.hours[i].days, d].sort()
    updateRow(i, { days })
  }
  const addService = () => {
    const v = serviceInput.trim()
    if (v && !s.services.includes(v)) setS({ ...s, services: [...s.services, v] })
    setServiceInput('')
  }

  const card: React.CSSProperties = { background: bgCard, border: `1px solid ${border}`, borderRadius: 14, padding: 20, marginBottom: 16 }
  const input: React.CSSProperties = { width: '100%', padding: '10px 12px', borderRadius: 9, border: `1.5px solid ${border}`, background: bgSecondary, color: text, fontSize: 14 }
  const label: React.CSSProperties = { display: 'block', fontSize: 12, fontWeight: 700, color: textSecondary, margin: '12px 0 5px' }
  const tabBtn = (k: 'settings' | 'providers' | 'activity', l: string) => (
    <button onClick={() => setTab(k)} style={{ padding: '10px 18px', border: 'none', background: 'none', cursor: 'pointer', fontWeight: tab === k ? 800 : 500, fontSize: 14, color: tab === k ? '#16a34a' : textSecondary, borderBottom: `3px solid ${tab === k ? '#16a34a' : 'transparent'}` }}>{l}</button>
  )

  if (phase === 'loading') return <div style={{ padding: 60, textAlign: 'center', color: textSecondary, background: bg }}>Opening…</div>
  if (phase === 'denied') {
    return (
      <div style={{ background: bg, minHeight: 'calc(100vh - 60px)', padding: 24 }}>
        <div style={{ ...card, maxWidth: 440, margin: '40px auto', textAlign: 'center' }}>
          <div style={{ fontSize: 44 }}>🏥</div>
          <h1 style={{ fontSize: 20, margin: '8px 0', color: text }}>Health admin</h1>
          <p style={{ color: textSecondary, fontSize: 14 }}>This area is for the Health Head and the Super Admin. Sign in with that account.</p>
          <Link href="/login?redirect=/health-admin" style={{ display: 'inline-block', marginTop: 12, background: '#16a34a', color: '#fff', padding: '11px 20px', borderRadius: 10, fontWeight: 700, textDecoration: 'none' }}>Sign in</Link>
        </div>
      </div>
    )
  }

  return (
    <div style={{ background: bg, minHeight: 'calc(100vh - 60px)' }}>
      <div style={{ background: 'linear-gradient(135deg, #0c4a6e, #0369a1)', color: '#fff', padding: '28px 24px 60px' }}>
        <div style={{ maxWidth: 860, margin: '0 auto' }}>
          <div style={{ fontSize: 12, opacity: 0.8 }}>{actor?.name} · {actor?.kind === 'head' ? 'Health Head' : 'Super Admin'}</div>
          <h1 style={{ fontSize: 26, fontWeight: 800, margin: '4px 0' }}>🏥 Health admin</h1>
          <p style={{ margin: 0, fontSize: 13, opacity: 0.85 }}>The details students see on the Health page. Keep the numbers correct: in an emergency students will call them.</p>
        </div>
      </div>

      <div style={{ maxWidth: 860, margin: '-36px auto 0', padding: '0 24px 48px' }}>
        <div style={{ ...card, padding: '0 8px', display: 'flex' }}>{tabBtn('settings', 'School health details')}{tabBtn('providers', pendingProviders > 0 ? `Providers (${pendingProviders} new)` : 'Providers')}{tabBtn('activity', 'Activity')}</div>

        {tab === 'settings' && (
          <>
            <div style={card}>
              <h2 style={{ fontSize: 16, margin: 0, color: text }}>Phone numbers</h2>
              <p style={{ fontSize: 12, color: textSecondary, margin: '2px 0 0' }}>Leave a number empty until it is confirmed. Students then see “not set yet” instead of a broken call button.</p>
              {([
                ['centerPhone', 'Medical centre'], ['emergencyPhone', 'Medical centre emergency / ambulance line'],
                ['securityPhone', 'Campus security'], ['counsellingPhone', 'Campus counselling'],
                ['nationalEmergency', 'National emergency number (112 by default)'],
              ] as [keyof Settings, string][]).map(([k, l]) => (
                <div key={k}>
                  <label style={label}>{l}</label>
                  <input style={input} type="tel" inputMode="tel" value={String(s[k] ?? '')} onChange={set(k)} placeholder="e.g. 08012345678" />
                </div>
              ))}
            </div>

            <div style={card}>
              <h2 style={{ fontSize: 16, margin: 0, color: text }}>Medical centre</h2>
              <label style={label}>Name</label>
              <input style={input} value={s.centerName} onChange={set('centerName')} maxLength={80} />
              <label style={label}>Location</label>
              <input style={input} value={s.location} onChange={set('location')} maxLength={160} placeholder="e.g. Beside the Senate Building" />

              <label style={{ ...label, display: 'flex', alignItems: 'center', gap: 8, color: text, fontSize: 14 }}>
                <input type="checkbox" checked={s.open24h} onChange={e => setS({ ...s, open24h: e.target.checked })} style={{ width: 18, height: 18 }} />
                Open 24 hours
              </label>

              {!s.open24h && (
                <>
                  <label style={label}>Opening hours (Nigerian time)</label>
                  {s.hours.map((h, i) => (
                    <div key={i} style={{ border: `1px solid ${border}`, borderRadius: 10, padding: 12, marginBottom: 8 }}>
                      <input style={{ ...input, marginBottom: 8 }} value={h.label} onChange={e => updateRow(i, { label: e.target.value })} placeholder="Label, e.g. Mon - Fri" maxLength={40} />
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                        {DAYS.map((d, di) => (
                          <button key={d} type="button" onClick={() => toggleDay(i, di)} style={{ padding: '6px 11px', borderRadius: 999, border: `1px solid ${h.days.includes(di) ? '#16a34a' : border}`, background: h.days.includes(di) ? '#16a34a' : bgSecondary, color: h.days.includes(di) ? '#fff' : text, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>{d}</button>
                        ))}
                      </div>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <input style={{ ...input, width: 120 }} type="time" value={h.open} onChange={e => updateRow(i, { open: e.target.value })} />
                        <span style={{ color: textSecondary }}>to</span>
                        <input style={{ ...input, width: 120 }} type="time" value={h.close} onChange={e => updateRow(i, { close: e.target.value })} />
                        <button type="button" onClick={() => setS({ ...s, hours: s.hours.filter((_, j) => j !== i) })} style={{ marginLeft: 'auto', background: '#fef2f2', color: '#dc2626', border: 'none', borderRadius: 8, padding: '8px 12px', cursor: 'pointer', fontWeight: 600, fontSize: 12 }}>Remove</button>
                      </div>
                    </div>
                  ))}
                  <button type="button" onClick={() => setS({ ...s, hours: [...s.hours, { label: '', days: [1, 2, 3, 4, 5], open: '08:00', close: '16:00' }] })} style={{ background: bgSecondary, border: `1px dashed ${border}`, color: text, borderRadius: 10, padding: '10px 16px', cursor: 'pointer', fontWeight: 600, fontSize: 13 }}>+ Add opening hours</button>
                </>
              )}

              <label style={label}>Services offered</label>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                {s.services.map(sv => (
                  <span key={sv} style={{ background: bgSecondary, border: `1px solid ${border}`, borderRadius: 999, padding: '4px 6px 4px 12px', fontSize: 13, color: text }}>
                    {sv} <button type="button" onClick={() => setS({ ...s, services: s.services.filter(x => x !== sv) })} aria-label={`Remove ${sv}`} style={{ background: 'none', border: 0, cursor: 'pointer', color: textSecondary, fontSize: 16 }}>×</button>
                  </span>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input style={input} value={serviceInput} onChange={e => setServiceInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addService() } }} placeholder="e.g. General consultation" maxLength={40} />
                <button type="button" onClick={addService} style={{ background: '#16a34a', color: '#fff', border: 'none', borderRadius: 9, padding: '0 18px', fontWeight: 700, cursor: 'pointer' }}>Add</button>
              </div>
            </div>

            {msg && <div style={{ ...card, background: msg.ok ? '#f0fdf4' : '#fef2f2', borderColor: msg.ok ? '#bbf7d0' : '#fecaca', color: msg.ok ? '#166534' : '#b91c1c', fontSize: 14 }}>{msg.text}</div>}

            <button onClick={save} disabled={saving} style={{ width: '100%', background: '#16a34a', color: '#fff', border: 'none', borderRadius: 12, padding: 15, fontWeight: 800, fontSize: 15, cursor: 'pointer', opacity: saving ? 0.6 : 1 }}>
              {saving ? 'Saving…' : 'Save changes'}
            </button>
            <p style={{ fontSize: 12, color: textSecondary, textAlign: 'center', marginTop: 8 }}>
              Last updated {fmt(s.updatedAt)}{s.updatedBy?.name ? ` by ${s.updatedBy.name}` : ''}
            </p>
          </>
        )}

        {tab === 'providers' && (
          <ProvidersTab headers={headers} colors={{ bgCard, bgSecondary, text, textSecondary, border }} onChanged={async () => {
            const r = await fetch(`${API_BASE}/api/health/me`, { headers })
            if (r.ok) setPendingProviders((await r.json()).counts?.pendingProviders || 0)
          }} />
        )}

        {tab === 'activity' && (
          <div style={card}>
            <h2 style={{ fontSize: 16, margin: '0 0 12px', color: text }}>Activity</h2>
            {!audit ? <p style={{ color: textSecondary }}>Loading…</p> : audit.length === 0 ? <p style={{ color: textSecondary }}>Nothing has happened yet.</p> : (
              audit.map(e => (
                <div key={e._id} style={{ borderLeft: `3px solid ${border}`, paddingLeft: 10, marginBottom: 10, fontSize: 13, color: text }}>
                  {describe(e)}<div style={{ fontSize: 11, color: textSecondary }}>{fmt(e.createdAt)}</div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  )
}