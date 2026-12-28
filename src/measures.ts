/** Catálogo de medidas. Los errores de referencia son supuestos del proyecto, no valores normativos. */
export interface Measure {
  id: string
  name: string
  unit: 'kg' | 'cm' | 'mm'
  group: 'Básicas' | 'Perímetros' | 'Pliegues'
  min: number
  max: number
  /** Error técnico inicial, en % del valor, mientras hay pocas tomas propias. */
  refErrorPct: number
  /** Diferencia entre tomas (%) a partir de la cual se pide una tercera. */
  tolerancePct: number
  /** Variación normal de un día a otro (desviación estándar, en la unidad de la medida). */
  dailySd: number
}

const girth = (id: string, name: string, min: number, max: number, dailySd = 0): Measure => ({
  id, name, min, max, dailySd, unit: 'cm', group: 'Perímetros', refErrorPct: 1.5, tolerancePct: 1,
})
const skinfold = (id: string, name: string): Measure => ({
  id, name, min: 2, max: 80, dailySd: 0, unit: 'mm', group: 'Pliegues', refErrorPct: 7.5, tolerancePct: 5,
})

export const MEASURES: Measure[] = [
  { id: 'weight', name: 'Peso', unit: 'kg', group: 'Básicas', min: 25, max: 350, refErrorPct: 0.2, tolerancePct: 1, dailySd: 0.5 },
  { id: 'height', name: 'Talla', unit: 'cm', group: 'Básicas', min: 100, max: 250, refErrorPct: 0.3, tolerancePct: 1, dailySd: 0 },
  girth('armRelaxed', 'Brazo relajado', 10, 80),
  girth('armFlexed', 'Brazo flexionado y contraído', 10, 80),
  girth('waist', 'Cintura', 40, 220, 0.5),
  girth('hip', 'Cadera', 50, 220),
  girth('thigh', 'Muslo medio', 25, 120),
  girth('calf', 'Pantorrilla', 15, 80),
  skinfold('triceps', 'Tríceps'),
  skinfold('subscapular', 'Subescapular'),
  skinfold('supraspinale', 'Supraespinal'),
  skinfold('calfSkinfold', 'Pantorrilla (pliegue)'),
]
