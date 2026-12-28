import { canCompute, compare, current, INDICATORS, needsThird, trend, valuesOf, type Assessment } from './calc'
import { drawChart } from './chart'
import { MEASURES } from './measures'
import { load, parseBackup, save, serialize, validDate } from './storage'

const app = document.querySelector<HTMLElement>('#app')!
let all: Assessment[] = []
let editing: Assessment | undefined
let from = ''
let to = ''
let tracked = ''
/** Redibuja la gráfica al ancho disponible. */
let redraw = () => {}

type Child = Node | string
function h(tag: string, attrs: Record<string, string> = {}, ...children: Child[]): HTMLElement {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  el.append(...children)
  return el
}
function button(text: string, onClick: () => void, cls = ''): HTMLElement {
  const b = h('button', { type: 'button', class: cls }, text)
  b.addEventListener('click', onClick)
  return b
}
const fmt = (n: number, digits: number) => n.toLocaleString('es', { minimumFractionDigits: digits, maximumFractionDigits: digits })
const signed = (n: number, digits: number) => (n > 0 ? '+' : '') + fmt(n, digits)
const parse = (s: string) => (/^\d+([.,]\d+)?$/.test(s.trim()) ? Number(s.trim().replace(',', '.')) : NaN)
function today(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Guarda primero; el estado solo cambia si el navegador aceptó los datos. */
function commit(next: Assessment[]): boolean {
  try {
    save(next)
  } catch {
    alert('No se pudo guardar en este navegador. No se ha cambiado nada.')
    return false
  }
  all = next
  return true
}

function formView(): HTMLElement {
  const date = h('input', { type: 'date', id: 'date', max: today() }) as HTMLInputElement
  date.value = editing?.date ?? today()
  const error = h('p', { class: 'error', role: 'alert' })
  const form = h('form', { novalidate: '' }, h('label', { for: 'date' }, 'Fecha '), date)
  const fields = new Map<string, HTMLInputElement[]>()

  for (const group of ['Básicas', 'Perímetros', 'Pliegues'] as const) {
    const set = h('fieldset', {}, h('legend', {}, group === 'Pliegues' ? 'Pliegues (opcional, con plicómetro)' : group))
    for (const m of MEASURES.filter((x) => x.group === group)) {
      const inputs = [1, 2, 3].map((n) => {
        const i = h('input', { id: `${m.id}-${n}`, inputmode: 'decimal', autocomplete: 'off', placeholder: `Toma ${n}`, 'aria-label': `${m.name}, toma ${n}` }) as HTMLInputElement
        i.value = editing?.takes[m.id]?.[n - 1]?.toString().replace('.', ',') ?? ''
        return i
      })
      const [a, b, c] = inputs as [HTMLInputElement, HTMLInputElement, HTMLInputElement]
      const update = () => {
        const x = parse(a.value)
        const y = parse(b.value)
        c.hidden = !(x > 0 && y > 0 && needsThird(m, x, y))
      }
      a.addEventListener('input', update)
      b.addEventListener('input', update)
      update()
      fields.set(m.id, inputs)
      set.append(h('div', { class: 'row' }, h('label', { for: `${m.id}-1` }, `${m.name} (${m.unit})`), ...inputs))
    }
    form.append(set)
  }

  const actions = h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'primary' }, editing ? 'Guardar corrección' : 'Guardar evaluación'))
  if (editing) actions.append(button('Cancelar', () => { editing = undefined; render() }))
  form.append(error, actions)

  form.addEventListener('submit', (e) => {
    e.preventDefault()
    const fail = (msg: string, el: HTMLElement) => { error.textContent = msg; el.focus() }
    if (!validDate(date.value) || date.value > today()) return fail('Elige una fecha válida que no sea futura.', date)
    const takes: Record<string, number[]> = {}
    for (const m of MEASURES) {
      const inputs = fields.get(m.id)!.filter((i) => !i.hidden)
      if (inputs.every((i) => !i.value.trim())) continue
      for (const i of inputs) {
        const n = parse(i.value)
        if (!i.value.trim()) return fail(`${m.name}: falta una toma.`, i)
        if (!(n >= m.min && n <= m.max)) return fail(`${m.name}: escribe un número entre ${m.min} y ${m.max} ${m.unit}.`, i)
      }
      takes[m.id] = inputs.map((i) => parse(i.value))
    }
    if (!Object.keys(takes).length) return fail('Registra al menos una medida.', fields.get('weight')![0]!)
    const item: Assessment = { id: crypto.randomUUID(), date: date.value, createdAt: new Date().toISOString(), takes, ...(editing ? { replaces: editing.id } : {}) }
    if (!commit([...all, item])) return
    editing = undefined
    from = to = ''
    render()
  })

  return h('section', {}, h('h2', {}, editing ? `Corregir evaluación del ${editing.date}` : 'Nueva evaluación'),
    h('p', { class: 'muted' }, 'Haz una ronda completa y luego repite. Si dos tomas difieren demasiado, aparecerá una tercera. Deja en blanco lo que no midas.'), form)
}

