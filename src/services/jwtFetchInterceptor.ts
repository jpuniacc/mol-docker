import { forzarExpiracionSesion, renovarSesionParaInterceptor, obtenerGeneracionRenovacion } from '@/composables/useAlumnoSession'
import { useAuthStore } from '@/stores/auth'

let instalado = false

const RUTAS_AUTH_SIN_REINTENTO = new Set([
  '/api/auth',
  '/api/auth/renovar',
  '/api/auth/logout',
  '/api/auth/cerrar-sesion',
  '/api/auth/reabrir-auditoria',
])

function extractUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.toString()
  return input.url
}

function isProtectedApiUrl(url: string): boolean {
  try {
    const parsed = new URL(url, window.location.origin)
    if (parsed.origin !== window.location.origin) return false
    if (!parsed.pathname.startsWith('/api/')) return false
    // No interceptar login, renovación ni cierres de sesión.
    const pathname = parsed.pathname.replace(/\/+$/, '')
    if (RUTAS_AUTH_SIN_REINTENTO.has(pathname)) return false
    return true
  } catch {
    return false
  }
}

export function installJwtFetchInterceptor(): void {
  if (instalado || typeof window === 'undefined' || typeof window.fetch !== 'function') return
  instalado = true
  const nativeFetch = window.fetch.bind(window)

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = extractUrl(input)
    const isApi = isProtectedApiUrl(url)
    const finalInit: RequestInit | undefined =
      isApi && !init?.credentials ? { ...init, credentials: 'same-origin' } : init

    // Conservar el cuerpo para reintentar una sola vez si el token fue rechazado.
    const retryInput =
      isApi && typeof Request !== 'undefined' && input instanceof Request ? input.clone() : input
    const auth = isApi ? useAuthStore() : null
    const usuarioInicial = auth?.username
    const fuenteInicial = auth?.authSource
    const generacionInicial = obtenerGeneracionRenovacion()

    const response = await nativeFetch(input, finalInit)

    if (isApi && response.status === 401 && auth && (auth.esAlumno || auth.esFuncionario)) {
      if (auth.username !== usuarioInicial || auth.authSource !== fuenteInicial) return response

      let resultado: 'renovada' | 'definitiva' | 'temporal'
      if (usuarioInicial && obtenerGeneracionRenovacion() !== generacionInicial) {
        resultado = 'renovada'
      } else {
        resultado = await renovarSesionParaInterceptor(generacionInicial)
      }

      if (auth.username !== usuarioInicial || auth.authSource !== fuenteInicial) return response
      if (resultado === 'definitiva') {
        forzarExpiracionSesion()
        return response
      }
      if (resultado === 'renovada') {
        if (finalInit?.signal?.aborted) return response
        // Un segundo 401 se devuelve al llamador; no genera bucles ni otro cierre.
        return nativeFetch(retryInput, finalInit)
      }
    }

    return response
  }
}
