import { onMounted, onUnmounted } from 'vue'
import { storeToRefs } from 'pinia'

import { cerrarLogSesionBeacon, reabrirAuditoriaSiCorresponde } from '@/services/sessionLog'
import { useAuthStore } from '@/stores/auth'

const STORAGE_KEY = 'rematricula-auth-session'

function sessionIdFromStorage(): string | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { sessionLogId?: string }
    return typeof parsed.sessionLogId === 'string' ? parsed.sessionLogId : null
  } catch {
    return null
  }
}

type NavigationLike = {
  addEventListener: (type: string, listener: (event: Event) => void) => void
  removeEventListener: (type: string, listener: (event: Event) => void) => void
}

/**
 * Registra la salida de la página (auditoría) al cerrar pestaña/navegador y la reabre al volver.
 * Nunca cierra la sesión autenticada ni borra cookies.
 */
export function useSessionCloseBeacon() {
  const auth = useAuthStore()
  const { sessionLogId } = storeToRefs(auth)
  let recargaDetectada = false

  const navegacion = (): NavigationLike | undefined => {
    if (typeof window === 'undefined') return undefined
    return (window as Window & { navigation?: NavigationLike }).navigation
  }

  function onNavigate(event: Event) {
    const e = event as Event & {
      navigationType?: string
      destination?: { sameDocument?: boolean }
    }
    if (e.destination?.sameDocument) return
    recargaDetectada = e.navigationType === 'reload'
  }

  function onPageShow() {
    recargaDetectada = false
    reabrirSiVolvio()
  }

  // El usuario vuelve a la pestaña (cambio de pestaña, volver desde bfcache, restaurar ventana).
  function onVisibilityChange() {
    if (document.visibilityState === 'visible') reabrirSiVolvio()
  }

  function reabrirSiVolvio() {
    const id = sessionLogId.value ?? sessionIdFromStorage()
    if (id) reabrirAuditoriaSiCorresponde(id)
  }

  function onPageHide(event: PageTransitionEvent) {
    // La página entra en bfcache o se está recargando: conservar la auditoría.
    if (event?.persisted || recargaDetectada) return
    const id = sessionLogId.value ?? sessionIdFromStorage()
    if (id) cerrarLogSesionBeacon(id)
  }

  onMounted(() => {
    if (typeof window === 'undefined') return
    window.addEventListener('pagehide', onPageHide)
    window.addEventListener('pageshow', onPageShow)
    document.addEventListener('visibilitychange', onVisibilityChange)
    navegacion()?.addEventListener('navigate', onNavigate)
  })

  onUnmounted(() => {
    if (typeof window === 'undefined') return
    window.removeEventListener('pagehide', onPageHide)
    window.removeEventListener('pageshow', onPageShow)
    document.removeEventListener('visibilitychange', onVisibilityChange)
    navegacion()?.removeEventListener('navigate', onNavigate)
  })
}
