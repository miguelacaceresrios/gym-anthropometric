import { needsThird, type Assessment } from './calc'
import { MEASURES } from './measures'

const KEY = 'gym-anthropometric'

export function validDate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

/** Valida un respaldo completo; lanza un error si algo no encaja. */
export function parseBackup(text: string): Assessment[] {
  const data = JSON.parse(text)
  if (data?.version !== 1 || !Array.isArray(data.assessments)) throw new Error('Formato de respaldo no reconocido')
  const ids = new Set<string>()
  return data.assessments.map((a: any): Assessment => {
    if (typeof a?.id !== 'string' || ids.has(a.id) || !validDate(a.date) || typeof a.createdAt !== 'string'
      || (a.replaces !== undefined && typeof a.replaces !== 'string') || !a.takes || typeof a.takes !== 'object') {
      throw new Error('El respaldo contiene una evaluación no válida')
    }
    ids.add(a.id)
    const takes: Record<string, number[]> = {}
    for (const [id, t] of Object.entries(a.takes)) {
      const m = MEASURES.find((x) => x.id === id)
      const ok = m && Array.isArray(t) && (t.length === 2 || t.length === 3)
        && t.every((n) => typeof n === 'number' && n >= m.min && n <= m.max)
        && (t.length === 3 || !needsThird(m, t[0], t[1]))
      if (!ok) throw new Error(`El respaldo contiene una medida no válida: ${id}`)
      takes[id] = t as number[]
    }
    if (!Object.keys(takes).length) throw new Error('El respaldo contiene una evaluación vacía')
    return { id: a.id, date: a.date, createdAt: a.createdAt, takes, ...(a.replaces ? { replaces: a.replaces } : {}) }
  })
}

export const serialize = (assessments: Assessment[]) => JSON.stringify({ version: 1, assessments }, null, 2)

export function load(): Assessment[] {
  const raw = localStorage.getItem(KEY)
  return raw ? parseBackup(raw) : []
}

export const save = (all: Assessment[]) => localStorage.setItem(KEY, serialize(all))
