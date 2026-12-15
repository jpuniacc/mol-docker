import { describe, expect, it } from 'vitest'
import { prelacionArancelCae } from '@/utils/prelacionArancelCae'

describe('prelacionArancelCae', () => {
  it('arancel − beca = saldo − CAE (CAE como forma de pago)', () => {
    const r = prelacionArancelCae({
      arancelBruto: 4_020_000,
      montoBecasInternas: 1_206_000,
      montoCaeAprobado: 3_250_968,
    })
    expect(r.saldoTrasBeca).toBe(2_814_000)
    expect(r.caeAplicado).toBe(2_814_000)
    expect(r.arancelPorPagar).toBe(0)
  })

  it('si CAE < saldo, queda resto por pagar', () => {
    const r = prelacionArancelCae({
      arancelBruto: 4_000_000,
      montoBecasInternas: 1_000_000,
      montoCaeAprobado: 500_000,
    })
    expect(r.saldoTrasBeca).toBe(3_000_000)
    expect(r.caeAplicado).toBe(500_000)
    expect(r.arancelPorPagar).toBe(2_500_000)
  })

  it('sin beca, CAE baja el arancel bruto', () => {
    const r = prelacionArancelCae({
      arancelBruto: 1_000_000,
      montoBecasInternas: 0,
      montoCaeAprobado: 400_000,
    })
    expect(r.saldoTrasBeca).toBe(1_000_000)
    expect(r.caeAplicado).toBe(400_000)
    expect(r.arancelPorPagar).toBe(600_000)
  })

  it('montos inválidos o negativos se tratan como 0', () => {
    const r = prelacionArancelCae({
      arancelBruto: Number.NaN,
      montoBecasInternas: -10,
      montoCaeAprobado: -5,
    })
    expect(r.saldoTrasBeca).toBe(0)
    expect(r.caeAplicado).toBe(0)
    expect(r.arancelPorPagar).toBe(0)
  })

  it('respeta montoCaeSeleccionado parcial bajo el saldo', () => {
    const r = prelacionArancelCae({
      arancelBruto: 4_020_000,
      montoBecasInternas: 1_206_000,
      montoCaeAprobado: 3_250_968,
      montoCaeSeleccionado: 1_000_000,
    })
    expect(r.saldoTrasBeca).toBe(2_814_000)
    expect(r.caeAplicado).toBe(1_000_000)
    expect(r.arancelPorPagar).toBe(1_814_000)
  })

  it('no aplica más que el aprobado aunque seleccionado sea mayor', () => {
    const r = prelacionArancelCae({
      arancelBruto: 4_000_000,
      montoBecasInternas: 0,
      montoCaeAprobado: 500_000,
      montoCaeSeleccionado: 900_000,
    })
    expect(r.caeAplicado).toBe(500_000)
    expect(r.arancelPorPagar).toBe(3_500_000)
  })
})
