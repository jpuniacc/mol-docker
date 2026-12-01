import { supabase } from '@/services/supabaseClient'
import { rutNorm } from '@/utils/rutNorm'

export type KpiMatriculaCarteraCanal = {
  total: number
  por_mol: number
  por_bo: number
  por_mol_sies: number
  por_mol_reingreso: number
  synced_at: string | null
}

export function mapKpiMatriculaCarteraCanalRow(
  row: Record<string, unknown> | null | undefined,
): KpiMatriculaCarteraCanal {
  if (!row || typeof row !== 'object') {
    return {
      total: 0,
      por_mol: 0,
      por_bo: 0,
      por_mol_sies: 0,
      por_mol_reingreso: 0,
      synced_at: null,
    }
  }
  return {
    total: Number(row.total ?? 0) || 0,
    por_mol: Number(row.por_mol ?? 0) || 0,
    por_bo: Number(row.por_bo ?? 0) || 0,
    por_mol_sies: Number(row.por_mol_sies ?? 0) || 0,
    por_mol_reingreso: Number(row.por_mol_reingreso ?? 0) || 0,
    synced_at: row.synced_at == null ? null : String(row.synced_at),
  }
}

export async function fetchKpiMatriculaCarteraCanal(
  anio: number,
  semestre: number,
): Promise<{ data: KpiMatriculaCarteraCanal | null; error: string | null }> {
  const { data, error } = await supabase.rpc('kpi_matricula_cartera_canal', {
    p_anio: anio,
    p_semestre: semestre,
  })
  if (error) return { data: null, error: error.message }
  const row = Array.isArray(data) ? data[0] : data
  return {
    data: mapKpiMatriculaCarteraCanalRow(
      row && typeof row === 'object' ? (row as Record<string, unknown>) : null,
    ),
    error: null,
  }
}

export async function consultarMatriculaCarteraCanalBo(
  rut: string | null | undefined,
  anio: number,
  semestre: number,
): Promise<{ bloqueado: boolean; error: string | null }> {
  const norm = rutNorm(rut)
  if (!norm) return { bloqueado: false, error: null }
  const { data, error } = await supabase.rpc('consultar_matricula_cartera_canal_bo', {
    p_rut: norm,
    p_anio: anio,
    p_semestre: semestre,
  })
  if (error) return { bloqueado: false, error: error.message }
  const row = data as { bloqueado?: boolean } | null
  return { bloqueado: row?.bloqueado === true, error: null }
}