function table(head: string[], rows: Child[][]): HTMLElement {
  return h('div', { class: 'scroll' }, h('table', {},
    h('thead', {}, h('tr', {}, ...head.map((t) => h('th', { scope: 'col' }, t)))),
    h('tbody', {}, ...rows.map((r) => h('tr', {}, ...r.map((c) => h('td', {}, c)))))))
}

function compareView(list: Assessment[]): HTMLElement {
  const section = h('section', {}, h('h2', {}, 'Comparar'))
  if (list.length < 2) {
    section.append(h('p', { class: 'muted' }, 'Necesitas dos evaluaciones para comparar.'))
    return section
  }
  if (!list.some((a) => a.id === from)) from = list.at(-2)!.id
  if (!list.some((a) => a.id === to)) to = list.at(-1)!.id
  const picker = (label: string, value: string, set: (v: string) => void) => {
    const s = h('select', {}, ...list.map((a, i) => h('option', { value: a.id }, `${a.date} (n.º ${i + 1})`))) as HTMLSelectElement
    s.value = value
    s.addEventListener('change', () => { set(s.value); section.replaceWith(compareView(list)) })
    return h('label', {}, `${label} `, s)
  }
  section.append(h('div', { class: 'actions' }, picker('Desde', from, (v) => (from = v)), picker('Hasta', to, (v) => (to = v))))

  if (from === to) {
    section.append(h('p', { class: 'muted' }, 'Elige dos evaluaciones distintas.'))
    return section
  }
  const changes = compare(list.find((a) => a.id === from)!, list.find((a) => a.id === to)!, list)
  if (!changes.length) {
    section.append(h('p', { class: 'muted' }, 'Estas evaluaciones no tienen medidas en común.'))
    return section
  }
  section.append(
    table(['Medida', 'Antes', 'Después', 'Cambio', 'Margen', 'Resultado', 'Base del margen'], changes.map((c) => [
      c.unit ? `${c.name} (${c.unit})` : c.name, fmt(c.before, c.digits), fmt(c.after, c.digits), signed(c.delta, c.digits + 1), `±${fmt(c.margin, c.digits + 1)}`,
      h('span', { class: c.real ? 'real' : 'muted' }, c.real ? 'Cambio real' : 'Dentro del margen'),
      c.ownPairs === undefined ? 'Derivado' : `Referencia + ${c.ownPairs} ${c.ownPairs === 1 ? 'par propio' : 'pares propios'}`,
    ])),
    h('p', { class: 'muted' }, '«Cambio real» significa que supera el margen estimado al 95 %, no que sea músculo o grasa. El margen parte de valores de referencia supuestos y se ajusta con tus tomas. Mide siempre a la misma hora y en las mismas condiciones.'),
    h('div', { class: 'actions' }, button('Imprimir comparación', () => printSheet(list.find((a) => a.id === to)!, list.find((a) => a.id === from)!))))
  return section
}

