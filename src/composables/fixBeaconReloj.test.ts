// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { mount, type VueWrapper } from '@vue/test-utils'

const state = vi.hoisted(() => ({
  auth: {} as any,
  replace: vi.fn(),
}))

vi.mock('@/router', () => ({
  default: { replace: state.replace, afterEach: vi.fn() },
}))

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => state.auth,
}))

vi.mock('pinia', async (importOriginal) => {
  const actual = await importOriginal<typeof import('pinia')>()
  const { toRefs } = await import('vue')
  return { ...actual, storeToRefs: (store: any) => toRefs(store) }
})

vi.mock('@/services/supabaseClient', () => ({ supabase: {} }))

let wrapper: VueWrapper | undefined
let originalFetch: typeof window.fetch
const SESION = '11111111-2222-3333-4444-555555555555'

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

async function setup(tipo: 'alumno' | 'funcionario', restante = 800) {
  const { reactive } = await import('vue')
  const now = Math.floor(Date.now() / 1000)
  const auth = reactive({
    username: 'prueba',
    authSource: 'mv_ldap',
    esAlumno: tipo === 'alumno',
    esFuncionario: tipo === 'funcionario',
    sessionLogId: SESION,
    jwtExpiresAt: null as number | null,
    jwtMaxExpiresAt: null as number | null,
    persistToSessionStorage() {
      sessionStorage.setItem('rematricula-auth-session', JSON.stringify({
        username: auth.username,
        authSource: auth.authSource,
        sessionLogId: auth.sessionLogId,
        jwtExpiresAt: auth.jwtExpiresAt,
        jwtMaxExpiresAt: auth.jwtMaxExpiresAt,
      }))
    },
    actualizarTiemposJwt(exp: number, max: number) {
      auth.jwtExpiresAt = exp
      auth.jwtMaxExpiresAt = max
      auth.persistToSessionStorage()
    },
    logout: vi.fn(() => {
      auth.username = ''
      auth.esAlumno = false
      auth.esFuncionario = false
    }),
  })
  state.auth = auth
  auth.jwtExpiresAt = now + restante
  auth.jwtMaxExpiresAt = now + (tipo === 'alumno' ? 7200 : 28800)
  auth.persistToSessionStorage()
  const pinia = createPinia()
  setActivePinia(pinia)
  const session = await import('@/composables/useAlumnoSession')
  return { auth, pinia, session, now }
}

