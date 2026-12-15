export const CAE_MONTO_MINIMO = 200_000

const CHIPS_FIJOS = [200_000, 1_000_000, 1_500_000] as const

export type ChipMontoCae =
  | { tipo: 'fijo'; monto: number; label: string }
  | { tipo: 'saldo'; monto: number; label: string }

/** Máximo CAE que puede bajar el arancel: min(asignado, saldo tras becas).
 * 20261215 JPS flujo copago CAE real al “usar todo”, porque el modal hardcodeaba $0 si asignado < saldo; commit 155e753
 */
export function montoCaeMaximoAplicar(asignado: number, saldoTrasBeca: number): number {
  const max = Math.max(0, Math.round(asignado))
  const saldo = Math.max(0, Math.round(saldoTrasBeca))
  return Math.min(max, saldo)
}

/** Copago del arancel UNIACC tras aplicar ese tope de CAE. */
export function copagoTrasCaeMaximo(asignado: number, saldoTrasBeca: number): number {
  const saldo = Math.max(0, Math.round(saldoTrasBeca))
  return Math.max(0, saldo - montoCaeMaximoAplicar(asignado, saldoTrasBeca))
}

export function chipsMontoCae(input: {
  asignado: number
  saldoAplicable: number
}): ChipMontoCae[] {
  const max = Math.max(0, Math.round(input.asignado))
  const saldo = Math.max(0, Math.round(input.saldoAplicable))
  const out: ChipMontoCae[] = []
  for (const monto of CHIPS_FIJOS) {
    if (monto >= CAE_MONTO_MINIMO && monto <= max) {
      out.push({
        tipo: 'fijo',
        monto,
        label: `$${monto.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`,
      })
    }
  }
  if (saldo >= CAE_MONTO_MINIMO && saldo <= max) {
    out.push({
      tipo: 'saldo',
      monto: saldo,
      label: `Saldo $${saldo.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`,
    })
  }
  return out
}

export function montoCaeInputValido(monto: number, asignado: number): boolean {
  if (!Number.isFinite(monto) || !Number.isInteger(monto)) return false
  if (monto < CAE_MONTO_MINIMO) return false
  if (monto > Math.round(asignado)) return false
  return true
}

export function clampMontoCaeSeleccionado(
  seleccionado: number | null | undefined,
  asignado: number,
): number | null {
  if (seleccionado == null || !Number.isFinite(seleccionado)) return null
  const n = Math.round(seleccionado)
  const max = Math.round(asignado)
  if (n < CAE_MONTO_MINIMO || n > max) return null
  return n
}
