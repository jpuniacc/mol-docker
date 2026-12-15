import { describe, expect, it } from 'vitest'
import {
  CAE_MONTO_MINIMO,
  chipsMontoCae,
  clampMontoCaeSeleccionado,
  copagoTrasCaeMaximo,
  montoCaeInputValido,
  montoCaeMaximoAplicar,
} from './caeMontoSeleccion'

describe('montoCaeMaximoAplicar / copagoTrasCaeMaximo', () => {
  it('caso Bárbara: CAE < saldo tras beca deja copago', () => {
    // 4.140.000 − 621.000 = 3.519.000; CAE asignado 3.250.968
    expect(montoCaeMaximoAplicar(3_250_968, 3_519_000)).toBe(3_250_968)
    expect(copagoTrasCaeMaximo(3_250_968, 3_519_000)).toBe(268_032)
  })

  it('si CAE cubre el saldo, copago 0', () => {
    expect(montoCaeMaximoAplicar(3_250_968, 2_814_000)).toBe(2_814_000)
    expect(copagoTrasCaeMaximo(3_250_968, 2_814_000)).toBe(0)
  })
})

describe('chipsMontoCae', () => {
  it('incluye fijos en rango y saldo', () => {
    const chips = chipsMontoCae({ asignado: 3_250_968, saldoAplicable: 2_814_000 })
    expect(chips.map((c) => c.monto)).toEqual([200_000, 1_000_000, 1_500_000, 2_814_000])
    expect(chips[3]?.tipo).toBe('saldo')
  })

  it('omite chips sobre el asignado', () => {
    const chips = chipsMontoCae({ asignado: 900_000, saldoAplicable: 800_000 })
    expect(chips.map((c) => c.monto)).toEqual([200_000, 800_000])
  })
})

describe('montoCaeInputValido', () => {
  it('rechaza bajo el mínimo', () => {
    expect(montoCaeInputValido(CAE_MONTO_MINIMO - 1, 3_000_000)).toBe(false)
  })
  it('acepta mínimo y hasta asignado', () => {
    expect(montoCaeInputValido(200_000, 3_000_000)).toBe(true)
    expect(montoCaeInputValido(3_000_000, 3_000_000)).toBe(true)
    expect(montoCaeInputValido(3_000_001, 3_000_000)).toBe(false)
  })
})

describe('clampMontoCaeSeleccionado', () => {
  it('null si fuera de rango', () => {
    expect(clampMontoCaeSeleccionado(100_000, 3_000_000)).toBeNull()
    expect(clampMontoCaeSeleccionado(4_000_000, 3_000_000)).toBeNull()
  })
  it('devuelve entero válido', () => {
    expect(clampMontoCaeSeleccionado(1_000_000.4, 3_000_000)).toBe(1_000_000)
  })
})
