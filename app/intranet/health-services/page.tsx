'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { useTheme } from '../../context/ThemeContext' // app/intranet/health-services/ -> app/context/
import { getAuthToken } from '../../utils/auth'
import { classifyText, decide, openStatus } from './triage'
import type { Hours, Severity, Tier, Topic } from './triage'

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5001'

// The school's health details come from the server (edited in the health admin
// portal). If the server cannot be reached, the last copy saved on this phone is
// used, and failing that these safe defaults: the national emergency number
// always works.
type Info = {
  centerName: string; centerPhone: string; emergencyPhone: string; securityPhone: string
  counsellingPhone: string; nationalEmergency: string; location: string
  open24h: boolean; hours: Hours[]; services: string[]; serverNow?: string
}
const DEFAULT_INFO: Info = {
  centerName: 'School Medical Centre', centerPhone: '', emergencyPhone: '', securityPhone: '',
  counsellingPhone: '', nationalEmergency: '112', location: '', open24h: false, hours: [], services: [],
}

const RED_FLAGS = [
  'Difficulty breathing',
  'Chest pain or tightness',
  'Fainting, or confused and not making sense',
  'A fit or seizure',
  'Heavy bleeding that will not stop',
]

type Step = 'home' | 'redflags' | 'severity' | 'mentalcheck' | 'result'

// ===== Small shared pieces =====
function CallRow({ label, number }: { label: string; number: string }) {
  if (!number) {
    return (
      <div style={{ border: '2px dashed rgba(255,255,255,0.4)', borderRadius: 12, padding: '14px 18px', fontSize: 14, color: 'rgba(255,255,255,0.8)' }}>
        ⚠️ {label}: number not set yet
      </div>
    )
  }
  return (
    <a
      href={`tel:${number.replace(/\s+/g, '')}`}
      style={{ display: 'flex', alignItems: 'center', gap: 12, textDecoration: 'none', background: '#fff', color: '#7f1d1d', borderRadius: 12, padding: '16px 18px', fontSize: 16, fontWeight: 800 }}
    >
      <span style={{ fontSize: 22 }}>📞</span>
      <span style={{ flex: 1 }}>{label}</span>
      <span>{number}</span>
    </a>
  )
}

// The student's location stays in the browser. It is never sent to UniWeb.
function LocationHelp() {
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  const ask = () => {
    setError('')
    if (!navigator.geolocation) { setError('Your phone or browser cannot share location.'); return }
    navigator.geolocation.getCurrentPosition(
      pos => setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => setError('Location was not shared. The numbers above still work.'),
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }
  const copy = async () => {
    if (!coords) return
    try {
      await navigator.clipboard.writeText(`https://maps.google.com/?q=${coords.lat},${coords.lng}`)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch { setError('Could not copy. Please share your location another way.') }
  }

  return (
    <div style={{ marginTop: 16, color: '#fff' }}>
      {!coords ? (
        <>
          <button onClick={ask} style={{ width: '100%', padding: '14px 18px', borderRadius: 12, cursor: 'pointer', border: '2px solid rgba(255,255,255,0.5)', background: 'rgba(255,255,255,0.12)', color: '#fff', fontSize: 15, fontWeight: 700 }}>
            📍 Share my location to find the nearest hospital
          </button>
          <p style={{ fontSize: 12, margin: '8px 0 0', opacity: 0.8 }}>Optional. Your location stays on your phone and is not sent to UniWeb.</p>
        </>
      ) : (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <a href={`https://www.google.com/maps/search/hospital/@${coords.lat},${coords.lng},15z`} target="_blank" rel="noopener noreferrer"
            style={{ flex: 1, minWidth: 180, textAlign: 'center', textDecoration: 'none', background: '#fff', color: '#7f1d1d', borderRadius: 12, padding: '14px 16px', fontWeight: 800, fontSize: 14 }}>
            🏥 Open nearby hospitals in Maps
          </a>
          <button onClick={copy} style={{ flex: 1, minWidth: 180, background: 'rgba(255,255,255,0.15)', color: '#fff', border: '2px solid rgba(255,255,255,0.5)', borderRadius: 12, padding: '14px 16px', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>
            {copied ? '✅ Copied' : '📋 Copy my location to send'}
          </button>
        </div>
      )}
      {error && <p style={{ fontSize: 13, margin: '10px 0 0' }}>{error}</p>}
    </div>
  )
}

// ===== Approved pharmacies and clinics =====
type Place = {
  _id: string; businessName: string; type: string; address: string; description: string
  services: string[]; hours: Hours[]; open24h: boolean; location: { lat: number; lng: number } | null
  phone: string; status: { state: 'open' | 'busy' | 'closed' | 'unknown'; text: string }
}

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371, rad = (x: number) => (x * Math.PI) / 180
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng)
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s))
}

