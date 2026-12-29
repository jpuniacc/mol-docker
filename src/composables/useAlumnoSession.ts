import { computed, onUnmounted, ref } from 'vue'
import router from '@/router'
import { renovarSesion, tiemposJwtEnRelojLocal } from '@/services/auth'
import { useAuthStore } from '@/stores/auth'

export const MSG_SESION_EXPIRADA = 'Tu sesión expiró, vuelve a ingresar.'
const AVISO_SESION_EXPIRADA_KEY = 'rematricula-aviso-sesion-expirada'

const UMBRAL_RENOVACION_ALUMNO_SEG = 300 // ~10 min transcurridos de un TTL de 15 min
const UMBRAL_RENOVACION_FUNC_SEG = 600 // ~20 min transcurridos de un TTL de 30 min
const UMBRAL_AVISO_INACTIVIDAD_SEG = 120 // 2 minutos antes de expirar
const UMBRAL_AVISO_MAXIMO_SEG = 300 // 5 minutos antes del máximo (2 h alumno / 8 h funcionario)
const DURACION_TOAST_RENOVADA_MS = 3000
const ACTIVIDAD_KEY = 'rematricula-jwt-actividad'
const AUTH_STORAGE_KEY = 'rematricula-auth-session'

export type EstadoToastSesion = 'oculto' | 'inactividad' | 'maximo' | 'renovada'

export function guardarAvisoSesionExpirada(): void {
  try {
    sessionStorage.setItem(AVISO_SESION_EXPIRADA_KEY, '1')
  } catch {
    /* ignore */
  }
}

export function tomarAvisoSesionExpirada(): boolean {
  try {
    const v = sessionStorage.getItem(AVISO_SESION_EXPIRADA_KEY)
    if (v === '1') {
      sessionStorage.removeItem(AVISO_SESION_EXPIRADA_KEY)
      return true
    }
  } catch {
    /* ignore */
  }
  return false
}

// Estado singleton compartido entre el interceptor HTTP y el toast (alumno y funcionario)
const ahoraSeg = ref(Math.floor(Date.now() / 1000))
const renovando = ref(false)
const mostrarRenovada = ref(false)
const avisoMaximoDescartado = ref(false)

let huboActividadDesdeUltimaRenovacion = false
let ultimaRenovacionMs = 0
let timerTick: ReturnType<typeof setInterval> | null = null
let timerRenovada: ReturnType<typeof setTimeout> | null = null
let expiracionEnCurso = false
let listenersActivos = false
let renovacionEnCurso: Promise<boolean> | null = null
let ultimoResultadoRenovacion: 'renovada' | 'definitiva' | 'temporal' = 'temporal'
let generacionRenovacion = 0
let proximoIntentoMs = 0
// Nunca renovar más seguido que esto, aunque el tiempo se vea vencido (reloj del equipo desfasado).
const INTERVALO_MINIMO_RENOVACION_MS = 30_000
let ultimoIntentoRenovacionMs = 0

function tieneSesionMonitoreada(auth: ReturnType<typeof useAuthStore>): boolean {
  return auth.esAlumno || auth.esFuncionario
}

function guardarActividad(valor: boolean): void {
  try {
    if (valor) sessionStorage.setItem(ACTIVIDAD_KEY, '1')
    else sessionStorage.removeItem(ACTIVIDAD_KEY)
  } catch {
    /* ignore */
  }
}

export function registrarActividadAlumno(): void {
  huboActividadDesdeUltimaRenovacion = true
  guardarActividad(true)
}

function esFalloDefinitivo(code?: string): boolean {
  return (
    code === 'TOKEN_REQUERIDO' ||
    code === 'TOKEN_INVALIDO' ||
    code === 'SESION_MAX_EXCEDIDA' ||
    code === 'USUARIO_BLOQUEADO'
  )
}

export function reiniciarEstadoSesionAlumno(): void {
  huboActividadDesdeUltimaRenovacion = false
  guardarActividad(false)
  proximoIntentoMs = 0
  avisoMaximoDescartado.value = false
  mostrarRenovada.value = false
  expiracionEnCurso = false
  if (timerRenovada) {
    clearTimeout(timerRenovada)
    timerRenovada = null
  }
}

