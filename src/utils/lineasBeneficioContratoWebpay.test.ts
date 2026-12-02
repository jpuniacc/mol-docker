import { describe, expect, it } from 'vitest'

import { TIPO_DOC_CAE } from '@/utils/documentosDescuentoContrato'
import { lineasBeneficioContratoWebpay } from '@/utils/lineasBeneficioContratoWebpay'

describe('lineasBeneficioContratoWebpay', () => {
  it('incluye CAE con tipo PAGARÉ CAE y descripción Crédito CAE', () => {
    const lineas = lineasBeneficioContratoWebpay({
      descuentoMatricula: null,
      lineasArancel: [
        { descripcion: 'Beca Talento Virtual 2', monto: 1_110_000, flujo: 'INTERNA' },
      ],
      montoCae: 2_590_000,
    })
    expect(lineas).toEqual([
      {
        concepto: 'arancel',
        documento: '—',
        tipoDocumento: 'Beca Talento Virtual 2',
        descripcion: 'Beca Talento Virtual 2',
        detalle: 'Beca Talento Virtual 2',
        monto: 1_110_000,
        vencimiento: '—',
      },
      {
        concepto: 'arancel',
        documento: '—',
        tipoDocumento: TIPO_DOC_CAE,
        descripcion: 'Crédito CAE',
        detalle: TIPO_DOC_CAE,
        monto: 2_590_000,
        vencimiento: '—',
      },
    ])
  })

  it('omite CAE si el monto aplicado es 0', () => {
    const lineas = lineasBeneficioContratoWebpay({
      descuentoMatricula: { nombre: 'Dcto nov', monto: 50_000 },
      lineasArancel: [{ descripcion: 'Beca X', monto: 100_000, flujo: 'INTERNA' }],
      montoCae: 0,
    })
    expect(lineas.map((l) => l.descripcion)).toEqual(['Dcto nov', 'Beca X'])
    expect(lineas.some((l) => l.tipoDocumento === TIPO_DOC_CAE)).toBe(false)
  })

  it('no duplica filas con flujo CAE en lineasArancel', () => {
    const lineas = lineasBeneficioContratoWebpay({
      descuentoMatricula: null,
      lineasArancel: [
        { descripcion: 'legacy cae', monto: 1, flujo: 'CAE' },
        { descripcion: 'Beca Y', monto: 200_000, flujo: 'INTERNA' },
      ],
      montoCae: 500_000,
    })
    expect(lineas).toHaveLength(2)
    expect(lineas[0]?.descripcion).toBe('Beca Y')
    expect(lineas[1]?.descripcion).toBe('Crédito CAE')
  })
})
