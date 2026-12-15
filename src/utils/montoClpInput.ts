/** Parsea texto CLP con puntos de miles (y opcionalmente comas) a entero. */
export function parseMontoClpInput(raw: string): number | null {
  const digits = raw.replace(/[^\d]/g, '')
  if (!digits) return null
  const n = Number(digits)
  if (!Number.isFinite(n) || !Number.isInteger(n)) return null
  return n
}

/** Formatea entero con puntos de miles (sin símbolo $). */
export function formatMontoClpInput(n: number): string {
  if (!Number.isFinite(n) || n < 0) return ''
  const entero = Math.round(n)
  return entero.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}
