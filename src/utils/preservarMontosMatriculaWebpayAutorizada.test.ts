import { describe, expect, it } from 'vitest'
import { preservarMontosMatriculaWebpayAutorizada } from '@/utils/preservarMontosMatriculaWebpayAutorizada'
import type { ContratoDescuentoLinea } from '@/types/contratoMatricula'
import type { LineaParaDocumentoDescuento } from '@/utils/documentosDescuentoContrato'

const dtoNovContrato: ContratoDescuentoLinea = {
  concepto: 'matricula',
  documento: '—',
  tipoDocumento: 'Matricula Anticipada Noviembre',
  descripcion: 'Matricula Anticipada Noviembre',
  detalle: 'Matricula Anticipada Noviembre',
  monto: 50000,
  vencimiento: '—',
}

const dtoDicContrato: ContratoDescuentoLinea = {
  ...dtoNovContrato,
  tipoDocumento: 'Matricula Anticipada Diciembre',
  descripcion: 'Matricula Anticipada Diciembre',
  detalle: 'Matricula Anticipada Diciembre',
  monto: 25000,
}

const becaContrato: ContratoDescuentoLinea = {
  concepto: 'arancel',
  documento: '—',
  tipoDocumento: 'Beca',
  descripcion: 'Beca Talento',
  detalle: 'Beca Talento',
  monto: 1000000,
  vencimiento: '—',
}

const dtoNovGrabar: LineaParaDocumentoDescuento = {
  concepto: 'matricula',
  flujo: 'DESCUENTO_MATRICULA',
  codben: '2025',
  descripcion: 'Matricula Anticipada Noviembre',
  monto: 50000,
}

const dtoDicGrabar: LineaParaDocumentoDescuento = {
  concepto: 'matricula',
  flujo: 'DESCUENTO_MATRICULA',
  codben: '2028',
  descripcion: 'Matricula Anticipada Diciembre',
  monto: 25000,
}

const becaGrabar: LineaParaDocumentoDescuento = {
  concepto: 'arancel',
  flujo: 'INTERNO',
  codben: '1744',
  descripcion: 'Beca Talento',
  monto: 1000000,
}

describe('preservarMontosMatriculaWebpayAutorizada', () => {
  it('si matrícula autorizada, conserva monto y dto matrícula aunque el catálogo del día cambie', () => {
    const out = preservarMontosMatriculaWebpayAutorizada({
      matriculaAutorizada: true,
      webpayMontoMatriculaPersistido: 200000,
      descuentosContratoPersistidos: [dtoNovContrato, becaContrato],
      lineasBeneficioGrabarPersistidas: [dtoNovGrabar, becaGrabar],
      webpayMontoMatriculaPropuesto: 225000,
      descuentosContratoPropuestos: [dtoDicContrato, { ...becaContrato, monto: 1100000 }],
      lineasBeneficioGrabarPropuestas: [dtoDicGrabar, { ...becaGrabar, monto: 1100000 }],
      webpayMontoArancelPropuesto: 2634000,
      valorMatriculaBrutoPropuesto: 250000,
      valorArancelBrutoPropuesto: 4390000,
    })

    expect(out.webpayMontoMatricula).toBe(200000)
    expect(out.webpayMontoArancel).toBe(2634000)
    expect(out.valorMatriculaBruto).toBe(250000)
    expect(out.valorArancelBruto).toBe(4390000)
    expect(out.descuentosContrato.find((l) => l.concepto === 'matricula')).toEqual(dtoNovContrato)
    expect(out.descuentosContrato.find((l) => l.concepto === 'arancel')?.monto).toBe(1100000)
    expect(out.lineasBeneficioGrabar.find((l) => l.concepto === 'matricula')).toEqual(dtoNovGrabar)
    expect(out.lineasBeneficioGrabar.find((l) => l.concepto === 'arancel')?.monto).toBe(1100000)
  })

  it('si matrícula no autorizada, usa todos los valores propuestos del día', () => {
    const out = preservarMontosMatriculaWebpayAutorizada({
      matriculaAutorizada: false,
      webpayMontoMatriculaPersistido: null,
      descuentosContratoPersistidos: [],
      lineasBeneficioGrabarPersistidas: [],
      webpayMontoMatriculaPropuesto: 225000,
      descuentosContratoPropuestos: [dtoDicContrato, becaContrato],
      lineasBeneficioGrabarPropuestas: [dtoDicGrabar, becaGrabar],
      webpayMontoArancelPropuesto: 2634000,
      valorMatriculaBrutoPropuesto: 250000,
      valorArancelBrutoPropuesto: 4390000,
    })

    expect(out.webpayMontoMatricula).toBe(225000)
    expect(out.descuentosContrato).toEqual([dtoDicContrato, becaContrato])
    expect(out.lineasBeneficioGrabar).toEqual([dtoDicGrabar, becaGrabar])
  })
})
