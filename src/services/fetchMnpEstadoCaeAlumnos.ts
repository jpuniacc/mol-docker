import { rutSinDv } from '@/services/alumnoDeudaNetApi'
import { supabase } from '@/services/supabaseClient'
import type { MnpEstadoCaeAlumnoRow } from '@/types/supabase'

const DEFAULT_LIMIT = 50000

/** Claves para cruzar MT_POSBEN: CODCLI ERP = RUT sin DV; MOL usa codcli académico. */
export function clavesCodcliPosben(
  codcli: string,
  rutCompleto?: string | null,
): string[] {
  const out: string[] = []
  const c = codcli.trim()
  if (c) out.push(c)
  const rut = rutCompleto ? rutSinDv(rutCompleto) : ''
  if (rut && !out.includes(rut)) out.push(rut)
  return out
}

export function montoCaeDesdeFila(row: {
  monto_cae_aprobado?: number | string | null
  monto_apr?: number | string | null
  monto?: number | string | null
}): number {
  // POSBEN CAE suele traer MONTO_APR=0 y el asignado en MONTO; `??` no salta el 0.
  for (const raw of [row.monto_cae_aprobado, row.monto_apr, row.monto]) {
    const n = Number(raw)
    if (Number.isFinite(n) && n > 0) return Math.round(n)
  }
  return 0
}

export function fmtMontoClp(n: number | null | undefined): string {
  if (n == null || Number.isNaN(Number(n))) return '—'
  return new Intl.NumberFormat('es-CL', {
    style: 'decimal',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Number(n))
}

export function fmtPorcentaje(n: number | null | undefined): string {
  if (n == null || Number.isNaN(Number(n))) return '—'
  return new Intl.NumberFormat('es-CL', {
    style: 'decimal',
    minimumFractionDigits: 0,
    maximumFractionDigits: 5,
  }).format(Number(n))
}

export function fmtFecha(iso: string | null | undefined): string {
  if (!iso) return '—'
  try {
    return new Intl.DateTimeFormat('es-CL', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

export function fmtCell(v: string | number | null | undefined): string {
  if (v == null || v === '') return '—'
  return String(v)
}

/** Monto CAE aprobado del alumno (POSBEN CODBEN 4, estado 2/4), para UI y pagaré. */
export async function fetchMontoCaeAprobadoAlumno(options: {
  codcli: string
  anio: number
  semestre: number
  /** RUT con DV; permite match cuando POSBEN guarda RUT sin DV. */
  rut?: string | null
}): Promise<number> {
  const claves = clavesCodcliPosben(options.codcli, options.rut)
  if (claves.length === 0) return 0

  const { data, error } = await supabase
    .from('mnp_estado_cae_alumnos')
    .select('monto_cae_aprobado, monto_apr, monto, estado, codcli')
    .in('codcli', claves)
    .eq('anio_matricula', options.anio)
    .eq('periodo_matricula', options.semestre)
    .eq('cod_beneficio_cargado', 4)
    .in('estado', [2, 4])
    .limit(5)

  if (error || !data?.length) return 0
  // Preferir fila con mayor monto usable.
  let best = 0
  for (const row of data) {
    const m = montoCaeDesdeFila(row)
    if (m > best) best = m
  }
  return best
}

export async function fetchMnpEstadoCaeAlumnos(options: {
  anio: number
  semestre: number
  limit?: number
}): Promise<{ data: MnpEstadoCaeAlumnoRow[]; error: string | null }> {
  const { data, error } = await supabase
    .from('mnp_estado_cae_alumnos')
    .select('*')
    .eq('anio_matricula', options.anio)
    .eq('periodo_matricula', options.semestre)
    .eq('cod_beneficio_cargado', 4)
    .order('codcli', { ascending: true })
    .order('cod_beneficio_cargado', { ascending: true })
    .limit(options.limit ?? DEFAULT_LIMIT)

  return {
    data: (data ?? []) as MnpEstadoCaeAlumnoRow[],
    error: error?.message ?? null,
  }
}