beforeEach(() => {
  vi.resetModules()
  sessionStorage.clear()
  state.replace.mockReset().mockResolvedValue(undefined)
  originalFetch = window.fetch
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  window.fetch = originalFetch
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('tiemposJwtEnRelojLocal', () => {
  it('usa la hora del navegador aunque el reloj esté adelantado 20 min', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-29T15:00:00Z'))
    const { tiemposJwtEnRelojLocal } = await import('@/services/auth')
    const cliente = Math.floor(Date.now() / 1000)
    const servidor = cliente - 1200
    const t = tiemposJwtEnRelojLocal({
      expiresInSeconds: 900,
      expiresAt: servidor + 900,
      maxExpiresAt: servidor + 7200,
    })
    expect(t).toEqual({ expiresAt: cliente + 900, maxExpiresAt: cliente + 7200 })
  })

  it('devuelve null si no viene expiresInSeconds (compatibilidad)', async () => {
    const { tiemposJwtEnRelojLocal } = await import('@/services/auth')
    expect(tiemposJwtEnRelojLocal({ expiresAt: 1, maxExpiresAt: 2 })).toBeNull()
  })
})

describe.each(['alumno', 'funcionario'] as const)('reloj desfasado: %s', (tipo) => {
  it('con el reloj +20 min renueva como máximo una vez cada 30 s y corrige los tiempos', async () => {
    vi.useFakeTimers()
    const { auth, session, pinia } = await setup(tipo)
    // Sesión guardada con tiempos absolutos del servidor y reloj del equipo adelantado 20 min.
    const cliente = Math.floor(Date.now() / 1000)
    const servidor = cliente - 1200
    auth.jwtExpiresAt = servidor + 900
    auth.jwtMaxExpiresAt = servidor + 7200
    auth.persistToSessionStorage()

    let renovaciones = 0
    const momentos: number[] = []
    window.fetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === '/api/auth/renovar') {
        renovaciones++
        momentos.push(Date.now())
        const s = Math.floor(Date.now() / 1000) - 1200
        return json(200, { ok: true, expiresInSeconds: 900, expiresAt: s + 900, maxExpiresAt: s + 7200 })
      }
      return json(200, { ok: true })
    }) as any

    let api: any
    wrapper = mount(defineComponent({
      setup() {
        api = session.useAlumnoSession()
        return () => null
      },
    }), { global: { plugins: [pinia] } })

    const inicio = Date.now()
    await vi.advanceTimersByTimeAsync(180_000)
    // Con tiempos corregidos no debería seguir renovando: a lo más unas pocas veces.
    expect(renovaciones).toBeGreaterThanOrEqual(1)
    expect(renovaciones).toBeLessThanOrEqual(Math.floor(180_000 / 30_000) + 1)
    for (let i = 1; i < momentos.length; i++) {
      expect(momentos[i] - momentos[i - 1]).toBeGreaterThanOrEqual(30_000)
    }
    expect(inicio).toBeLessThanOrEqual(momentos[0])
    const ahora = Math.floor(Date.now() / 1000)
    expect(auth.jwtExpiresAt!).toBeGreaterThan(ahora)
    expect(auth.jwtMaxExpiresAt!).toBeGreaterThan(auth.jwtExpiresAt!)
    expect(auth.logout).not.toHaveBeenCalled()
    expect(api.estadoToast.value).toBe('oculto')
  })

  it('aunque la respuesta no traiga expiresInSeconds, nunca renueva cada segundo', async () => {
    vi.useFakeTimers()
    const { auth, session, pinia } = await setup(tipo)
    const cliente = Math.floor(Date.now() / 1000)
    auth.jwtExpiresAt = cliente - 300
    auth.jwtMaxExpiresAt = cliente + 3000
    auth.persistToSessionStorage()
    const momentos: number[] = []
    window.fetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === '/api/auth/renovar') {
        momentos.push(Date.now())
        // Respuesta antigua sin expiresInSeconds y con hora del servidor atrasada.
        return json(200, { ok: true, expiresAt: cliente - 300, maxExpiresAt: cliente + 3000 })
      }
      return json(200, { ok: true })
    }) as any
    wrapper = mount(defineComponent({
      setup() {
        session.useAlumnoSession()
        return () => null
      },
    }), { global: { plugins: [pinia] } })
    await vi.advanceTimersByTimeAsync(120_000)
    expect(momentos.length).toBeGreaterThanOrEqual(1)
    expect(momentos.length).toBeLessThanOrEqual(5)
    for (let i = 1; i < momentos.length; i++) {
      expect(momentos[i] - momentos[i - 1]).toBeGreaterThanOrEqual(30_000)
    }
    expect(auth.logout).not.toHaveBeenCalled()
  })

  it('los avisos salen a tiempo con el reloj adelantado 20 min', async () => {
    vi.useFakeTimers()
    const ttl = tipo === 'alumno' ? 900 : 1800
    const max = tipo === 'alumno' ? 7200 : 28800
    const { auth, session, pinia } = await setup(tipo)
    const cliente = Math.floor(Date.now() / 1000)
    const servidor = cliente - 1200
    // Como lo guarda el login corregido: hora del navegador + duración.
    auth.jwtExpiresAt = cliente + ttl
    auth.jwtMaxExpiresAt = cliente + max
    auth.persistToSessionStorage()
    window.fetch = vi.fn(async () => {
      const s = Math.floor(Date.now() / 1000) - 1200
      return json(200, { ok: true, expiresInSeconds: ttl, expiresAt: s + ttl, maxExpiresAt: s + max })
    }) as any
    let api: any
    wrapper = mount(defineComponent({
      setup() {
        api = session.useAlumnoSession()
        return () => null
      },
    }), { global: { plugins: [pinia] } })

    expect(api.estadoToast.value).toBe('oculto')
    // 1 s antes de los 2 minutos previos al vencimiento por inactividad: aún oculto.
    await vi.advanceTimersByTimeAsync((ttl - 120 - 2) * 1000)
    expect(api.estadoToast.value).toBe('oculto')
    await vi.advanceTimersByTimeAsync(3_000)
    expect(api.estadoToast.value).toBe('inactividad')
    expect(servidor).toBeLessThan(cliente)
  })
})

describe.each(['alumno', 'funcionario'] as const)('auditoría al volver a la pestaña: %s', (tipo) => {
  it('reabre la auditoría cuando la pestaña vuelve a estar visible', async () => {
    const { pinia } = await setup(tipo)
    const urls: string[] = []
    window.fetch = vi.fn(async (input: RequestInfo | URL) => {
      urls.push(String(input))
      return json(200, { ok: true })
    }) as any
    const { useSessionCloseBeacon } = await import('@/composables/useSessionCloseBeacon')
    wrapper = mount(defineComponent({
      setup() {
        useSessionCloseBeacon()
        return () => null
      },
    }), { global: { plugins: [pinia] } })
    await nextTick()

    window.dispatchEvent(new Event('pagehide'))
    expect(urls).toEqual(['/api/auth/cerrar-sesion'])

    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(urls).toContain('/api/auth/reabrir-auditoria')
    expect(sessionStorage.getItem('rematricula-auth-session')).not.toBeNull()
  })

  it('no reabre si la sesión guardada ya no es la misma', async () => {
    const { pinia } = await setup(tipo)
    const urls: string[] = []
    window.fetch = vi.fn(async (input: RequestInfo | URL) => {
      urls.push(String(input))
      return json(200, { ok: true })
    }) as any
    const { useSessionCloseBeacon } = await import('@/composables/useSessionCloseBeacon')
    wrapper = mount(defineComponent({
      setup() {
        useSessionCloseBeacon()
        return () => null
      },
    }), { global: { plugins: [pinia] } })
    await nextTick()
    sessionStorage.removeItem('rematricula-auth-session')
    state.auth.sessionLogId = null
    window.dispatchEvent(new Event('pageshow'))
    expect(urls).toEqual([])
  })
})

describe('etiquetaActividadLog', () => {
  it('muestra "Salió de la página" para sesion/salio_pagina', async () => {
    const { etiquetaActividadLog } = await import('@/utils/etapaProgresoRematricula')
    expect(etiquetaActividadLog('sesion', 'salio_pagina')).toBe('Salió de la página')
    expect(etiquetaActividadLog('sesion', 'inicio')).toBe('Inicio de sesión')
  })
})
