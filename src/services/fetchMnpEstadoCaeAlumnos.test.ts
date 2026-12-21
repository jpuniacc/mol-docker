import { describe, expect, it } from 'vitest'
import {
  clavesCodcliPosben,
  montoCaeDesdeFila,
} from '@/services/fetchMnpEstadoCaeAlumnos'

describe('clavesCodcliPosben', () => {
  it('incluye codcli académico y RUT sin DV', () => {
    expect(clavesCodcliPosben('20231PSIC1SR211', '7499334-6')).toEqual([
      '20231PSIC1SR211',
      '7499334',
    ])
  })

  it('omite rut vacío', () => {
    expect(clavesCodcliPosben('20231PSIC1SR211', null)).toEqual(['20231PSIC1SR211'])
  })
})

describe('montoCaeDesdeFila', () => {
  it('prefiere monto_cae_aprobado', () => {
    expect(
      montoCaeDesdeFila({
        monto_cae_aprobado: 100,
        monto_apr: 200,
        monto: 300,
      }),
    ).toBe(100)
  })

  it('cae a monto_apr y monto', () => {
    expect(montoCaeDesdeFila({ monto_cae_aprobado: null, monto_apr: 2590000, monto: 1 })).toBe(
      2590000,
    )
    expect(montoCaeDesdeFila({ monto_cae_aprobado: null, monto_apr: null, monto: 50 })).toBe(50)
  })

  it('salta monto_apr en 0 y usa monto (caso POSBEN CAE)', () => {
    expect(
      montoCaeDesdeFila({
        monto_cae_aprobado: null,
        monto_apr: 0,
        monto: 3_145_000,
      }),
    ).toBe(3_145_000)
  })

  it('retorna 0 si no hay monto usable', () => {
    expect(montoCaeDesdeFila({ monto_cae_aprobado: null, monto_apr: null, monto: null })).toBe(0)
    expect(montoCaeDesdeFila({ monto_cae_aprobado: 0, monto_apr: 0, monto: 0 })).toBe(0)
  })
})
