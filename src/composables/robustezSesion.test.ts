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
    authSource: tipo === 'alumno' ? 'pixarron' : 'mv_ldap',
    esAlumno: tipo === 'alumno',
    esFuncionario: tipo === 'funcionario',
    sessionLogId: 'auditoria-1',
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
  sessionStorage.setItem('rematricula-auth-session', JSON.stringify({
    username: auth.username,
    authSource: auth.authSource,
    sessionLogId: auth.sessionLogId,
    jwtExpiresAt: now + restante,
    jwtMaxExpiresAt: now + (tipo === 'alumno' ? 7200 : 28800),
  }))
  const pinia = createPinia()
  setActivePinia(pinia)
  const session = await import('@/composables/useAlumnoSession')
  const interceptor = await import('@/services/jwtFetchInterceptor')
  return { auth, pinia, session, interceptor, now }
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
  delete (window as any).navigation
})

describe.each(['alumno', 'funcionario'] as const)('sesión robusta: %s', (tipo) => {
  it('recupera los tiempos guardados sin renovar si aún queda tiempo', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn()
    window.fetch = fetchMock as any
    const { auth, session, pinia, now } = await setup(tipo)
    const Comp = defineComponent({
      setup() {
        session.useAlumnoSession()
        return () => null
      },
    })
    wrapper = mount(Comp, { global: { plugins: [pinia] } })
    expect(auth.jwtExpiresAt).toBe(now + 800)
    expect(auth.jwtMaxExpiresAt).toBe(now + (tipo === 'alumno' ? 7200 : 28800))
    expect(fetchMock).not.toHaveBeenCalled()
    expect(auth.logout).not.toHaveBeenCalled()
  })

  it('tras recargar conserva actividad y renueva si corresponde', async () => {
    vi.useFakeTimers()
    const now = Math.floor(Date.now() / 1000)
    const { auth, session } = await setup(tipo, 100)
    // useAuthStore necesita existir antes de restaurar.
    const { useAuthStore } = await import('@/stores/auth')
    useAuthStore()
    sessionStorage.setItem('rematricula-jwt-actividad', '1')
    const fetchMock = vi.fn(async () => json(200, {
      ok: true,
      expiresInSeconds: 900,
      expiresAt: now + 900,
      maxExpiresAt: auth.jwtMaxExpiresAt,
    }))
    window.fetch = fetchMock as any
    session.restaurarMonitorSesionAlumno()
    await vi.waitFor(() => expect(auth.jwtExpiresAt).toBe(now + 900))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(JSON.parse(sessionStorage.getItem('rematricula-auth-session')!).jwtExpiresAt).toBe(now + 900)
    expect(auth.logout).not.toHaveBeenCalled()
  })

  it('agrupa varios 401, renueva una vez y reintenta las peticiones', async () => {
    const { auth, session, interceptor, now } = await setup(tipo)
    const { useAuthStore } = await import('@/stores/auth')
    useAuthStore()
    session.restaurarMonitorSesionAlumno()
    let renovado = false
    let renovaciones = 0
    const bodies: string[] = []
    window.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === '/api/auth/renovar') {
        renovaciones++
        await Promise.resolve()
        renovado = true
        return json(200, { ok: true, expiresInSeconds: 900, expiresAt: now + 900, maxExpiresAt: auth.jwtMaxExpiresAt })
      }
      bodies.push(String(init?.body ?? ''))
      return renovado ? json(200, { ok: true }) : json(401, { code: 'TOKEN_INVALIDO' })
    }) as any
    interceptor.installJwtFetchInterceptor()
    const responses = await Promise.all([
      window.fetch('/api/datos', { method: 'POST', body: 'uno' }),
      window.fetch('/api/datos', { method: 'POST', body: 'dos' }),
    ])
    expect(responses.map((r) => r.status)).toEqual([200, 200])
    expect(renovaciones).toBe(1)
    expect(bodies).toEqual(expect.arrayContaining(['uno', 'dos']))
    expect(auth.logout).not.toHaveBeenCalled()
  })

  it.each([503, 502, 200])('no cierra sesión si renovar responde de forma no válida: %s', async (status) => {
    const { auth, interceptor } = await setup(tipo)
    let renovaciones = 0
    window.fetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === '/api/auth/renovar') {
        renovaciones++
        return status === 503
          ? json(503, { code: 'USUARIO_BLOQUEADO' })
          : new Response('no disponible', { status })
      }
      return json(401, { code: 'TOKEN_INVALIDO' })
    }) as any
    interceptor.installJwtFetchInterceptor()
    const res = await window.fetch('/api/datos')
    expect(res.status).toBe(401)
    expect(renovaciones).toBe(1)
    expect(auth.logout).not.toHaveBeenCalled()
  })

  it.each(['TOKEN_REQUERIDO', 'TOKEN_INVALIDO', 'SESION_MAX_EXCEDIDA', 'USUARIO_BLOQUEADO'])(
    'cierra sesión cuando renovar confirma %s',
    async (code) => {
      const { auth, interceptor } = await setup(tipo)
      let renovaciones = 0
      window.fetch = vi.fn(async (input: RequestInfo | URL) => {
        if (String(input) === '/api/auth/renovar') renovaciones++
        return json(401, { code })
      }) as any
      interceptor.installJwtFetchInterceptor()
      await window.fetch('/api/datos')
      expect(renovaciones).toBe(1)
      expect(auth.logout).toHaveBeenCalledTimes(1)
      expect(state.replace).toHaveBeenCalledWith({ name: 'login' })
    },
  )

  it('conserva la sesión ante un error de red al renovar', async () => {
    const { auth, interceptor } = await setup(tipo)
    window.fetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === '/api/auth/renovar') throw new TypeError('Failed to fetch')
      return json(401, { code: 'TOKEN_REQUERIDO' })
    }) as any
    interceptor.installJwtFetchInterceptor()
    await window.fetch('/api/datos')
    expect(auth.logout).not.toHaveBeenCalled()
  })

  it('el beacon conserva auditoría en recarga y al cerrar solo cierra auditoría', async () => {
    const { auth, pinia } = await setup(tipo)
    const navigation = new EventTarget()
    Object.defineProperty(window, 'navigation', { value: navigation, configurable: true })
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

    const reload = Object.assign(new Event('navigate'), {
      navigationType: 'reload',
      destination: { sameDocument: false },
    })
    navigation.dispatchEvent(reload)
    window.dispatchEvent(new Event('pagehide'))
    expect(urls).toEqual([])

    window.dispatchEvent(new Event('pageshow'))
    window.dispatchEvent(Object.assign(new Event('pagehide'), { persisted: true }))
    // Al volver (pageshow) se reabre la auditoria; nunca se envia un cierre ni se cierra la sesion.
    expect(urls.every((u) => u === '/api/auth/reabrir-auditoria')).toBe(true)
    expect(urls).not.toContain('/api/auth/cerrar-sesion')
    urls.length = 0

    window.dispatchEvent(new Event('pagehide'))
    expect(urls).toEqual(['/api/auth/cerrar-sesion'])
    expect(auth.logout).not.toHaveBeenCalled()
    expect(sessionStorage.getItem('rematricula-auth-session')).not.toBeNull()
  })
})