function Directory({ focus, c }: { focus: 'general' | 'pharmacy'; c: { card: React.CSSProperties; text: string; textSecondary: string; bgSecondary: string; border: string } }) {
  const [places, setPlaces] = useState<Place[] | null>(null)
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null)
  const [locMsg, setLocMsg] = useState('')

  // Anonymous counts for the owners' dashboards (no student is identified)
  const track = (id: string, type: 'call' | 'directions') => {
    const token = getAuthToken()
    if (!token) return
    fetch(`${API_BASE}/api/health/directory/${id}/event`, {
      method: 'POST', keepalive: true,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ type }),
    }).catch(() => {})
  }

  useEffect(() => {
    const token = getAuthToken()
    if (!token) { setPlaces([]); return }
    const q = focus === 'pharmacy' ? '?type=pharmacy' : ''
    fetch(`${API_BASE}/api/health/directory${q}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => (r.ok ? r.json() : { places: [] }))
      .then(d => {
        const list: Place[] = (d.places || []).filter((p: Place) => p.type !== 'shop')
        setPlaces(list)

        // Count a view once per place per day on this phone
        try {
          const key = `health_viewed_${new Date().toISOString().slice(0, 10)}`
          const seen: string[] = JSON.parse(localStorage.getItem(key) || '[]')
          const fresh = list.map(p => p._id).filter(id => !seen.includes(id))
          if (fresh.length) {
            fetch(`${API_BASE}/api/health/directory/views`, {
              method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ ids: fresh }),
            }).catch(() => {})
            localStorage.setItem(key, JSON.stringify([...seen, ...fresh]))
          }
        } catch { /* statistics are optional */ }
      })
      .catch(() => setPlaces([]))
  }, [focus])

  // The student's location stays on the phone: distances are worked out here
  const showDistances = () => {
    setLocMsg('')
    if (!navigator.geolocation) return setLocMsg('Your phone cannot share location.')
    navigator.geolocation.getCurrentPosition(
      pos => setMe({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => setLocMsg('Location was not shared. The list still works.'),
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  const rank = (p: Place) => (p.status.state === 'open' ? 0 : p.status.state === 'busy' ? 1 : p.status.state === 'unknown' ? 2 : 3)
  const dist = (p: Place) => (me && p.location ? haversineKm(me, p.location) : null)
  const sorted = (places || []).slice().sort((a, b) => rank(a) - rank(b) || (dist(a) ?? 1e9) - (dist(b) ?? 1e9))
  const tone = (s: string) => (s === 'open' ? ['#dcfce7', '#15803d'] : s === 'busy' ? ['#fef3c7', '#92400e'] : s === 'closed' ? ['#fee2e2', '#b91c1c'] : [c.bgSecondary, c.textSecondary])

  return (
    <div style={{ ...c.card, marginTop: 16 }}>
      <h3 style={{ fontSize: 16, fontWeight: 800, color: c.text, margin: '0 0 4px' }}>
        💊 {focus === 'pharmacy' ? 'Pharmacies near campus' : 'Pharmacies and clinics near campus'}
      </h3>
      <p style={{ fontSize: 12, color: c.textSecondary, margin: '0 0 12px' }}>Approved by the school’s health team. For prescriptions, or if symptoms last or get worse, visit the medical centre first.</p>

      {places && places.length > 0 && !me && (
        <button onClick={showDistances} style={{ background: c.bgSecondary, border: `1px solid ${c.border}`, color: c.text, borderRadius: 10, padding: '9px 14px', fontWeight: 600, fontSize: 13, cursor: 'pointer', marginBottom: 12 }}>
          📍 Show distance from me
        </button>
      )}
      {locMsg && <p style={{ fontSize: 12, color: c.textSecondary }}>{locMsg}</p>}

      {!places ? (
        <p style={{ fontSize: 13, color: c.textSecondary }}>Loading…</p>
      ) : sorted.length === 0 ? (
        <p style={{ fontSize: 13, color: c.textSecondary, margin: 0 }}>No approved pharmacies or clinics are listed yet. Please visit the medical centre.</p>
      ) : sorted.map(p => {
        const d = dist(p)
        const [bgc, fg] = tone(p.status.state)
        return (
          <div key={p._id} style={{ borderTop: `1px solid ${c.border}`, padding: '14px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontWeight: 800, color: c.text, fontSize: 15 }}>{p.businessName}</div>
                <div style={{ fontSize: 12, color: c.textSecondary }}>{p.type === 'pharmacy' ? 'Pharmacy' : 'Clinic'} · {p.address}{d != null ? ` · ${d < 1 ? `${Math.round(d * 1000)} m` : `${d.toFixed(1)} km`} away` : ''}</div>
              </div>
              <span style={{ background: bgc, color: fg, borderRadius: 999, padding: '3px 10px', fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap' }}>{p.status.text}</span>
            </div>
            {p.description && <p style={{ fontSize: 13, color: c.textSecondary, margin: '6px 0 0' }}>{p.description}</p>}
            {p.services.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                {p.services.map(s => <span key={s} style={{ background: c.bgSecondary, color: c.text, borderRadius: 999, padding: '3px 10px', fontSize: 11, fontWeight: 600 }}>{s}</span>)}
              </div>
            )}
            {!p.open24h && p.hours.length > 0 && (
              <div style={{ fontSize: 12, color: c.textSecondary, marginTop: 6 }}>{p.hours.map(h => `${h.label || 'Open'} ${h.open}-${h.close}`).join(' · ')}</div>
            )}
            <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
              {p.phone && <a href={`tel:${p.phone}`} onClick={() => track(p._id, 'call')} style={{ background: '#16a34a', color: '#fff', textDecoration: 'none', borderRadius: 9, padding: '8px 14px', fontWeight: 700, fontSize: 13 }}>📞 Call</a>}
              {p.location && <a href={`https://www.google.com/maps/dir/?api=1&destination=${p.location.lat},${p.location.lng}`} target="_blank" rel="noopener noreferrer" onClick={() => track(p._id, 'directions')} style={{ background: c.bgSecondary, color: c.text, textDecoration: 'none', borderRadius: 9, padding: '8px 14px', fontWeight: 600, fontSize: 13, border: `1px solid ${c.border}` }}>🧭 Directions</a>}
            </div>
          </div>
        )
      })}

      <p style={{ fontSize: 12, color: c.textSecondary, margin: '14px 0 0', textAlign: 'center' }}>
        Own a pharmacy or clinic? <a href="/provider-login" style={{ color: '#16a34a', fontWeight: 700 }}>Register your business</a> so students can find you.
      </p>
    </div>
  )
}

