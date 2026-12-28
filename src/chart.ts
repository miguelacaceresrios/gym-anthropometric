import type { TrendPoint } from './calc'

const NS = 'http://www.w3.org/2000/svg'
function s(tag: string, attrs: Record<string, string | number>, text = ''): SVGElement {
  const el = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v))
  el.textContent = text
  return el
}

/** Marcas redondas (1, 2 o 5 × 10ⁿ) dentro del rango. */
export function ticks(min: number, max: number): number[] {
  const raw = (max - min) / 4
  const pow = 10 ** Math.floor(Math.log10(raw))
  const step = ([5, 2].find((k) => k * pow <= raw) ?? 1) * pow
  const out: number[] = []
  for (let k = Math.ceil(min / step); k * step <= max; k++) out.push(k * step)
  return out
}

interface Options {
  label: string
  width: number
  value: (n: number) => string
  tick: (n: number) => string
  /** Líneas del detalle de un punto; la primera se destaca. */
  detail: (p: TrendPoint, i: number) => string[]
}

/** Línea de evolución con la banda de error alrededor del primer valor. Requiere al menos 2 puntos. */
export function drawChart(points: TrendPoint[], o: Options): HTMLElement {
  const height = 280
  const pad = { top: 20, right: 64, bottom: 30, left: 52 }
  const base = points[0]!.value
  const lows = points.map((p) => Math.min(p.value, base - p.margin))
  const highs = points.map((p) => Math.max(p.value, base + p.margin))
  const min = Math.min(...lows)
  const max = Math.max(...highs)
  const room = (max - min) * 0.08
  const times = points.map((p) => Date.parse(p.date))
  const t0 = times[0]!
  const span = times.at(-1)! - t0
  const right = o.width - pad.right
  const bottom = height - pad.bottom
  // Sin rango de fechas (todo el mismo día) se reparte por orden.
  const xs = times.map((t, i) => pad.left + (right - pad.left) * (span ? (t - t0) / span : i / (points.length - 1)))
  const y = (v: number) => bottom - ((v - min + room) / (max - min + 2 * room)) * (bottom - pad.top)
  const path = (vals: number[], order = xs) => vals.map((v, i) => `${order[i]},${y(v)}`).join(' ')

  const svg = s('svg', { width: o.width, height, role: 'group', tabindex: 0, 'aria-label': `${o.label}. Usa las flechas izquierda y derecha para recorrer las evaluaciones.` })
  for (const t of ticks(min - room, max + room)) {
    svg.append(s('line', { class: 'grid', x1: pad.left, x2: right, y1: y(t), y2: y(t) }),
      s('text', { x: pad.left - 8, y: y(t) + 4, 'text-anchor': 'end' }, o.tick(t)))
  }
  svg.append(
    s('polygon', { class: 'band', points: `${path(points.map((p) => base + p.margin))} ${path(points.map((p) => base - p.margin).reverse(), [...xs].reverse())}` }),
    s('line', { class: 'base', x1: pad.left, x2: right, y1: y(base), y2: y(base) }))

  // Fechas: primera y última siempre; las intermedias solo si caben.
  const last = points.length - 1
  let prev = -Infinity
  xs.forEach((x, i) => {
    if (i !== last && (x - prev < 95 || xs[last]! - x < 95) && i !== 0) return
    if (i === last && x - xs[0]! < 80) return
    svg.append(s('text', { x, y: height - 8, 'text-anchor': i === 0 ? 'start' : i === last ? 'end' : 'middle' }, points[i]!.date))
    prev = x
  })

  const cross = s('line', { class: 'cross', y1: pad.top, y2: bottom, visibility: 'hidden' })
  svg.append(cross, s('polyline', { class: 'line', points: path(points.map((p) => p.value)) }))
  const dots = points.map((p, i) => s('circle', { class: p.real ? 'dot out' : 'dot', cx: xs[i]!, cy: y(p.value), r: 5 }))
  svg.append(...dots, s('text', { class: 'last', x: xs[last]! + 12, y: y(points[last]!.value) + 4 }, o.value(points[last]!.value)))

  const tip = document.createElement('div')
  tip.className = 'tip'
  tip.setAttribute('role', 'status')
  tip.hidden = true
  const box = document.createElement('div')
  box.className = 'chart'
  box.append(svg, tip)

  let active = -1
  const show = (i: number) => {
    active = i
    dots.forEach((d, k) => d.setAttribute('r', k === i ? '7' : '5'))
    cross.setAttribute('x1', String(xs[i]))
    cross.setAttribute('x2', String(xs[i]))
    cross.setAttribute('visibility', 'visible')
    tip.replaceChildren(...o.detail(points[i]!, i).map((text, k) => {
      const el = document.createElement(k ? 'div' : 'strong')
      el.textContent = text
      return el
    }))
    tip.hidden = false
    // Al lado contrario del punto, para no taparlo.
    const onRight = xs[i]! < o.width / 2
    tip.style.left = onRight ? `${xs[i]! + 14}px` : ''
    tip.style.right = onRight ? '' : `${o.width - xs[i]! + 14}px`
  }
  const hide = () => {
    active = -1
    tip.hidden = true
    cross.setAttribute('visibility', 'hidden')
    dots.forEach((d) => d.setAttribute('r', '5'))
  }
  const near = (e: PointerEvent) => {
    const r = svg.getBoundingClientRect()
    const dist = xs.map((x, i) => Math.hypot(x - (e.clientX - r.left), (y(points[i]!.value) - (e.clientY - r.top)) / 100))
    show(dist.indexOf(Math.min(...dist)))
  }
  svg.addEventListener('pointermove', near as EventListener)
  svg.addEventListener('pointerdown', near as EventListener)
  svg.addEventListener('pointerleave', hide)
  svg.addEventListener('focus', () => { if (active < 0) show(last) })
  svg.addEventListener('blur', hide)
  svg.addEventListener('keydown', ((e: KeyboardEvent) => {
    const next = { ArrowLeft: active - 1, ArrowRight: active + 1, Home: 0, End: last }[e.key]
    if (e.key === 'Escape') return hide()
    if (next === undefined) return
    e.preventDefault()
    show(Math.max(0, Math.min(last, next)))
  }) as EventListener)
  return box
}
