'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { DRIVER_CSS } from '../driver/driverStyles' // shared dark mobile-first styles

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5001'

function normalizePhone(p: string) {
  let s = p.replace(/[\s\-()]/g, '')
  if (s.startsWith('+234')) s = '0' + s.slice(4)
  else if (s.startsWith('234') && s.length === 13) s = '0' + s.slice(3)
  return s
}

export default function ProviderLogin() {
  const router = useRouter()
  const [mode, setMode] = useState<'signin' | 'register'>('signin')
  const [ownerName, setOwnerName] = useState('')
  const [businessName, setBusinessName] = useState('')
  const [type, setType] = useState<'pharmacy' | 'clinic' | 'shop'>('pharmacy')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [address, setAddress] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Already signed in? Go straight on. (The portal clears an expired token, so this cannot loop.)
  useEffect(() => {
    if (localStorage.getItem('provider_token')) router.replace('/provider')
  }, [router])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    const cleanPhone = normalizePhone(phone)
    if (!/^0\d{10}$/.test(cleanPhone)) return setError('Enter your 11-digit phone number, for example 08012345678')
    if (mode === 'register') {
      if (ownerName.trim().length < 2) return setError('Enter the owner’s full name')
      if (businessName.trim().length < 2) return setError('Enter the business name')
      if (address.trim().length < 3) return setError('Enter the business address')
      if (password.length < 6) return setError('Your password must be at least 6 characters')
      if (password !== confirm) return setError('The two passwords do not match')
    }

    setLoading(true)
    try {
      const res = await fetch(`${API_BASE}/api/providers/${mode === 'register' ? 'register' : 'login'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          mode === 'register'
            ? { ownerName: ownerName.trim(), businessName: businessName.trim(), type, phone: cleanPhone, email: email.trim(), address: address.trim(), password }
            : { phone: cleanPhone, password }
        ),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) return setError(data.message || 'Something went wrong. Please try again.')
      localStorage.setItem('provider_token', data.token)
      router.push('/provider')
    } catch {
      setError('No connection. Check your network and try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="dv">
      <style>{DRIVER_CSS}</style>
      <div className="dv-center">
        <div style={{ width: '100%', maxWidth: 440 }}>
          <div className="dv-logo">
            <i>🏪</i>
            <h1>Campus Providers</h1>
            <p>Pharmacies, clinics and shops · Hosted by UniWeb</p>
          </div>

          <div className="dv-card">
            <div className="dv-tabs" role="tablist">
              <button type="button" className={mode === 'signin' ? 'on' : ''} onClick={() => { setMode('signin'); setError('') }}>Sign in</button>
              <button type="button" className={mode === 'register' ? 'on' : ''} onClick={() => { setMode('register'); setError('') }}>Register</button>
            </div>

            <form onSubmit={submit} noValidate>
              {mode === 'register' && (
                <>
                  <label className="dv-label" htmlFor="owner" style={{ marginTop: 0 }}>Owner’s full name</label>
                  <input id="owner" className="dv-input" autoComplete="name" value={ownerName} onChange={e => setOwnerName(e.target.value)} />

                  <label className="dv-label" htmlFor="biz">Business name</label>
                  <input id="biz" className="dv-input" placeholder="e.g. Grace Pharmacy" value={businessName} onChange={e => setBusinessName(e.target.value)} />

                  <label className="dv-label" htmlFor="type">What kind of business?</label>
                  <select id="type" className="dv-input" value={type} onChange={e => setType(e.target.value as any)}>
                    <option value="pharmacy">Pharmacy</option>
                    <option value="clinic">Clinic or hospital</option>
                    <option value="shop">Shop</option>
                  </select>
                </>
              )}

              <label className="dv-label" htmlFor="phone" style={mode === 'signin' ? { marginTop: 0 } : undefined}>Phone number</label>
              <input id="phone" className="dv-input" type="tel" inputMode="tel" autoComplete="tel" placeholder="08012345678" value={phone} onChange={e => setPhone(e.target.value)} />

              {mode === 'register' && (
                <>
                  <label className="dv-label" htmlFor="email">Email (optional)</label>
                  <input id="email" className="dv-input" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} />

                  <label className="dv-label" htmlFor="addr">Business address</label>
                  <input id="addr" className="dv-input" autoComplete="street-address" placeholder="Where students can find you" value={address} onChange={e => setAddress(e.target.value)} />
                </>
              )}

              <label className="dv-label" htmlFor="pw">Password</label>
              <input id="pw" className="dv-input" type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} />

              {mode === 'register' && (
                <>
                  <label className="dv-label" htmlFor="pw2">Confirm password</label>
                  <input id="pw2" className="dv-input" type="password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} />
                  <p className="dv-hint" style={{ marginTop: 14 }}>
                    The school’s health team will check your details, and may visit your business, before students can see your listing.
                  </p>
                </>
              )}

              {error && <div className="dv-alert bad" role="alert">{error}</div>}

              <button type="submit" className="dv-btn p" disabled={loading} style={{ marginTop: 20 }}>
                {loading ? 'Please wait…' : mode === 'register' ? 'Create my account' : 'Sign in'}
              </button>
            </form>
          </div>
          <div style={{ textAlign: 'center' }}>
            <a href="/" className="dv-link">← Back to UniWeb</a>
            <br />
            <a href="/driver-login" className="dv-link" style={{ marginTop: 6 }}>Tricycle driver? Sign in here</a>
          </div>
        </div>
      </div>
    </div>
  )
}