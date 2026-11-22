// app/intranet/health-services/triage.ts
//
// The rules behind the Health page. Fixed rules only: no AI, no internet, and
// nothing typed here is ever sent anywhere or saved.
//
// Principle: when unsure, round UP. A wrong "go to the clinic" costs a walk; a
// wrong "this is routine" can cost a life.

export type Tier = 'EMERGENCY' | 'MENTAL_CRISIS' | 'URGENT' | 'MENTAL' | 'ROUTINE'
export type Topic = 'unwell' | 'injury' | 'medicine' | 'mental' | 'clinic' | 'text'
export type Severity = 'mild' | 'moderate' | 'severe'

// Plain English and everyday Nigerian Pidgin. Phrases are matched as whole words.
const EMERGENCY_PHRASES = [
  'cant breathe', 'cant breath', 'cannot breathe', 'cannot breath', 'hard to breathe',
  'difficulty breathing', 'trouble breathing', 'not breathing', 'cant catch my breath',
  'no fit breathe', 'i no fit breathe', 'no fit breath', 'i no fit breath', 'dey find breath',
  'chest pain', 'chest tight', 'chest dey pain', 'chest dey pain me', 'my chest dey pain',
  'heart attack', 'stroke', 'unconscious', 'collapsed', 'fainted', 'passed out', 'wont wake up',
  'not responding', 'seizure', 'convulsion', 'convulsing', 'choking', 'drowning',
  'heavy bleeding', 'bleeding a lot', 'wont stop bleeding', 'blood dey commot plenty',
  'poison', 'poisoned', 'overdose', 'snake bite', 'snakebite', 'allergic reaction',
  'swollen throat', 'throat swelling', 'face swelling', 'stabbed', 'gunshot',
  'road accident', 'accident victim', 'severe burn', 'burnt badly', 'electric shock', 'electrocuted',
]

const SELF_HARM_PHRASES = [
  'kill myself', 'suicide', 'suicidal', 'end my life', 'want to die', 'wan die', 'i wan die',
  'i want die', 'hurt myself', 'harm myself', 'self harm', 'cut myself', 'dont want to live',
  'no reason to live', 'better off dead', 'i go kill myself', 'take my own life', 'end it all',
]

const URGENT_PHRASES = [
  'high fever', 'very high temperature', 'fracture', 'broken bone', 'broke my arm', 'broke my leg',
  'deep cut', 'cant walk', 'cannot walk', 'asthma attack', 'sickle cell crisis', 'sickle crisis',
  'severe pain', 'vomiting blood', 'blood in stool', 'blood in urine', 'coughing blood',
  'severe headache', 'cant stop vomiting', 'dog bite', 'bitten by dog', 'head injury', 'hit my head',
]

// Lower case, apostrophes dropped, punctuation turned into spaces
export const normalise = (s: string) =>
  s.toLowerCase().replace(/['\u2019`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

// Whole-word phrase match: "broken" does not match "my phone is broken" for the
// phrase "broken bone", and "fit" inside another word never matches.
export const hasPhrase = (text: string, phrases: string[]) => {
  const padded = ` ${normalise(text)} `
  return phrases.some(p => padded.includes(` ${p} `))
}

// What the typed words alone suggest (null = nothing recognised)
export function classifyText(raw: string): Tier | null {
  if (!raw.trim()) return null
  if (hasPhrase(raw, EMERGENCY_PHRASES)) return 'EMERGENCY'
  if (hasPhrase(raw, SELF_HARM_PHRASES)) return 'MENTAL_CRISIS'
  if (hasPhrase(raw, URGENT_PHRASES)) return 'URGENT'
  return null
}

// The final decision once the questions are answered. The highest level wins.
export function decide(o: {
  topic: Topic
  redFlag: boolean
  severity?: Severity
  textTier: Tier | null
  selfHarm?: 'yes' | 'no' | 'unsure'
}): Tier {
  if (o.redFlag || o.textTier === 'EMERGENCY') return 'EMERGENCY'
  if (o.textTier === 'MENTAL_CRISIS') return 'MENTAL_CRISIS'

  if (o.topic === 'mental') {
    // "Not sure" is treated as yes: we would rather over-help
    return o.selfHarm === 'no' ? 'MENTAL' : 'MENTAL_CRISIS'
  }

  if (o.textTier === 'URGENT') return 'URGENT'
  if (o.severity === 'severe') return 'URGENT'
  if (o.severity === 'moderate' && o.topic === 'injury') return 'URGENT'
  return 'ROUTINE'
}

// ----- Opening hours, always in Nigerian time -----
export type Hours = { label: string; days: number[]; open: string; close: string }

const WEEKDAY = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 } as const

export function lagosNow(date: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Lagos', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(date)
  const get = (t: string) => parts.find(p => p.type === t)?.value || ''
  const day = WEEKDAY[get('weekday') as keyof typeof WEEKDAY] ?? 0
  const mins = (parseInt(get('hour'), 10) % 24) * 60 + parseInt(get('minute'), 10)
  return { day, mins }
}

export function openStatus(
  s: { open24h: boolean; hours: Hours[] },
  now: Date
): { open: boolean | null; text: string } {
  if (s.open24h) return { open: true, text: 'Open 24 hours' }
  if (!s.hours || s.hours.length === 0) return { open: null, text: 'Opening hours not set yet' }
  const { day, mins } = lagosNow(now)
  const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
  const slot = s.hours.find(h => h.days.includes(day) && mins >= toMin(h.open) && mins < toMin(h.close))
  if (slot) return { open: true, text: `Open now · closes at ${slot.close}` }
  return { open: false, text: 'Closed right now' }
}