export function forzarExpiracionSesion(): void {
  if (expiracionEnCurso) return
  const auth = useAuthStore()
  if (!tieneSesionMonitoreada(auth)) return
  expiracionEnCurso = true
  guardarAvisoSesionExpirada()
  auth.logout('timeout')
  reiniciarEstadoSesionAlumno()
  void router.replace({ name: 'login' }).finally(() => {
    expiracionEnCurso = false
  })
}

export const forzarExpiracionSesionAlumno = forzarExpiracionSesion

export function formatearMinutosSegundos(totalSegundos: number): string {
  const s = Math.max(0, Math.floor(totalSegundos))
  const m = Math.floor(s / 60)
  const rem = s % 60
  return `${m}:${String(rem).padStart(2, '0')}`
}

export function obtenerGeneracionRenovacion(): number {
  return generacionRenovacion
}

export async function renovarSesionParaInterceptor(
  generacionInicial: number,
): Promise<'renovada' | 'definitiva' | 'temporal'> {
  if (generacionRenovacion !== generacionInicial) return 'renovada'
  await ejecutarRenovacion(false)
  return ultimoResultadoRenovacion
}

function ejecutarRenovacion(esManual: boolean): Promise<boolean> {
  if (renovacionEnCurso) {
    const actual = renovacionEnCurso
    if (!esManual) return actual
    return actual.then((ok) => {
      if (ok) mostrarAvisoRenovada()
      return ok
    })
  }
  const auth = useAuthStore()
  if (!tieneSesionMonitoreada(auth)) {
    ultimoResultadoRenovacion = 'temporal'
    return Promise.resolve(false)
  }
  ultimoIntentoRenovacionMs = Date.now()
  renovacionEnCurso = realizarRenovacion(esManual).finally(() => {
    renovacionEnCurso = null
    renovando.value = false
  })
  return renovacionEnCurso
}

function mostrarAvisoRenovada(): void {
  mostrarRenovada.value = true
  if (timerRenovada) clearTimeout(timerRenovada)
  timerRenovada = setTimeout(() => {
    mostrarRenovada.value = false
    timerRenovada = null
  }, DURACION_TOAST_RENOVADA_MS)
}

async function realizarRenovacion(esManual: boolean): Promise<boolean> {
  const auth = useAuthStore()
  const usuario = auth.username
  const fuente = auth.authSource
  const maxInicial = auth.jwtMaxExpiresAt
  renovando.value = true
  ultimoResultadoRenovacion = 'temporal'
  try {
    const res = await renovarSesion()
    // Ignorar respuestas de una sesión que ya terminó o cambió.
    if (
      !tieneSesionMonitoreada(auth) ||
      auth.username !== usuario ||
      auth.authSource !== fuente ||
      expiracionEnCurso
    ) {
      return false
    }
    if (!res.ok) {
      if (esFalloDefinitivo(res.code)) {
        ultimoResultadoRenovacion = 'definitiva'
        forzarExpiracionSesion()
      } else {
        proximoIntentoMs = Date.now() + 10_000
      }
      return false
    }
    // Tiempos en la hora del navegador: tolera relojes desfasados respecto del servidor.
    const locales = tiemposJwtEnRelojLocal(res)
    const nuevoExp = locales?.expiresAt ?? res.expiresAt
    const nuevoMax = locales?.maxExpiresAt ?? res.maxExpiresAt
    // Una renovación nunca debe extender el tiempo máximo original.
    // Con tiempos locales, el máximo se recalcula desde la duración que informa el servidor
    // (maxExpiresAt - hora servidor), que no cambia durante la sesión.
    const maximo = locales
      ? nuevoMax
      : maxInicial != null && nuevoMax === maxInicial
        ? maxInicial
        : nuevoMax
    auth.actualizarTiemposJwt(nuevoExp, maximo, res.perfil, res.grupo)
    huboActividadDesdeUltimaRenovacion = false
    guardarActividad(false)
    ultimaRenovacionMs = Date.now()
    proximoIntentoMs = 0
    generacionRenovacion++
    ultimoResultadoRenovacion = 'renovada'
    if (esManual) {
      mostrarRenovada.value = true
      if (timerRenovada) clearTimeout(timerRenovada)
      timerRenovada = setTimeout(() => {
        mostrarRenovada.value = false
        timerRenovada = null
      }, DURACION_TOAST_RENOVADA_MS)
    }
    return true
  } catch {
    proximoIntentoMs = Date.now() + 10_000
    ultimoResultadoRenovacion = 'temporal'
    return false
  }
}