export default function HealthServicesPage() {
  const { bg, bgCard, bgSecondary, text, textSecondary, border, isDark } = useTheme()

  const [name, setName] = useState('')
  const [info, setInfo] = useState<Info>(DEFAULT_INFO)
  const [infoLoaded, setInfoLoaded] = useState(false)
  const clockOffset = useRef(0) // server time minus phone time

  const [step, setStep] = useState<Step>('home')
  const [topic, setTopic] = useState<Topic>('unwell')
  const [typed, setTyped] = useState('')
  const [textTier, setTextTier] = useState<Tier | null>(null)
  const [flags, setFlags] = useState<boolean[]>(RED_FLAGS.map(() => false))
  const [result, setResult] = useState<Tier>('ROUTINE')
  const [focus, setFocus] = useState<'general' | 'pharmacy'>('general')

  // ----- Load the student's name and the school's health details -----
  useEffect(() => {
    const token = getAuthToken()
    if (token) {
      fetch(`${API_BASE}/api/users/me`, { headers: { Authorization: `Bearer ${token}` } })
        .then(res => (res.ok ? res.json() : null))
        .then(data => { if (data?.name) setName(String(data.name)) })
        .catch(() => {})
    }

    // Last good copy from this phone, so the page still works offline
    try {
      const saved = localStorage.getItem('health_info')
      if (saved) setInfo({ ...DEFAULT_INFO, ...JSON.parse(saved) })
    } catch { /* ignore */ }

    if (token) {
      fetch(`${API_BASE}/api/health/info`, { headers: { Authorization: `Bearer ${token}` } })
        .then(res => (res.ok ? res.json() : null))
        .then((data: Info | null) => {
          if (!data) return
          if (data.serverNow) clockOffset.current = new Date(data.serverNow).getTime() - Date.now()
          setInfo({ ...DEFAULT_INFO, ...data })
          try { localStorage.setItem('health_info', JSON.stringify(data)) } catch { /* ignore */ }
        })
        .catch(() => {})
        .finally(() => setInfoLoaded(true))
    } else {
      setInfoLoaded(true)
    }
  }, [])

  const status = openStatus(info, new Date(Date.now() + clockOffset.current))
  const top = () => { if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' }) }

  // ----- Flow -----
  const finish = (t: Tier, f: 'general' | 'pharmacy' = 'general') => {
    setResult(t)
    setFocus(f)
    setStep('result')
    top()
  }

  const start = (t: Topic, raw = '') => {
    setTopic(t)
    const tier = classifyText(raw)
    setTextTier(tier)
    setFlags(RED_FLAGS.map(() => false))

    // Clear danger words skip the questions: help first
    if (tier === 'EMERGENCY') return finish('EMERGENCY')
    if (tier === 'MENTAL_CRISIS') return finish('MENTAL_CRISIS')

    if (t === 'clinic') return finish('ROUTINE')
    setStep(t === 'mental' ? 'mentalcheck' : 'redflags')
    top()
  }

  const afterRedFlags = () => {
    const anyFlag = flags.some(Boolean)
    if (anyFlag) return finish('EMERGENCY')
    if (topic === 'medicine') {
      return finish(decide({ topic, redFlag: false, textTier }), 'pharmacy')
    }
    setStep('severity')
    top()
  }

  const afterSeverity = (severity: Severity) => finish(decide({ topic, redFlag: false, severity, textTier }))

  const afterMental = (answer: 'yes' | 'no' | 'unsure') =>
    finish(decide({ topic: 'mental', redFlag: false, textTier, selfHarm: answer }))

  const reset = () => { setStep('home'); setTyped(''); top() }

  const options: { key: Topic; icon: string; title: string; desc: string }[] = [
    { key: 'unwell', icon: '🤒', title: 'Feeling unwell', desc: 'Fever, headache, stomach, cough' },
    { key: 'injury', icon: '🩹', title: 'Injury', desc: 'Cuts, sprains, falls, accidents' },
    { key: 'medicine', icon: '💊', title: 'Medicine or pharmacy', desc: 'Find a pharmacy or ask about medicine' },
    { key: 'mental', icon: '💬', title: 'Mental wellbeing', desc: 'Stress, worry, low mood, someone to talk to' },
    { key: 'clinic', icon: '🏥', title: 'Visit the medical centre', desc: 'Hours, location and services' },
  ]

  // ----- Pieces -----
  const card: React.CSSProperties = { background: bgCard, border: `1px solid ${border}`, borderRadius: 16, padding: 22, boxShadow: '0 4px 16px rgba(0,0,0,0.06)' }

  const CenterCard = (
    <div style={card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h3 style={{ fontSize: 18, fontWeight: 800, color: text, margin: 0 }}>🏥 {info.centerName}</h3>
          <p style={{ fontSize: 13, color: textSecondary, margin: '4px 0 0' }}>{info.location || 'Location not set yet'}</p>
        </div>
        <span style={{
          borderRadius: 999, padding: '4px 12px', fontSize: 12, fontWeight: 700,
          background: status.open === true ? '#dcfce7' : status.open === false ? '#fee2e2' : bgSecondary,
          color: status.open === true ? '#15803d' : status.open === false ? '#b91c1c' : textSecondary,
        }}>
          {status.text}
        </span>
      </div>
      {info.hours.length > 0 && (
        <div style={{ marginTop: 14, fontSize: 13, color: textSecondary }}>
          {info.hours.map(h => <div key={h.label + h.open}>{h.label}: {h.open} - {h.close}</div>)}
        </div>
      )}
      {info.services.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 14 }}>
          {info.services.map(s => <span key={s} style={{ background: bgSecondary, color: text, borderRadius: 999, padding: '4px 12px', fontSize: 12, fontWeight: 600 }}>{s}</span>)}
        </div>
      )}
      {info.centerPhone ? (
        <a href={`tel:${info.centerPhone.replace(/\s+/g, '')}`} style={{ display: 'inline-block', marginTop: 16, background: '#16a34a', color: '#fff', textDecoration: 'none', borderRadius: 10, padding: '10px 18px', fontWeight: 700, fontSize: 14 }}>
          📞 Call {info.centerPhone}
        </a>
      ) : (
        <p style={{ fontSize: 12, color: textSecondary, margin: '14px 0 0' }}>⚠️ Medical centre phone number not set yet</p>
      )}
    </div>
  )

  const Back = (
    <button onClick={reset} style={{ background: bgCard, border: `1px solid ${border}`, borderRadius: 8, padding: '8px 14px', cursor: 'pointer', fontSize: 13, fontWeight: 600, color: text, marginBottom: 16 }}>
      ← Start again
    </button>
  )

  const Note = (
    <p style={{ fontSize: 12, color: textSecondary, textAlign: 'center', margin: '24px 0 0', lineHeight: 1.6 }}>
      This portal does not give medical advice or diagnose. For anything serious, visit the medical centre.
      What you type here stays on your device and is not saved.
    </p>
  )

  const bigChoice = (label: string, sub: string, onClick: () => void, tone: 'normal' | 'warn' = 'normal') => (
    <button onClick={onClick} style={{
      display: 'block', width: '100%', textAlign: 'left', marginBottom: 10, cursor: 'pointer',
      background: tone === 'warn' ? (isDark ? '#450a0a' : '#fef2f2') : bgSecondary,
      border: `1px solid ${tone === 'warn' ? '#fca5a5' : border}`, borderRadius: 14, padding: '16px 18px', color: text,
    }}>
      <div style={{ fontSize: 15, fontWeight: 700 }}>{label}</div>
      {sub && <div style={{ fontSize: 12, color: textSecondary, marginTop: 2 }}>{sub}</div>}
    </button>
  )

  const showEmergencyBar = !(step === 'result' && result === 'EMERGENCY')

  return (
    <div style={{ background: bg, minHeight: 'calc(100vh - 60px)', paddingBottom: showEmergencyBar ? 84 : 0 }}>

      {/* Hero */}
      <div style={{ background: 'linear-gradient(135deg, #0c4a6e 0%, #075985 50%, #0369a1 100%)', padding: '40px 24px 80px', position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', right: -80, top: -80, width: 320, height: 320, borderRadius: '50%', border: '1px solid rgba(125,211,252,0.15)' }} />
        <div style={{ maxWidth: 960, margin: '0 auto', position: 'relative', zIndex: 1 }}>
          <Link href="/intranet" style={{ color: '#7dd3fc', fontSize: 13, fontWeight: 600, textDecoration: 'none' }}>← Back to Intranet</Link>
          <h1 style={{ color: 'white', fontSize: 28, fontWeight: 800, margin: '12px 0 4px' }}>🏥 Health Services</h1>
          <p style={{ color: 'rgba(255,255,255,0.75)', fontSize: 14, margin: 0 }}>
            {name ? `Hello, ${name}. ` : 'Hello. '}Campus health and wellness, in one place.
          </p>
        </div>
      </div>

      <div style={{ maxWidth: 960, margin: '-40px auto 0', padding: '0 24px 48px', position: 'relative', zIndex: 1 }}>

        {/* ===== HOME ===== */}
        {step === 'home' && (
          <>
            <div style={card}>
              <h2 style={{ fontSize: 18, fontWeight: 800, color: text, margin: '0 0 4px' }}>What brought you here today?</h2>
              <p style={{ fontSize: 13, color: textSecondary, margin: '0 0 18px' }}>Pick the closest one, or describe it below.</p>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
                {options.map(o => (
                  <button key={o.key} onClick={() => start(o.key)} style={{ textAlign: 'left', background: bgSecondary, border: `1px solid ${border}`, borderRadius: 14, padding: 16, cursor: 'pointer', color: text }}>
                    <div style={{ fontSize: 28, marginBottom: 8 }}>{o.icon}</div>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>{o.title}</div>
                    <div style={{ fontSize: 12, color: textSecondary, marginTop: 2 }}>{o.desc}</div>
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', gap: 10, marginTop: 20, flexWrap: 'wrap' }}>
                <input
                  value={typed}
                  onChange={e => setTyped(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && typed.trim()) start('text', typed) }}
                  placeholder="Or describe what is happening..."
                  maxLength={300}
                  style={{ flex: 1, minWidth: 220, padding: '12px 14px', borderRadius: 10, border: `1px solid ${border}`, background: bgSecondary, color: text, fontSize: 14, outline: 'none' }}
                />
                <button
                  onClick={() => typed.trim() && start('text', typed)}
                  disabled={!typed.trim()}
                  style={{ background: '#16a34a', color: '#fff', border: 'none', borderRadius: 10, padding: '12px 22px', fontWeight: 700, fontSize: 14, cursor: typed.trim() ? 'pointer' : 'not-allowed', opacity: typed.trim() ? 1 : 0.5 }}
                >
                  Continue
                </button>
              </div>
            </div>
            {Note}
          </>
        )}

        {/* ===== QUESTION 1: red flags ===== */}
        {step === 'redflags' && (
          <>
            {Back}
            <div style={card}>
              <h2 style={{ fontSize: 18, fontWeight: 800, color: text, margin: '0 0 4px' }}>Right now, do you have any of these?</h2>
              <p style={{ fontSize: 13, color: textSecondary, margin: '0 0 16px' }}>Tick any that apply. This takes a few seconds.</p>
              {RED_FLAGS.map((label, i) => (
                <label key={label} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', marginBottom: 8, borderRadius: 12, cursor: 'pointer', border: `1px solid ${flags[i] ? '#dc2626' : border}`, background: flags[i] ? (isDark ? '#450a0a' : '#fef2f2') : bgSecondary, color: text, fontSize: 15 }}>
                  <input type="checkbox" checked={flags[i]} onChange={() => setFlags(f => f.map((v, j) => (j === i ? !v : v)))} style={{ width: 22, height: 22, accentColor: '#dc2626' }} />
                  {label}
                </label>
              ))}
              <button onClick={afterRedFlags} style={{ width: '100%', marginTop: 8, padding: 15, borderRadius: 12, border: 'none', cursor: 'pointer', fontWeight: 800, fontSize: 15, color: '#fff', background: flags.some(Boolean) ? '#dc2626' : '#16a34a' }}>
                {flags.some(Boolean) ? 'Get help now' : 'None of these'}
              </button>
            </div>
          </>
        )}

        {/* ===== QUESTION 2: how bad ===== */}
        {step === 'severity' && (
          <>
            {Back}
            <div style={card}>
              <h2 style={{ fontSize: 18, fontWeight: 800, color: text, margin: '0 0 16px' }}>How bad is it?</h2>
              {bigChoice('Mild', 'I can do my normal things', () => afterSeverity('mild'))}
              {bigChoice('Moderate', 'It is bothering me a lot', () => afterSeverity('moderate'))}
              {bigChoice('Severe, or getting worse', 'It is very painful or getting worse quickly', () => afterSeverity('severe'), 'warn')}
            </div>
          </>
        )}

        {/* ===== Mental wellbeing screening ===== */}
        {step === 'mentalcheck' && (
          <>
            {Back}
            <div style={card}>
              <h2 style={{ fontSize: 18, fontWeight: 800, color: text, margin: '0 0 6px' }}>One gentle question</h2>
              <p style={{ fontSize: 14, color: textSecondary, margin: '0 0 16px', lineHeight: 1.6 }}>
                Are you having thoughts of harming yourself or ending your life?
              </p>
              {bigChoice('No', 'I would like someone to talk to', () => afterMental('no'))}
              {bigChoice('Yes', '', () => afterMental('yes'), 'warn')}
              {bigChoice('I am not sure', '', () => afterMental('unsure'), 'warn')}
            </div>
          </>
        )}

        {/* ===== RESULT: EMERGENCY ===== */}
        {step === 'result' && result === 'EMERGENCY' && (
          <>
            {Back}
            <div style={{ background: 'linear-gradient(135deg, #7f1d1d, #b91c1c)', color: '#fff', borderRadius: 20, padding: 28, boxShadow: '0 12px 32px rgba(127,29,29,0.4)' }}>
              <h2 style={{ fontSize: 26, fontWeight: 800, margin: '0 0 6px' }}>🚨 Get help now</h2>
              <p style={{ fontSize: 15, margin: '0 0 20px', opacity: 0.95, lineHeight: 1.6 }}>
                Call now. If someone is with you, ask them to call while you stay with the person who needs help. Do not wait.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <CallRow label="Medical centre emergency line" number={info.emergencyPhone || info.centerPhone} />
                <CallRow label="Campus security" number={info.securityPhone} />
                <CallRow label="National emergency number" number={info.nationalEmergency} />
              </div>
              <LocationHelp />
            </div>
            <button onClick={reset} style={{ marginTop: 16, background: 'transparent', border: 'none', color: textSecondary, cursor: 'pointer', fontSize: 13, textDecoration: 'underline' }}>
              This is not an emergency - go back
            </button>
          </>
        )}

        {/* ===== RESULT: MENTAL CRISIS ===== */}
        {step === 'result' && result === 'MENTAL_CRISIS' && (
          <>
            {Back}
            <div style={{ background: 'linear-gradient(135deg, #1e3a8a, #3730a3)', color: '#fff', borderRadius: 20, padding: 28 }}>
              <h2 style={{ fontSize: 24, fontWeight: 800, margin: '0 0 8px' }}>💙 You are not alone</h2>
              <p style={{ fontSize: 15, margin: '0 0 20px', lineHeight: 1.7, opacity: 0.95 }}>
                Thank you for reaching out. What you are feeling matters, and there are people who want to help right now.
                Please talk to someone today. If you can, stay with a person you trust.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <CallRow label="Campus counselling" number={info.counsellingPhone} />
                <CallRow label="Medical centre" number={info.emergencyPhone || info.centerPhone} />
                <CallRow label="If you are in immediate danger: emergency number" number={info.nationalEmergency} />
              </div>
            </div>
            <div style={{ marginTop: 16 }}>{CenterCard}</div>
          </>
        )}

        {/* ===== RESULT: URGENT ===== */}
        {step === 'result' && result === 'URGENT' && (
          <>
            {Back}
            <div style={{ background: isDark ? '#451a03' : '#fffbeb', border: `1px solid ${isDark ? '#78350f' : '#fde68a'}`, borderRadius: 16, padding: '18px 22px', marginBottom: 16 }}>
              <h2 style={{ fontSize: 18, fontWeight: 800, color: isDark ? '#fde68a' : '#78350f', margin: '0 0 4px' }}>This should be seen today</h2>
              <p style={{ fontSize: 14, color: isDark ? '#fde68a' : '#78350f', margin: 0, lineHeight: 1.6 }}>
                Please go to the medical centre as soon as you can. If it gets worse, use the Emergency button.
              </p>
            </div>
            {CenterCard}
            {status.open !== true && (
              <div style={{ background: 'linear-gradient(135deg, #7f1d1d, #b91c1c)', borderRadius: 16, padding: 22, marginTop: 16, color: '#fff' }}>
                <p style={{ margin: '0 0 12px', fontWeight: 700 }}>
                  {status.open === false ? 'The medical centre is closed right now.' : 'We could not confirm that the medical centre is open.'} Find the nearest open hospital:
                </p>
                <CallRow label="National emergency number" number={info.nationalEmergency} />
                <LocationHelp />
              </div>
            )}
            {Note}
          </>
        )}

        {/* ===== RESULT: MENTAL WELLBEING ===== */}
        {step === 'result' && result === 'MENTAL' && (
          <>
            {Back}
            <div style={{ ...card, marginBottom: 16 }}>
              <h2 style={{ fontSize: 18, fontWeight: 800, color: text, margin: '0 0 6px' }}>💬 Someone to talk to</h2>
              <p style={{ fontSize: 14, color: textSecondary, margin: '0 0 14px', lineHeight: 1.6 }}>
                Feeling stressed, worried or low is common, and talking to someone helps. The campus counselling service and the medical centre are there for you.
              </p>
              {info.counsellingPhone ? (
                <a href={`tel:${info.counsellingPhone.replace(/\s+/g, '')}`} style={{ display: 'inline-block', background: '#7c3aed', color: '#fff', textDecoration: 'none', borderRadius: 10, padding: '10px 18px', fontWeight: 700, fontSize: 14 }}>
                  📞 Call campus counselling {info.counsellingPhone}
                </a>
              ) : (
                <p style={{ fontSize: 12, color: textSecondary, margin: 0 }}>⚠️ Campus counselling number not set yet</p>
              )}
            </div>
            {CenterCard}
            {Note}
          </>
        )}

        {/* ===== RESULT: ROUTINE ===== */}
        {step === 'result' && result === 'ROUTINE' && (
          <>
            {Back}
            {CenterCard}
            <Directory focus={focus} c={{ card, text, textSecondary, bgSecondary, border }} />
            {!infoLoaded && <p style={{ fontSize: 12, color: textSecondary, textAlign: 'center', marginTop: 12 }}>Updating details…</p>}
            {Note}
          </>
        )}
      </div>

      {/* The Emergency button is on every screen except the emergency screen itself */}
      {showEmergencyBar && (
        <div style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 50, padding: '10px 16px calc(10px + env(safe-area-inset-bottom, 0px))', background: isDark ? 'rgba(2,6,23,0.92)' : 'rgba(255,255,255,0.94)', backdropFilter: 'blur(8px)', borderTop: `1px solid ${border}` }}>
          <button
            onClick={() => finish('EMERGENCY')}
            aria-label="Emergency. Get help now"
            style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', maxWidth: 560, margin: '0 auto', background: 'linear-gradient(135deg, #b91c1c, #dc2626)', color: '#fff', border: 'none', borderRadius: 14, padding: '14px 18px', cursor: 'pointer', boxShadow: '0 6px 18px rgba(220,38,38,0.4)' }}
          >
            <span style={{ fontSize: 26 }}>🚨</span>
            <span style={{ flex: 1, textAlign: 'left' }}>
              <span style={{ display: 'block', fontSize: 16, fontWeight: 800 }}>Emergency</span>
              <span style={{ display: 'block', fontSize: 12, opacity: 0.9 }}>Tap for immediate help</span>
            </span>
            <span style={{ fontSize: 22 }}>›</span>
          </button>
        </div>
      )}
    </div>
  )
}