/**
 * Prelación arancel: arancel − beca(s) interna(s) = saldo − CAE (forma de pago).
 * Si CAE aprobado ≥ saldo, el arancel por pagar queda en 0.
 */
export type PrelacionArancelCae = {
  saldoTrasBeca: number
  /** CAE aplicado al saldo (no supera el saldo; mínimo 0). */
  caeAplicado: number
  arancelPorPagar: number
}

function enteroNoNegativo(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.round(n)
}

export function prelacionArancelCae(input: {
  arancelBruto: number
  montoBecasInternas: number
  montoCaeAprobado: number
  /** Si viene, se usa como techo de CAE (ya validado en UI ≤ asignado). */
  montoCaeSeleccionado?: number | null
}): PrelacionArancelCae {
  const bruto = enteroNoNegativo(input.arancelBruto)
  const becas = Math.min(enteroNoNegativo(input.montoBecasInternas), bruto)
  const saldoTrasBeca = Math.max(0, bruto - becas)
  const caeAprobado = enteroNoNegativo(input.montoCaeAprobado)
  const seleccionadoRaw = input.montoCaeSeleccionado
  const seleccionado =
    seleccionadoRaw == null || !Number.isFinite(seleccionadoRaw)
      ? caeAprobado
      : Math.min(enteroNoNegativo(seleccionadoRaw), caeAprobado)
  const caeAplicado = Math.min(seleccionado, saldoTrasBeca)
  return {
    saldoTrasBeca,
    caeAplicado,
    arancelPorPagar: Math.max(0, saldoTrasBeca - caeAplicado),
  }
}