function trendView(list: Assessment[]): HTMLElement {
  const section = h('section', {}, h('h2', {}, 'Evolución'))
  const series = [...MEASURES.map((m) => ({ id: m.id, name: m.name, unit: m.unit as string, digits: 1 })), ...INDICATORS]
    .map((x) => ({ ...x, points: trend(x.id, list) }))
    .filter((x) => x.points.length > 1)
  redraw = () => {}
  if (!series.length) {
    section.append(h('p', { class: 'muted' }, 'Necesitas la misma medida en dos evaluaciones para ver su evolución.'))
    return section
  }
  if (!series.some((x) => x.id === tracked)) tracked = series[0]!.id
  const select = h('select', { id: 'tracked' }, ...series.map((x) => h('option', { value: x.id }, x.unit ? `${x.name} (${x.unit})` : x.name))) as HTMLSelectElement
  select.value = tracked
  const holder = h('div')
  const details = h('details')
  const result = (real: boolean, i: number) => (i === 0 ? 'Punto de partida' : real ? 'Cambio real' : 'Dentro del margen')

  redraw = () => {
    const { name, unit, digits, points } = series.find((x) => x.id === tracked)!
    holder.replaceChildren(drawChart(points, {
      label: `Evolución de ${name}`,
      width: Math.max(280, holder.clientWidth || 760),
      value: (n) => fmt(n, digits),
      tick: (n) => n.toLocaleString('es', { maximumFractionDigits: digits + 1 }),
      detail: (p, i) => [
        `${fmt(p.value, digits)} ${unit}`.trim(), p.date,
        ...(i ? [`${signed(p.delta, digits + 1)} (margen ±${fmt(p.margin, digits + 1)})`] : []), result(p.real, i),
      ],
    }))
    details.replaceChildren(h('summary', {}, 'Ver como tabla'), table(['Fecha', 'Valor', 'Cambio', 'Margen', 'Resultado'], points.map((p, i) => [
      p.date, fmt(p.value, digits), i ? signed(p.delta, digits + 1) : '—', i ? `±${fmt(p.margin, digits + 1)}` : '—', result(p.real, i),
    ])))
  }
  select.addEventListener('change', () => { tracked = select.value; redraw() })
  redraw()
  section.append(h('div', { class: 'actions' }, h('label', { for: 'tracked' }, 'Medida '), select), holder,
    h('p', { class: 'muted' }, 'Banda: margen de error alrededor de la primera evaluación. Punto relleno: cambio real respecto a ella. Punto hueco: dentro del margen. El eje vertical no empieza en cero.'), details)
  return section
}

/** Hoja de papel: resultados con sus tomas originales y, si hay base, la comparación. */
function sheetView(a: Assessment, base?: Assessment): HTMLElement {
  const v = valuesOf(a)
  const sheet = h('article', { id: 'sheet' },
    h('h1', {}, 'Evaluación antropométrica'),
    h('p', {}, `Fecha: ${a.date}${a.replaces ? ' (corregida)' : ''}`),
    h('p', {}, 'Nombre: ______________________________'),
    h('h2', {}, 'Medidas'),
    table(['Medida', 'Tomas', 'Resultado'], MEASURES.filter((m) => a.takes[m.id]).map((m) => [
      `${m.name} (${m.unit})`, a.takes[m.id]!.map((t) => t.toLocaleString('es')).join(' · '), fmt(v[m.id]!, 1),
    ])),
    h('p', { class: 'muted' }, 'Resultado: media de 2 tomas o mediana de 3.'))

  const indicators = INDICATORS.filter((i) => canCompute(i, v))
  if (indicators.length) {
    sheet.append(h('h2', {}, 'Indicadores'), table(['Indicador', 'Valor', 'Fórmula', 'Fuente'], indicators.map((i) => [
      i.name, `${fmt(i.compute(v), i.digits)} ${i.unit}`.trim(), `${i.formula} [${i.id}]`, i.source,
    ])))
  }

  const changes = base ? compare(base, a, current(all)) : []
  if (base && changes.length) {
    sheet.append(h('h2', {}, `Cambios del ${base.date} al ${a.date}`),
      table(['Medida', 'Antes', 'Después', 'Cambio', 'Margen', 'Resultado'], changes.map((c) => [
        c.unit ? `${c.name} (${c.unit})` : c.name, fmt(c.before, c.digits), fmt(c.after, c.digits), signed(c.delta, c.digits + 1), `±${fmt(c.margin, c.digits + 1)}`,
        c.real ? h('strong', {}, 'Cambio real') : 'Dentro del margen',
      ])),
      h('p', { class: 'muted' }, '«Cambio real» significa que supera el margen estimado al 95 %, no que sea músculo o grasa. El margen parte de valores de referencia supuestos y se ajusta con las tomas propias.'))
  }
  sheet.append(h('p', { class: 'muted' }, 'No sustituye una valoración profesional.'))
  return sheet
}

