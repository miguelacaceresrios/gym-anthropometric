import { describe, expect, it } from 'vitest'
import { compare, current, INDICATORS, marginFor, needsThird, resolve, trend, type Assessment } from '../src/calc'
import { ticks } from '../src/chart'
import { MEASURES } from '../src/measures'
import { parseBackup, serialize } from '../src/storage'

const m = (id: string) => MEASURES.find((x) => x.id === id)!
const make = (id: string, date: string, takes: Record<string, number[]>, replaces?: string): Assessment =>
  ({ id, date, createdAt: `${date}T10:00:00Z`, takes, ...(replaces ? { replaces } : {}) })

describe('tomas', () => {
  it('usa media de 2 y mediana de 3', () => {
    expect(resolve([35, 36])).toBe(35.5)
    expect(resolve([35, 39, 36])).toBe(36)
  })
  it('pide tercera toma según la tolerancia', () => {
    expect(needsThird(m('waist'), 80, 80.5)).toBe(false)
    expect(needsThird(m('waist'), 80, 82)).toBe(true)
    expect(needsThird(m('triceps'), 10, 10.4)).toBe(false)
  })
})

it('calcula los indicadores', () => {
  const v = { weight: 80, height: 200, waist: 90 }
  expect(INDICATORS.map((i) => i.compute(v))).toEqual([20, 0.45])
})

describe('margen', () => {
  it('sin tomas propias usa la referencia', () => {
    expect(marginFor(m('armRelaxed'), 40, []).margin).toBeCloseTo(1.96 * 0.6)
  })
  it('combina referencia y tomas propias', () => {
    const h = Array.from({ length: 10 }, (_, i) => make(String(i), '2026-01-01', { armRelaxed: [40, 40] }))
    expect(marginFor(m('armRelaxed'), 40, h)).toEqual({ margin: expect.closeTo(1.96 * 0.6 * Math.SQRT1_2), ownPairs: 10 })
  })
  it('incluye la variación diaria del peso', () => {
    expect(marginFor(m('weight'), 80, []).margin).toBeCloseTo(1.96 * Math.sqrt(0.16 ** 2 + 0.5))
  })
})

it('distingue un cambio de 0,4 cm de uno de 3 cm', () => {
  const a = make('a', '2026-01-01', { armRelaxed: [35, 35] })
  const b = make('b', '2026-02-01', { armRelaxed: [35.4, 35.4] })
  const c = make('c', '2026-03-01', { armRelaxed: [38, 38] })
  expect(compare(a, b, [a, b, c])[0]!.real).toBe(false)
  expect(compare(a, c, [a, b, c])[0]!.real).toBe(true)
})

it('la evolución coincide con comparar y omite evaluaciones sin la medida', () => {
  const list = [
    make('z', '2025-12-01', { weight: [80, 80] }),
    make('a', '2026-01-01', { armRelaxed: [35, 35] }),
    make('b', '2026-02-01', { armRelaxed: [35.4, 35.4] }),
    make('c', '2026-03-01', { armRelaxed: [38, 38] }),
  ]
  const t = trend('armRelaxed', list)
  expect(t.map((p) => [p.date, p.real])).toEqual([['2026-01-01', false], ['2026-02-01', false], ['2026-03-01', true]])
  expect(t[2]!.margin).toBe(compare(list[1]!, list[3]!, list)[0]!.margin)
  expect(trend('waist', list)).toEqual([])
})

it('el eje tiene marcas redondas y suficientes', () => {
  expect(ticks(33.2, 38.4)).toEqual([34, 35, 36, 37, 38])
  expect(ticks(80, 89.9)).toEqual([80, 82, 84, 86, 88])
})

it('una corrección sustituye a la original en la lista vigente', () => {
  const a = make('a', '2026-01-01', { weight: [80, 80] })
  const b = make('b', '2026-01-01', { weight: [81, 81] }, 'a')
  expect(current([a, b])).toEqual([b])
})

describe('respaldo', () => {
  const a = make('a', '2026-01-01', { weight: [80, 80.1] })
  it('conserva los datos al exportar e importar', () => expect(parseBackup(serialize([a]))).toEqual([a]))
  it.each([
    ['fecha', { ...a, date: '2026-02-31' }],
    ['rango', { ...a, takes: { weight: [8, 8] } }],
    ['medida', { ...a, takes: { otra: [80, 80] } }],
  ])('rechaza %s no válida', (_, bad) => expect(() => parseBackup(serialize([bad as Assessment]))).toThrow())
})
