import type { ContratoDescuentoLinea } from '@/types/contratoMatricula'
import { TIPO_DOC_CAE } from '@/utils/documentosDescuentoContrato'

export type LineaArancelContratoWebpay = {
  descripcion: string
  monto: number
  flujo: string | null
}

export type DescuentoMatriculaContratoWebpay = {
  nombre: string
  monto: number
}

/**
 * Descuentos del contrato cuando hay Webpay.
 * El CAE se lista aparte (como en pagaré: tipo PAGARÉ CAE), no se omite.
 */
export function lineasBeneficioContratoWebpay(input: {
  descuentoMatricula: DescuentoMatriculaContratoWebpay | null
  lineasArancel: LineaArancelContratoWebpay[]
  montoCae: number
}): ContratoDescuentoLinea[] {
  const base = (
    concepto: 'matricula' | 'arancel',
    descripcion: string,
    monto: number,
    tipoDocumento?: string,
  ): ContratoDescuentoLinea => ({
    concepto,
    documento: '—',
    tipoDocumento: tipoDocumento ?? descripcion,
    descripcion,
    detalle: tipoDocumento ?? descripcion,
    monto,
    vencimiento: '—',
  })

  const lineas: ContratoDescuentoLinea[] = []
  if (input.descuentoMatricula && input.descuentoMatricula.monto > 0) {
    lineas.push(
      base('matricula', input.descuentoMatricula.nombre, input.descuentoMatricula.monto),
    )
  }
  for (const fila of input.lineasArancel) {
    if (fila.flujo === 'CAE') continue
    if (fila.monto <= 0) continue
    lineas.push(base('arancel', fila.descripcion, fila.monto))
  }
  if (input.montoCae > 0) {
    lineas.push(base('arancel', 'Crédito CAE', input.montoCae, TIPO_DOC_CAE))
  }
  return lineas
}
