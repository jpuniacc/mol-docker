import type { LineaParaDocumentoDescuento } from '@/utils/documentosDescuentoContrato'

/**
 * Beneficios que se grabarán en la cuenta, sin folio. El correlativo se asigna después
 * con asignarDocumentosDescuento. El CAE solo entra con monto mayor que cero.
 */
export function lineasBeneficioGrabar(input: {
  lineasArancel: LineaParaDocumentoDescuento[]
  descuentoMatricula: LineaParaDocumentoDescuento | null
  cae: LineaParaDocumentoDescuento | null
}): LineaParaDocumentoDescuento[] {
  const lineas = input.lineasArancel.filter((linea) => linea.flujo !== 'CAE' && linea.monto > 0)
  if (input.cae && input.cae.monto > 0) lineas.push(input.cae)
  if (input.descuentoMatricula && input.descuentoMatricula.monto > 0) {
    lineas.push(input.descuentoMatricula)
  }
  return lineas
}

/**
 * Líneas del plan de pagaré. Igual que el grabado Webpay: el CAE lleva CODBEN 4 para que
 * beneficiosDelPlan lo mande al SP (POSBEN estado 4 + documento FPAGOGENERADA 21).
 * El CAE en cero se conserva en el plan de pagaré, antes del descuento de matrícula.
 *
 * 20261210 JPS flujo pagaré: ya no se saca el CODBEN del CAE (antes iba null y el SP
 * no insertaba POSBEN/CTAPAG 21); commit 12c6246.
 */
export function lineasBeneficioPagare(input: {
  lineasArancel: LineaParaDocumentoDescuento[]
  descuentoMatricula: LineaParaDocumentoDescuento | null
  cae: LineaParaDocumentoDescuento | null
}): LineaParaDocumentoDescuento[] {
  const lineas = lineasBeneficioGrabar(input)
  if (input.cae && input.cae.monto <= 0) {
    const indice = lineas.findIndex((linea) => linea.concepto === 'matricula')
    lineas.splice(indice === -1 ? lineas.length : indice, 0, input.cae)
  }
  return lineas
}
