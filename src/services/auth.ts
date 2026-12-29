export type AuthOrigin = 1 | 2

export type LoginSuccess = {
  ok: true
  authSource: 'mv_ldap' | 'pixarron'
  email: string
  localPart: string
  mvUsuario: Record<string, any> | null
  tipoPixarron: string | null
  expiresInSeconds?: number
  expiresAt?: number
  maxExpiresAt?: number
}

export type LoginFailure = { ok: false; message: string }
export type LoginResult = LoginSuccess | LoginFailure

export type RenewSessionResult =
  | {
      ok: true
      tipo?: 'alumno' | 'funcionario'
      perfil?: number
      grupo?: number
      expiresInSeconds: number
      expiresAt: number
      maxExpiresAt: number
    }
  | {
      ok: false
      code?: string
      message?: string
    }

function getAuthOrigin(): AuthOrigin {
  return (Number(import.meta.env.VITE_AUTH_ORIGIN) as AuthOrigin) || 1
}

function getAuthAmbiente(): number {
  return Number(import.meta.env.VITE_AUTH_AMBIENTE) || 1
}

export async function runLoginFlow(
  username: string,
  passwordB64: string,
  urlOrigen: string | null = null,
  origin: AuthOrigin = getAuthOrigin(),
): Promise<LoginResult> {
  if (cierrePendiente) await cierrePendiente
  let res: Response
  try {
    res = await fetch('/api/auth', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        version: '1',
        origin,
        ambiente: getAuthAmbiente(),
        credentials: {
          username,
          // La vista pasa btoa(pass) por compatibilidad previa;
          // la API Objective requiere contraseña_en_claro
          password: atob(passwordB64),
        },
        meta: {
          urlOrigen,
          userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
        },
      }),
    })
  } catch {
    return { ok: false, message: 'No se pudo conectar con el servicio de autenticación' }
  }

  try {
    return await res.json()
  } catch {
    return { ok: false, message: 'Respuesta inválida del servicio' }
  }
}

const renovacionesPendientes = new Set<Promise<RenewSessionResult>>()
let cierrePendiente: Promise<void> | null = null

export function renovarSesion(): Promise<RenewSessionResult> {
  const pendiente = solicitarRenovacion()
  renovacionesPendientes.add(pendiente)
  void pendiente.finally(() => renovacionesPendientes.delete(pendiente))
  return pendiente
}

async function solicitarRenovacion(): Promise<RenewSessionResult> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  try {
    const res = await fetch('/api/auth/renovar', {
      method: 'POST',
      signal: controller.signal,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        origin: getAuthOrigin(),
        ambiente: getAuthAmbiente(),
      }),
    })
    const data = (await res.json().catch(() => null)) as RenewSessionResult | null
    if (!res.ok || !data || !data.ok) {
      const definitivo =
        (res.status === 401 || res.status === 403) &&
        data &&
        !data.ok &&
        (data.code === 'TOKEN_REQUERIDO' ||
          data.code === 'TOKEN_INVALIDO' ||
          data.code === 'SESION_MAX_EXCEDIDA' ||
          data.code === 'USUARIO_BLOQUEADO')
      return {
        ok: false,
        code: definitivo && data && !data.ok ? data.code : 'SERVICIO_NO_DISPONIBLE',
        message: data && !data.ok ? data.message : 'No se pudo renovar la sesión',
      }
    }
    if (
      typeof data.expiresAt !== 'number' ||
      !Number.isFinite(data.expiresAt) ||
      typeof data.maxExpiresAt !== 'number' ||
      !Number.isFinite(data.maxExpiresAt)
    ) {
      return { ok: false, code: 'SERVICIO_NO_DISPONIBLE', message: 'Respuesta inválida al renovar la sesión' }
    }
    return data
  } catch {
    return { ok: false, code: 'NETWORK_ERROR', message: 'Error de conexión al renovar la sesión' }
  } finally {
    clearTimeout(timer)
  }
}

export function logoutSesionApi(
  sessionId: string | null = null,
  motivo: 'logout' | 'timeout' | 'beacon' = 'logout',
): void {
  const enviar = (id: string | null) =>
    fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        origin: getAuthOrigin(),
        ambiente: getAuthAmbiente(),
        sessionId: id || undefined,
        motivo,
      }),
      keepalive: true,
    }).then(() => undefined).catch(() => {
      /* fire-and-forget */
    })

  const inicial = enviar(sessionId)
  if (renovacionesPendientes.size > 0) {
    // Evitar que una renovación que estaba en curso vuelva a crear la cookie.
    const pendientes = [...renovacionesPendientes]
    const cierre = (async () => {
      await Promise.allSettled([inicial, ...pendientes])
      await enviar(null)
    })()
    cierrePendiente = cierre
    void cierre.finally(() => {
      if (cierrePendiente === cierre) cierrePendiente = null
    })
  }
}

export const renovarSesionAlumno = renovarSesion

/**
 * Convierte los tiempos absolutos del servidor a la hora del propio navegador.
 * expiresInSeconds y (maxExpiresAt - expiresAt) son duraciones, así que no dependen
 * de que el reloj del equipo esté sincronizado con el servidor.
 * Devuelve null si la respuesta no trae expiresInSeconds (compatibilidad hacia atrás).
 */
export function tiemposJwtEnRelojLocal(res: {
  expiresInSeconds?: number
  expiresAt?: number
  maxExpiresAt?: number
}): { expiresAt: number; maxExpiresAt: number } | null {
  const enSeg = res.expiresInSeconds
  if (typeof enSeg !== 'number' || !Number.isFinite(enSeg) || enSeg <= 0) return null
  const ahora = Math.floor(Date.now() / 1000)
  const expiresAt = ahora + Math.floor(enSeg)
  let restanteMax = Math.floor(enSeg)
  if (
    typeof res.expiresAt === 'number' &&
    Number.isFinite(res.expiresAt) &&
    typeof res.maxExpiresAt === 'number' &&
    Number.isFinite(res.maxExpiresAt)
  ) {
    restanteMax = Math.max(Math.floor(enSeg), Math.floor(enSeg) + (res.maxExpiresAt - res.expiresAt))
  }
  return { expiresAt, maxExpiresAt: ahora + restanteMax }
}