function printSheet(a: Assessment, base?: Assessment) {
  document.querySelector('#sheet')?.remove()
  const sheet = sheetView(a, base)
  document.body.append(sheet)
  window.addEventListener('afterprint', () => sheet.remove(), { once: true })
  window.print()
}

function historyView(list: Assessment[]): HTMLElement {
  const section = h('section', {}, h('h2', {}, 'Historial'))
  if (!list.length) section.append(h('p', { class: 'muted' }, 'Todavía no hay evaluaciones.'))
  else {
    section.append(table(['Fecha', 'Medidas', ...INDICATORS.map((i) => i.name), ''], [...list].reverse().map((a) => {
      const v = valuesOf(a)
      return [
        a.replaces ? `${a.date} (corregida)` : a.date, String(Object.keys(v).length),
        ...INDICATORS.map((i) => (canCompute(i, v) ? `${fmt(i.compute(v), i.digits)} ${i.unit}`.trim() : '—')),
        h('div', { class: 'buttons' }, button('Corregir', () => { editing = a; render(); app.scrollIntoView() }), button('Imprimir', () => printSheet(a))),
      ]
    })), ...INDICATORS.map((i) => h('p', { class: 'muted' }, `${i.name}: ${i.formula}. ${i.source}, fórmula ${i.id}.`)))
  }

  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: '' }) as HTMLInputElement
  file.addEventListener('change', async () => {
    try {
      const next = parseBackup(await file.files![0]!.text())
      if (all.length && !confirm(`El respaldo tiene ${next.length} registros y sustituirá los ${all.length} actuales. ¿Continuar?`)) return
      if (!commit(next)) return
      editing = undefined
      render()
    } catch (e) {
      alert(`No se importó nada. ${e instanceof SyntaxError ? 'El archivo no es JSON válido.' : (e as Error).message}`)
    } finally {
      file.value = ''
    }
  })
  section.append(h('div', { class: 'actions' }, button('Exportar respaldo', () => {
    const url = URL.createObjectURL(new Blob([serialize(all)], { type: 'application/json' }))
    h('a', { href: url, download: `gym-anthropometric-${today()}.json` }).click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }), button('Importar respaldo', () => file.click()), file))
  return section
}

function render() {
  const list = current(all)
  app.replaceChildren(formView(), compareView(list), trendView(list), historyView(list))
  redraw() // ya en la página, con su ancho real
}

// En móvil, ocultar la barra del navegador también lanza resize: solo importa el ancho.
let lastWidth = window.innerWidth
window.addEventListener('resize', () => {
  if (window.innerWidth === lastWidth) return
  lastWidth = window.innerWidth
  redraw()
})

try {
  all = load()
  render()
} catch (e) {
  // No se pinta el formulario: guardar encima destruiría los datos que no se pudieron leer.
  app.replaceChildren(h('section', {}, h('h2', {}, 'No se pudieron leer los datos guardados'), h('p', { class: 'error' }, `${(e as Error).message}. No se ha modificado nada.`)))
}
