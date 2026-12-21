/** Elige las filas MNP cuyo `codcli` tiene plan de rematrícula (consolidado). */
export function preferirFilasConPlanRematricula<T extends { codcli?: string | null }>(
  filas: T[],
  codclisConPlan: Iterable<string>,
): T[] {
  if (filas.length <= 1) return filas
  const conPlan = new Set(
    [...codclisConPlan].map((c) => c.trim()).filter((c) => c.length > 0),
  )
  if (conPlan.size === 0) return filas
  const preferidas = filas.filter((f) => {
    const c = (f.codcli ?? '').trim()
    return c.length > 0 && conPlan.has(c)
  })
  return preferidas.length > 0 ? preferidas : filas
}
