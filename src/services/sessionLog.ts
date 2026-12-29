import { supabase } from '@/services/supabaseClient'

export type MotivoCierreSesion = 'logout' | 'beacon' | 'timeout'

export type IniciarLogSesionPayload = {
  email: string
  usuarioLocal: string
  authSource: 'mv_ldap' | 'pixarron'
  mvUsuarioId: string | null
  urlOrigen: string | null
  userAgent: string | null
}

export async function iniciarLogSesion(payload: IniciarLogSesionPayload): Promise<string | null> {
  const { data, error } = await supabase.rpc('iniciar_log_sesion', {
    p_email: payload.email,
    p_usuario_local: payload.usuarioLocal,
    p_auth_source: payload.authSource,
    p_mv_usuario_id: payload.mvUsuarioId,
    p_url_origen: payload.urlOrigen,
    p_user_agent: payload.userAgent,
  })

  if (error) {
    console.warn('[sessionLog] No se pudo iniciar log de sesión:', error.message)
    return null
  }

  return typeof data === 'string' ? data : null
}

export async function cerrarLogSesion(
  sessionId: string,
  motivo: MotivoCierreSesion,
): Promise<void> {
  const { error } = await supabase.rpc('cerrar_log_sesion', {
    p_session_id: sessionId,
    p_motivo: motivo,
  })
  if (error) {
    console.warn('[sessionLog] No se pudo cerrar log de sesión:', error.message)
  }
}

/**
 * Salida de la página (cerrar pestaña/navegador o irse a otro sitio), vía API con keepalive.
 * Solo auditoría: el servidor la registra como "salió de la página" y no cierra la sesión.
 */
export function cerrarLogSesionBeacon(sessionId: string): void {
  if (!sessionId) return
  const body = JSON.stringify({
    sessionId,
    motivo: 'beacon',
    origin: Number(import.meta.env.VITE_AUTH_ORIGIN) || 1,
    ambiente: Number(import.meta.env.VITE_AUTH_AMBIENTE) || 1,
  })
  fetch('/api/auth/cerrar-sesion', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  }).catch(() => {
    /* fire-and-forget */
  })
}

function sessionLogIdVigente(sessionId: string): boolean {
  try {
    const raw = sessionStorage.getItem('rematricula-auth-session')
    return !!raw && (JSON.parse(raw) as { sessionLogId?: string }).sessionLogId === sessionId
  } catch {
    return false
  }
}

function pedirReabrirAuditoria(sessionId: string): void {
  void fetch('/api/auth/reabrir-auditoria', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId,
      origin: Number(import.meta.env.VITE_AUTH_ORIGIN) || 1,
      ambiente: Number(import.meta.env.VITE_AUTH_AMBIENTE) || 1,
    }),
  }).catch(() => {
    /* La auditoría no afecta la sesión autenticada. */
  })
}

/**
 * Reabre la auditoría si quedó marcada por una salida de página (beacon) y la sesión sigue viva.
 * El servidor solo reabre filas con motivo_cierre = 'beacon' del mismo usuario; nunca toca cookies.
 */
export function reabrirAuditoriaSiCorresponde(sessionId: string | null): void {
  if (!sessionId || typeof window === 'undefined') return
  if (!sessionLogIdVigente(sessionId)) return
  pedirReabrirAuditoria(sessionId)
  // El beacon de la página anterior puede llegar después del primer intento.
  window.setTimeout(() => {
    if (sessionLogIdVigente(sessionId)) pedirReabrirAuditoria(sessionId)
  }, 1500)
}

/** Al cargar la app: solo si fue recarga o volver atrás/adelante. */
export function restaurarAuditoriaTrasRecarga(sessionId: string | null): void {
  if (!sessionId || typeof window === 'undefined') return
  try {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
    if (!nav || (nav.type !== 'reload' && nav.type !== 'back_forward')) return
  } catch {
    return
  }
  reabrirAuditoriaSiCorresponde(sessionId)
}
