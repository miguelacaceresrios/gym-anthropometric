// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest'

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!
const type = (id: string, v: string) => { const i = $<HTMLInputElement>(`#${id}`); i.value = v; i.dispatchEvent(new Event('input')) }
const submit = () => $('form').dispatchEvent(new Event('submit', { cancelable: true }))
const stored = () => JSON.parse(localStorage.getItem('gym-anthropometric')!).assessments

beforeEach(async () => {
  localStorage.clear()
  document.body.innerHTML = '<main id="app"></main>'
  Element.prototype.scrollIntoView = () => {}
  vi.resetModules()
  await import('../src/main')
})

function record(date: string, arm: string) {
  type('date', date); type('armRelaxed-1', arm); type('armRelaxed-2', arm); submit()
}

it('registra, compara y corrige sin perder la original', () => {
  record('2026-01-01', '35,0')
  record('2026-02-01', '38,0')
  expect(document.body.textContent).toContain('Cambio real')
  ;[...document.querySelectorAll('button')].find((b) => b.textContent === 'Corregir')!.click()
  type('armRelaxed-1', '35,4'); type('armRelaxed-2', '35,4'); submit()
  expect($('tbody').textContent).toContain('Dentro del margen')
  expect(stored()).toHaveLength(3)
})

it('exige la tercera toma cuando las dos primeras difieren', () => {
  type('waist-1', '80'); type('waist-2', '84')
  expect($('#waist-3').hidden).toBe(false)
  submit()
  expect($('[role=alert]').textContent).toContain('falta una toma')
  expect(localStorage.length).toBe(0)
  type('waist-3', '81'); submit()
  expect(stored()[0].takes.waist).toEqual([80, 84, 81])
})

it('imprime la hoja con las tomas originales y la comparación elegida', () => {
  window.print = vi.fn()
  const click = (t: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === t)!.click()
  record('2026-01-01', '35,0')
  record('2026-02-01', '38,0')
  click('Imprimir comparación')
  expect(window.print).toHaveBeenCalledOnce()
  expect($('#sheet').textContent).toContain('38 · 38')
  expect($('#sheet').textContent).toContain('Cambios del 2026-01-01 al 2026-02-01')
  window.dispatchEvent(new Event('afterprint'))
  expect($('#sheet')).toBeNull()
  click('Imprimir')
  expect($('#sheet').textContent).toContain('Fecha: 2026-02-01')
  expect($('#sheet').textContent).not.toContain('Cambios del')
})

it('dibuja la evolución y permite recorrerla con el teclado', () => {
  record('2026-01-01', '35,0')
  expect(document.querySelector('.chart')).toBeNull()
  record('2026-02-01', '38,0')
  expect(document.querySelectorAll('.dot')).toHaveLength(2)
  expect(document.querySelectorAll('.dot.out')).toHaveLength(1)
  const svg = document.querySelector('.chart svg')!
  svg.dispatchEvent(new Event('focus'))
  expect($('.tip').textContent).toContain('Cambio real')
  svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
  expect($('.tip').textContent).toContain('Punto de partida')
})

it('no sobrescribe datos ilegibles', async () => {
  localStorage.setItem('gym-anthropometric', '{roto')
  vi.resetModules()
  await import('../src/main')
  expect(document.querySelector('form')).toBeNull()
  expect(localStorage.getItem('gym-anthropometric')).toBe('{roto')
})
