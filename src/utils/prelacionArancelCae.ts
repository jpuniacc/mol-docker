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
}): PrelacionArancelCae {
  const bruto = enteroNoNegativo(input.arancelBruto)
  const becas = Math.min(enteroNoNegativo(input.montoBecasInternas), bruto)
  const saldoTrasBeca = Math.max(0, bruto - becas)
  const caeAprobado = enteroNoNegativo(input.montoCaeAprobado)
  const caeAplicado = Math.min(caeAprobado, saldoTrasBeca)
  return {
    saldoTrasBeca,
    caeAplicado,
    arancelPorPagar: Math.max(0, saldoTrasBeca - caeAplicado),
  }
}
