import { admisionApiBaseUrl } from '@/constants/admisionApi'

export type EstadoCaeAlumnosSyncResponse = {
  ok: boolean
  message?: string
  filasCargadas?: number
  periodo?: string | null
  duracionMs?: number
  error?: string
}

export type EstadoCaeAlumnoRefreshResponse = {
  ok: boolean
  message?: string
  codcli?: string
  filasCargadas?: number
  periodo?: string | null
  ambiente?: string
  duracionMs?: number
  error?: string
}

const SYNC_TIMEOUT_MS = 15 * 60 * 1000
const REFRESH_TIMEOUT_MS = 60 * 1000

export async function syncEstadoCaeAlumnosFromErp(): Promise<EstadoCaeAlumnosSyncResponse> {
  const base = admisionApiBaseUrl()
  const url = `${base}/api/rematricula/estado-cae-alumnos/sync`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), SYNC_TIMEOUT_MS)

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
    })

    let body: EstadoCaeAlumnosSyncResponse
    try {
      body = (await res.json()) as EstadoCaeAlumnosSyncResponse
    } catch {
      return {
        ok: false,
        error: res.ok
          ? 'Respuesta inválida del servidor'
          : `Error HTTP ${res.status} al sincronizar estado CAE alumnos`,
      }
    }

    if (!res.ok) {
      return {
        ok: false,
        error: body.error || body.message || `Error HTTP ${res.status}`,
        ...body,
      }
    }

    return body
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return {
        ok: false,
        error: `Tiempo de espera agotado (${SYNC_TIMEOUT_MS / 1000}s). El ETL puede seguir ejecutándose en el servidor.`,
      }
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo conectar con la API',
    }
  } finally {
    clearTimeout(timer)
  }
}

/** Refresco puntual de beneficios POSBEN para un alumno (mirror ← U+ ambiente activo).
 * 20261215 JPS flujo front refresh CAE con rutAlumno, porque POSBEN usa RUT y MOL muestra codcli académico; commit 155e753
 */
export async function refreshEstadoCaeAlumnoFromErp(input: {
  codcli: string
  anio?: number
  semestre?: number
  /** RUT alumno (con o sin DV). POSBEN usa RUT sin DV; codcli MOL puede ser académico. */
  rutAlumno?: string | null
}): Promise<EstadoCaeAlumnoRefreshResponse> {
  const base = admisionApiBaseUrl()
  const url = `${base}/api/rematricula/estado-cae-alumnos/refresh`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REFRESH_TIMEOUT_MS)

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        codcli: input.codcli,
        anio: input.anio,
        semestre: input.semestre,
        rutAlumno: input.rutAlumno ?? undefined,
      }),
      signal: controller.signal,
    })

    let body: EstadoCaeAlumnoRefreshResponse
    try {
      body = (await res.json()) as EstadoCaeAlumnoRefreshResponse
    } catch {
      return {
        ok: false,
        error: res.ok
          ? 'Respuesta inválida del servidor'
          : `Error HTTP ${res.status} al actualizar beneficios`,
      }
    }

    if (!res.ok) {
      return {
        ok: false,
        error: body.error || body.message || `Error HTTP ${res.status}`,
        ...body,
      }
    }

    return body
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return {
        ok: false,
        error: `Tiempo de espera agotado (${REFRESH_TIMEOUT_MS / 1000}s) al actualizar beneficios.`,
      }
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo conectar con la API',
    }
  } finally {
    clearTimeout(timer)
  }
}
