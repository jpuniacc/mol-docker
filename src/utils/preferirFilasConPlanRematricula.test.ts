import { describe, expect, it } from 'vitest'
import { preferirFilasConPlanRematricula } from '@/utils/preferirFilasConPlanRematricula'

describe('preferirFilasConPlanRematricula', () => {
  it('si hay una sola fila la deja igual', () => {
    const filas = [{ codcli: '20221CDDV1DR005' }]
    expect(preferirFilasConPlanRematricula(filas, ['20251CAUG1DR002'])).toEqual(filas)
  })

  it('prioriza el codcli que está en consolidado (reintegro Guiones vs Videojuegos)', () => {
    const filas = [
      { codcli: '20221CDDV1DR005', carrera: 'Videojuegos' },
      { codcli: '20251CAUG1DR002', carrera: 'Guiones' },
    ]
    expect(preferirFilasConPlanRematricula(filas, ['20251CAUG1DR002'])).toEqual([
      { codcli: '20251CAUG1DR002', carrera: 'Guiones' },
    ])
  })

  it('si ninguna tiene plan, no filtra', () => {
    const filas = [
      { codcli: 'A' },
      { codcli: 'B' },
    ]
    expect(preferirFilasConPlanRematricula(filas, [])).toEqual(filas)
  })
})