function tickSesion(): void {
  const now = Math.floor(Date.now() / 1000)
  ahoraSeg.value = now
  const auth = useAuthStore()
  if (!tieneSesionMonitoreada(auth)) {
    if (mostrarRenovada.value) mostrarRenovada.value = false
    return
  }
  const exp = auth.jwtExpiresAt
  const maxExp = auth.jwtMaxExpiresAt
  if (exp == null || maxExp == null) {
    // Recuperar los tiempos desde el servidor si la sesión guardada no los tiene.
    if (!renovando.value && Date.now() >= proximoIntentoMs) {
      proximoIntentoMs = Date.now() + 30_000
      void ejecutarRenovacion(false)
    }
    if (exp == null) return
  }

  const remExp = exp - now
  const remMax = maxExp != null ? maxExp - now : Number.POSITIVE_INFINITY

  if (remExp <= 0 || remMax <= 0) {
    // El servidor decide si la sesión terminó; un fallo temporal no la borra.
    // Intervalo mínimo entre intentos: nunca renovar una vez por segundo.
    const esperaMinimaOk = Date.now() - ultimoIntentoRenovacionMs >= INTERVALO_MINIMO_RENOVACION_MS
    if (!renovando.value && Date.now() >= proximoIntentoMs && esperaMinimaOk) {
      void ejecutarRenovacion(false)
    }
    return
  }

  // Renovación silenciosa SOLO si hubo actividad desde la última renovación
  const umbralSilenciosa = auth.esFuncionario
    ? UMBRAL_RENOVACION_FUNC_SEG
    : UMBRAL_RENOVACION_ALUMNO_SEG
  const enfriamientoOk = Date.now() - ultimaRenovacionMs > 30_000
  if (
    huboActividadDesdeUltimaRenovacion &&
    remExp <= umbralSilenciosa &&
    remMax > 60 &&
    enfriamientoOk &&
    Date.now() >= proximoIntentoMs &&
    !renovando.value
  ) {
    void ejecutarRenovacion(false)
  }
}

export function restaurarMonitorSesionAlumno(): void {
  if (typeof window === 'undefined') return
  const auth = useAuthStore()
  if (!tieneSesionMonitoreada(auth)) return

  try {
    const raw = sessionStorage.getItem(AUTH_STORAGE_KEY)
    if (raw) {
      const guardada = JSON.parse(raw) as {
        username?: string
        authSource?: string
        jwtExpiresAt?: number | null
        jwtMaxExpiresAt?: number | null
      }
      if (guardada.username === auth.username && guardada.authSource === auth.authSource) {
        const exp = guardada.jwtExpiresAt
        const max = guardada.jwtMaxExpiresAt
        if (
          typeof exp === 'number' &&
          Number.isFinite(exp) &&
          (auth.jwtExpiresAt == null ||
            (exp >= auth.jwtExpiresAt &&
              (auth.jwtMaxExpiresAt == null || max === auth.jwtMaxExpiresAt)))
        ) {
          auth.jwtExpiresAt = exp
          if (typeof max === 'number' && Number.isFinite(max)) {
            auth.jwtMaxExpiresAt = max
          }
        } else if (
          auth.jwtMaxExpiresAt == null &&
          typeof max === 'number' &&
          Number.isFinite(max)
        ) {
          auth.jwtMaxExpiresAt = max
        }
      }
    }
    if (sessionStorage.getItem(ACTIVIDAD_KEY) === '1') {
      huboActividadDesdeUltimaRenovacion = true
    }
  } catch {
    /* El store conserva los tiempos que ya había recuperado. */
  }

  // Recargar por acción del usuario cuenta como actividad.
  try {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
    if (nav?.type === 'reload') registrarActividadAlumno()
  } catch {
    /* ignore */
  }

  if (auth.jwtExpiresAt != null) auth.persistToSessionStorage()
  tickSesion()
}

