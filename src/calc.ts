import { MEASURES, type Measure } from './measures'

export interface Assessment {
  id: string
  /** Fecha de la evaluación, AAAA-MM-DD. */
  date: string
  createdAt: string
  /** Id de la evaluación que esta corrige. La original se conserva. */
  replaces?: string
  /** Tomas originales por medida: 2, o 3 si las dos primeras difieren demasiado. */
  takes: Record<string, number[]>
}

export type Values = Record<string, number>

/** Media de 2 tomas o mediana de 3. */
export function resolve(takes: number[]): number {
  if (takes.length === 2) return (takes[0]! + takes[1]!) / 2
  if (takes.length === 3) return [...takes].sort((a, b) => a - b)[1]!
  throw new Error('Se esperaban 2 o 3 tomas')
}

export function needsThird(m: Measure, a: number, b: number): boolean {
  // El épsilon evita que el redondeo binario dispare el límite exacto.
  return (Math.abs(a - b) / ((a + b) / 2)) * 100 > m.tolerancePct + 1e-9
}

export function valuesOf(a: Assessment): Values {
  return Object.fromEntries(Object.entries(a.takes).map(([id, t]) => [id, resolve(t)]))
}

/** Evaluaciones vigentes (sin las corregidas), de la más antigua a la más reciente. */
export function current(all: Assessment[]): Assessment[] {
  const replaced = new Set(all.map((a) => a.replaces))
  return all
    .filter((a) => !replaced.has(a.id))
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
}

export interface Indicator {
  id: string
  name: string
  unit: string
  digits: number
  formula: string
  source: string
  inputs: string[]
  compute: (v: Values) => number
}

export const INDICATORS: Indicator[] = [
  {
    id: 'bmi@1', name: 'IMC', unit: 'kg/m²', digits: 1,
    formula: 'peso (kg) / talla (m)²', source: 'Índice de Quetelet',
    inputs: ['weight', 'height'], compute: (v) => v.weight! / (v.height! / 100) ** 2,
  },
  {
    id: 'whtr@1', name: 'Cintura/talla', unit: '', digits: 3,
    formula: 'cintura (cm) / talla (cm)', source: 'Índice cintura-talla (WHtR)',
    inputs: ['waist', 'height'], compute: (v) => v.waist! / v.height!,
  },
]

export const canCompute = (i: Indicator, v: Values) => i.inputs.every((id) => v[id] !== undefined)

/** Peso del error de referencia, expresado como número equivalente de pares de tomas. */
const PRIOR_PAIRS = 10

export interface Margin { margin: number; ownPairs: number }

/**
 * Cambio mínimo detectable al 95 % entre dos evaluaciones.
 *
 * Error técnico: TEM² = Σd² / 2n, con d = toma 1 - toma 2, combinado con el
 * de referencia para que unas pocas tomas idénticas no den un margen de cero.
 * Cada resultado promedia 2 tomas, así que la varianza de su diferencia es
 * TEM²; a eso se suma la variación diaria de ambas fechas.
 * Con 3 tomas (mediana) se usa el mismo valor como aproximación.
 */
export function marginFor(m: Measure, level: number, history: Assessment[]): Margin {
  const pairs = history.flatMap((a) => (a.takes[m.id] ? [a.takes[m.id]!] : []))
  const ownSum = pairs.reduce((s, t) => s + (t[0]! - t[1]!) ** 2 / 2, 0)
  const ref = (level * m.refErrorPct) / 100
  const tem2 = (PRIOR_PAIRS * ref ** 2 + ownSum) / (PRIOR_PAIRS + pairs.length)
  return { margin: 1.96 * Math.sqrt(tem2 + 2 * m.dailySd ** 2), ownPairs: pairs.length }
}

export interface Change {
  id: string
  name: string
  unit: string
  digits: number
  before: number
  after: number
  delta: number
  margin: number
  /** Pares de tomas propias usados; undefined en indicadores derivados. */
  ownPairs?: number
  real: boolean
}

export function compare(a: Assessment, b: Assessment, history: Assessment[]): Change[] {
  const va = valuesOf(a)
  const vb = valuesOf(b)
  const margins: Values = {}
  const out: Change[] = []

  for (const m of MEASURES) {
    const before = va[m.id]
    const after = vb[m.id]
    if (before === undefined || after === undefined) continue
    const { margin, ownPairs } = marginFor(m, (before + after) / 2, history)
    margins[m.id] = margin
    const delta = after - before
    out.push({ id: m.id, name: m.name, unit: m.unit, digits: 1, before, after, delta, margin, ownPairs, real: Math.abs(delta) > margin })
  }

  for (const i of INDICATORS) {
    if (!canCompute(i, va) || !canCompute(i, vb)) continue
    const before = i.compute(va)
    const after = i.compute(vb)
    // Propagación de primer orden: efecto de mover cada entrada su propio margen.
    const margin = Math.hypot(...i.inputs.map((id) => i.compute({ ...vb, [id]: vb[id]! + margins[id]! }) - after))
    const delta = after - before
    out.push({ id: i.id, name: i.name, unit: i.unit, digits: i.digits, before, after, delta, margin, real: Math.abs(delta) > margin })
  }
  return out
}

export interface TrendPoint { date: string; value: number; delta: number; margin: number; real: boolean }

/** Evolución de una medida o indicador respecto a la primera evaluación que lo incluye. */
export function trend(id: string, list: Assessment[]): TrendPoint[] {
  const base = list.find((a) => compare(a, a, list).some((c) => c.id === id))
  if (!base) return []
  return list.flatMap((a) => {
    const c = compare(base, a, list).find((x) => x.id === id)
    return c ? [{ date: a.date, value: c.after, delta: c.delta, margin: c.margin, real: c.real }] : []
  })
}
