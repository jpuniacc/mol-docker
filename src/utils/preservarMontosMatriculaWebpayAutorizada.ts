import type { ContratoDescuentoLinea } from '@/types/contratoMatricula'
import type { LineaParaDocumentoDescuento } from '@/utils/documentosDescuentoContrato'

export type PreservarMontosMatriculaWebpayInput = {
  matriculaAutorizada: boolean
  webpayMontoMatriculaPersistido: number | null
  descuentosContratoPersistidos: ContratoDescuentoLinea[]
  lineasBeneficioGrabarPersistidas: LineaParaDocumentoDescuento[]
  webpayMontoMatriculaPropuesto: number
  descuentosContratoPropuestos: ContratoDescuentoLinea[]
  lineasBeneficioGrabarPropuestas: LineaParaDocumentoDescuento[]
  webpayMontoArancelPropuesto: number
  valorMatriculaBrutoPropuesto: number
  valorArancelBrutoPropuesto: number
}

export type PreservarMontosMatriculaWebpayResult = {
  webpayMontoMatricula: number
  webpayMontoArancel: number
  descuentosContrato: ContratoDescuentoLinea[]
  lineasBeneficioGrabar: LineaParaDocumentoDescuento[]
  valorMatriculaBruto: number
  valorArancelBruto: number
}

function lineaMatriculaContrato(
  lineas: ContratoDescuentoLinea[],
): ContratoDescuentoLinea | undefined {
  return lineas.find((l) => l.concepto === 'matricula')
}

function lineaMatriculaGrabar(
  lineas: LineaParaDocumentoDescuento[],
): LineaParaDocumentoDescuento | undefined {
  return lineas.find((l) => l.concepto === 'matricula')
}

/**
 * Si la matrícula Webpay ya está autorizada, conserva monto y dto de matrícula
 * persistidos; el arancel (y brutos) sí pueden actualizarse con lo propuesto del día.
 */
export function preservarMontosMatriculaWebpayAutorizada(
  input: PreservarMontosMatriculaWebpayInput,
): PreservarMontosMatriculaWebpayResult {
  if (!input.matriculaAutorizada) {
    return {
      webpayMontoMatricula: input.webpayMontoMatriculaPropuesto,
      webpayMontoArancel: input.webpayMontoArancelPropuesto,
      descuentosContrato: input.descuentosContratoPropuestos,
      lineasBeneficioGrabar: input.lineasBeneficioGrabarPropuestas,
      valorMatriculaBruto: input.valorMatriculaBrutoPropuesto,
      valorArancelBruto: input.valorArancelBrutoPropuesto,
    }
  }

  const montoPersistido = input.webpayMontoMatriculaPersistido
  const webpayMontoMatricula =
    typeof montoPersistido === 'number' && Number.isFinite(montoPersistido) && montoPersistido > 0
      ? montoPersistido
      : input.webpayMontoMatriculaPropuesto

  const dtoContratoPersistido = lineaMatriculaContrato(input.descuentosContratoPersistidos)
  const descuentosContrato = [
    ...(dtoContratoPersistido ? [dtoContratoPersistido] : []),
    ...input.descuentosContratoPropuestos.filter((l) => l.concepto !== 'matricula'),
  ]

  const dtoGrabarPersistido = lineaMatriculaGrabar(input.lineasBeneficioGrabarPersistidas)
  const lineasBeneficioGrabar = [
    ...input.lineasBeneficioGrabarPropuestas.filter((l) => l.concepto !== 'matricula'),
    ...(dtoGrabarPersistido ? [dtoGrabarPersistido] : []),
  ]

  return {
    webpayMontoMatricula,
    webpayMontoArancel: input.webpayMontoArancelPropuesto,
    descuentosContrato,
    lineasBeneficioGrabar,
    valorMatriculaBruto: input.valorMatriculaBrutoPropuesto,
    valorArancelBruto: input.valorArancelBrutoPropuesto,
  }
}
