import { describe, expect, it } from 'vitest'
import { mapKpiMatriculaCarteraCanalRow } from '@/services/matriculaCarteraCanalApi'

describe('mapKpiMatriculaCarteraCanalRow', () => {
  it('mapea sies y reingreso', () => {
    expect(
      mapKpiMatriculaCarteraCanalRow({
        total: 10,
        por_mol: 7,
        por_bo: 3,
        por_mol_sies: 5,
        por_mol_reingreso: 2,
        synced_at: '2026-12-01T12:00:00Z',
      }),
    ).toEqual({
      total: 10,
      por_mol: 7,
      por_bo: 3,
      por_mol_sies: 5,
      por_mol_reingreso: 2,
      synced_at: '2026-12-01T12:00:00Z',
    })
  })

  it('defaults a 0 si faltan columnas (RPC viejo / fila vacía)', () => {
    expect(mapKpiMatriculaCarteraCanalRow(null)).toEqual({
      total: 0,
      por_mol: 0,
      por_bo: 0,
      por_mol_sies: 0,
      por_mol_reingreso: 0,
      synced_at: null,
    })
    expect(mapKpiMatriculaCarteraCanalRow({ total: 1, por_mol: 1, por_bo: 0 })).toMatchObject({
      por_mol_sies: 0,
      por_mol_reingreso: 0,
    })
  })
})
