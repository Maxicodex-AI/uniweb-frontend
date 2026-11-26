'use client'

import { useCallback, useEffect, useState } from 'react'
import { DRIVER_CSS } from '../driver/driverStyles'

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5001'

type Hours = { label: string; days: number[]; open: string; close: string }
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const TYPE_LABEL: Record<string, string> = { pharmacy: 'Pharmacy', clinic: 'Clinic', shop: 'Shop' }

export default function ProviderPortal() {
  const [p, setP] = useState<any>(null)
  const [form, setForm] = useState<any>(null)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [serviceInput, setServiceInput] = useState('')
  const [locating, setLocating] = useState(false)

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

  const load = useCallback(async () => {
    const r = await api('/me')
    if (r.ok) {
      setP(r.data)
      setForm({
        description: r.data.description || '', address: r.data.address || '', email: r.data.email || '',
        showPhone: r.data.showPhone !== false, open24h: !!r.data.open24h,
        hours: r.data.hours || [], services: r.data.services || [],
        location: r.data.location && r.data.location.lat != null ? r.data.location : null,
      })
    }
  }, [api])

  useEffect(() => {
    if (!localStorage.getItem('provider_token')) { window.location.href = '/provider-login'; return }
    load()
  }, [load])

  // While waiting for approval, check every minute
  useEffect(() => {
    if (p?.accountStatus !== 'pending') return
    const t = setInterval(load, 60000)
    return () => clearInterval(t)
  }, [p?.accountStatus, load])

  const signOut = () => { localStorage.removeItem('provider_token'); window.location.href = '/provider-login' }

  if (!p || !form) {
    return <div className="dv"><style>{DRIVER_CSS}</style><div className="dv-center" style={{ textAlign: 'center' }}><div><div style={{ fontSize: 54 }}>🏪</div><p style={{ color: 'var(--mut)' }}>Opening your portal…</p></div></div></div>
  }

  const Header = (
    <div className="dv-top">
      <span style={{ fontSize: 26 }}>🏪</span>
      <div className="who"><b>{p.businessName}</b><small>{TYPE_LABEL[p.type]} · {p.ownerName}</small></div>
      <button className="dv-mini" onClick={signOut}>Sign out</button>
    </div>
  )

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

  // ----- Approved: manage the listing -----
  const setStatus = async (status: string) => {
    const r = await api('/status', 'PUT', { status })
    if (r.ok) setP(r.data.provider)
  }
  const save = async () => {
    setSaving(true); setMsg(null)
    const r = await api('/me', 'PUT', { ...form, location: form.location })
    setSaving(false)
    if (r.ok) { setMsg({ ok: true, text: 'Saved. Students see the new details.' }); setP(r.data.provider) }
    else setMsg({ ok: false, text: r.data?.message || 'Could not save' })
  }
  const pin = () => {
    if (!navigator.geolocation) return setMsg({ ok: false, text: 'This phone cannot share its location.' })
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      pos => { setForm({ ...form, location: { lat: pos.coords.latitude, lng: pos.coords.longitude } }); setLocating(false) },
      () => { setLocating(false); setMsg({ ok: false, text: 'Location was not shared. Stand at your business and try again.' }) },
      { enableHighAccuracy: true, timeout: 12000 }
    )
  }
  const updateRow = (i: number, patch: Partial<Hours>) => setForm({ ...form, hours: form.hours.map((h: Hours, j: number) => (j === i ? { ...h, ...patch } : h)) })
  const toggleDay = (i: number, d: number) => {
    const days = form.hours[i].days.includes(d) ? form.hours[i].days.filter((x: number) => x !== d) : [...form.hours[i].days, d].sort()
    updateRow(i, { days })
  }
  const addService = () => {
    const v = serviceInput.trim()
    if (v && !form.services.includes(v)) setForm({ ...form, services: [...form.services, v] })
    setServiceInput('')
  }

  const live = p.liveStatus
  const fresh = p.liveStatusUpdatedAt && Date.now() - new Date(p.liveStatusUpdatedAt).getTime() < 12 * 3600 * 1000

  return (
    <div className="dv"><style>{DRIVER_CSS}</style>
      {Header}
      <div className="dv-wrap">
        <div className="dv-card">
          <h2 style={{ fontSize: 17, fontWeight: 800 }}>Right now, we are…</h2>
          <p style={{ color: 'var(--mut)', fontSize: 12, margin: '2px 0 12px' }}>One tap. Students see this straight away. It lasts 12 hours, then your opening hours take over.</p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
            {[['open', '🟢 Open'], ['busy', '🟡 Busy'], ['closed', '🔴 Closed']].map(([k, l]) => (
              <button key={k} className={`dv-v${fresh && live === k ? ' on' : ''}`} style={{ padding: '16px 6px' }} onClick={() => setStatus(k)}><b style={{ fontSize: 15 }}>{l}</b></button>
            ))}
          </div>
        </div>

        <div className="dv-card" style={{ marginTop: 14 }}>
          <h2 style={{ fontSize: 17, fontWeight: 800 }}>Your listing</h2>

          <label className="dv-label">About your business</label>
          <textarea className="dv-input" rows={3} maxLength={500} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="What you offer, in a sentence or two" />

          <label className="dv-label">Address</label>
          <input className="dv-input" value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} />

          <label className="dv-label">Map pin</label>
          <button type="button" className="dv-btn b" onClick={pin} disabled={locating}>{locating ? 'Finding you…' : form.location ? '📍 Update pin to where I am now' : '📍 Pin my business here'}</button>
          <p className="dv-hint">{form.location ? `Pinned at ${form.location.lat.toFixed(5)}, ${form.location.lng.toFixed(5)}` : 'Stand at your business and tap the button so students can find you.'}</p>

          <label className="dv-label">Opening hours (Nigerian time)</label>
          <label className="dv-check" style={{ marginTop: 0 }}>
            <input type="checkbox" checked={form.open24h} onChange={e => setForm({ ...form, open24h: e.target.checked })} />
            <span>Open 24 hours</span>
          </label>
          {!form.open24h && (
            <>
              {form.hours.map((h: Hours, i: number) => (
                <div key={i} style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 12, marginTop: 10 }}>
                  <input className="dv-input" value={h.label} placeholder="e.g. Mon - Sat" maxLength={40} onChange={e => updateRow(i, { label: e.target.value })} />
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '10px 0' }}>
                    {DAYS.map((d, di) => (
                      <button key={d} type="button" className={`dv-v${h.days.includes(di) ? ' on' : ''}`} style={{ padding: '8px 11px', flex: '0 0 auto' }} onClick={() => toggleDay(i, di)}>{d}</button>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input className="dv-input" type="time" value={h.open} onChange={e => updateRow(i, { open: e.target.value })} />
                    <span>to</span>
                    <input className="dv-input" type="time" value={h.close} onChange={e => updateRow(i, { close: e.target.value })} />
                  </div>
                  <button type="button" className="dv-btn d" style={{ marginTop: 10, padding: 10, fontSize: 13 }} onClick={() => setForm({ ...form, hours: form.hours.filter((_: any, j: number) => j !== i) })}>Remove these hours</button>
                </div>
              ))}
              <button type="button" className="dv-btn g" style={{ marginTop: 10 }} onClick={() => setForm({ ...form, hours: [...form.hours, { label: '', days: [1, 2, 3, 4, 5, 6], open: '08:00', close: '18:00' }] })}>+ Add opening hours</button>
            </>
          )}

          <label className="dv-label">What you offer</label>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
            {form.services.map((s: string) => (
              <span key={s} className="dv-tag" style={{ background: 'var(--ok-bg)', color: '#bbf7d0' }}>{s} <button type="button" onClick={() => setForm({ ...form, services: form.services.filter((x: string) => x !== s) })} style={{ background: 'none', border: 0, color: 'inherit', cursor: 'pointer' }}>×</button></span>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input className="dv-input" value={serviceInput} maxLength={40} placeholder="e.g. Prescriptions" onChange={e => setServiceInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addService() } }} />
            <button type="button" className="dv-mini" onClick={addService}>Add</button>
          </div>

          <label className="dv-label">Contact</label>
          <input className="dv-input" type="email" placeholder="Email (optional)" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
          <label className="dv-check">
            <input type="checkbox" checked={form.showPhone} onChange={e => setForm({ ...form, showPhone: e.target.checked })} />
            <span>Show my phone number ({p.phone}) to students so they can call me</span>
          </label>

          {msg && <div className={`dv-alert ${msg.ok ? 'ok' : 'bad'}`}>{msg.text}</div>}
          <button className="dv-btn p" style={{ marginTop: 18 }} disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save my listing'}</button>
        </div>
        <p className="dv-hint" style={{ textAlign: 'center', marginTop: 14 }}>Your business name and type can only be changed by the school’s health team.</p>
      </div>
    </div>
  )
}