export function iniciarMonitorSesionAlumno(): void {
  if (typeof window === 'undefined') return
  if (!listenersActivos) {
    listenersActivos = true
    const onAct = () => registrarActividadAlumno()
    window.addEventListener('click', onAct, { passive: true })
    window.addEventListener('keydown', onAct, { passive: true })
    window.addEventListener('pointerdown', onAct, { passive: true })
    router.afterEach(() => {
      registrarActividadAlumno()
    })
    window.addEventListener('pageshow', (event: PageTransitionEvent) => {
      if (event.persisted) restaurarMonitorSesionAlumno()
    })
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') tickSesion()
    })
  }
  if (!timerTick) {
    timerTick = setInterval(tickSesion, 1000)
  }
}

export function useAlumnoSession() {
  const auth = useAuthStore()
  iniciarMonitorSesionAlumno()
  restaurarMonitorSesionAlumno()

  const esFuncionario = computed(() => auth.esFuncionario)
  const activa = computed(() => tieneSesionMonitoreada(auth))

  const segundosRestantesExp = computed(() => {
    if (!activa.value || auth.jwtExpiresAt == null) return null
    return Math.max(0, auth.jwtExpiresAt - ahoraSeg.value)
  })

  const segundosRestantesMax = computed(() => {
    if (!activa.value || auth.jwtMaxExpiresAt == null) return null
    return Math.max(0, auth.jwtMaxExpiresAt - ahoraSeg.value)
  })

  const estadoToast = computed<EstadoToastSesion>(() => {
    if (!activa.value) return 'oculto'
    if (mostrarRenovada.value) return 'renovada'
    const remMax = segundosRestantesMax.value
    if (remMax != null && remMax > 0 && remMax <= UMBRAL_AVISO_MAXIMO_SEG && !avisoMaximoDescartado.value) {
      return 'maximo'
    }
    const remExp = segundosRestantesExp.value
    if (remExp != null && remExp > 0 && remExp <= UMBRAL_AVISO_INACTIVIDAD_SEG) {
      return 'inactividad'
    }
    return 'oculto'
  })

  const tiempoFormateado = computed(() => {
    if (estadoToast.value === 'maximo') {
      return formatearMinutosSegundos(segundosRestantesMax.value ?? 0)
    }
    return formatearMinutosSegundos(segundosRestantesExp.value ?? 0)
  })

  const progresoPorcentaje = computed(() => {
    if (estadoToast.value === 'maximo') {
      const rem = segundosRestantesMax.value ?? 0
      return Math.max(0, Math.min(100, (rem / UMBRAL_AVISO_MAXIMO_SEG) * 100))
    }
    if (estadoToast.value === 'inactividad') {
      const rem = segundosRestantesExp.value ?? 0
      return Math.max(0, Math.min(100, (rem / UMBRAL_AVISO_INACTIVIDAD_SEG) * 100))
    }
    return 0
  })

  async function renovarAhora(): Promise<void> {
    await ejecutarRenovacion(true)
  }

  function descartarAvisoMaximo(): void {
    avisoMaximoDescartado.value = true
  }

  function cerrarSesionManual(): void {
    auth.logout('logout')
    reiniciarEstadoSesionAlumno()
    void router.replace({ name: 'login' })
  }

  onUnmounted(() => {
    /* singleton compartido, no detener timers mientras la app viva */
  })

  return {
    esFuncionario,
    estadoToast,
    tiempoFormateado,
    progresoPorcentaje,
    renovando,
    renovarAhora,
    descartarAvisoMaximo,
    cerrarSesionManual,
  }
}

export const useFuncionarioSession = useAlumnoSession
