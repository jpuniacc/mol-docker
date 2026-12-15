export type ClaveBorradorRematricula = {
  codcli: string
  anio: number
  semestre: number
}

export type DecisionBorrador = 'usar-servidor' | 'subir-sesion' | 'nada'

/** Señales de cierre/avance fuerte que un reset admin suele borrar del servidor. */
export type SenalesCierreBorrador = {
  firmaCompletada: boolean
  envioFirmaIniciado: boolean
  tienePagoMatricula: boolean
}

export function claveBorradorValida(
  codcli: string | null | undefined,
  anio: number | null,
  semestre: number | null,
): ClaveBorradorRematricula | null {
  const limpio = (codcli ?? '').trim()
  if (!limpio || limpio === '—' || anio == null || semestre == null) return null
  return { codcli: limpio, anio, semestre }
}

export function senalesCierreDesdePayload(payload: unknown): SenalesCierreBorrador {
  if (!payload || typeof payload !== 'object') {
    return { firmaCompletada: false, envioFirmaIniciado: false, tienePagoMatricula: false }
  }
  const p = payload as Record<string, unknown>
  return {
    firmaCompletada: p.firmaCompletada === true,
    envioFirmaIniciado: p.envioFirmaIniciado === true,
    tienePagoMatricula: p.pagoMatricula != null && typeof p.pagoMatricula === 'object',
  }
}

export function tieneCierreBorrador(s: SenalesCierreBorrador): boolean {
  return s.firmaCompletada || s.envioFirmaIniciado || s.tienePagoMatricula
}

/** Qué copia queda cuando la sesión y el servidor no coinciden. */
export function decidirBorrador(input: {
  sesionTieneAvance: boolean
  pendienteDeSubir: boolean
  sesionActualizadoEn: string | null
  servidorActualizadoEn: string | null
  /** Cierre en sesión (firma / envío / plan). Default false. */
  sesionTieneCierre?: boolean
  /** Cierre en servidor. Default false. */
  servidorTieneCierre?: boolean
}): DecisionBorrador {
  if (input.pendienteDeSubir && input.sesionTieneAvance) return 'subir-sesion'
  if (!input.servidorActualizadoEn) {
    return input.sesionTieneAvance ? 'subir-sesion' : 'nada'
  }
  if (!input.sesionTieneAvance) return 'usar-servidor'
  // Reset admin: servidor sin cierre y sesión huérfana (sin pendiente) → gana el servidor.
  const sesionCierre = input.sesionTieneCierre === true
  const servidorCierre = input.servidorTieneCierre === true
  if (!input.pendienteDeSubir && sesionCierre && !servidorCierre) {
    return 'usar-servidor'
  }
  const sesionMs = input.sesionActualizadoEn ? Date.parse(input.sesionActualizadoEn) : 0
  const servidorMs = Date.parse(input.servidorActualizadoEn)
  if (Number.isFinite(servidorMs) && servidorMs > sesionMs) return 'usar-servidor'
  return 'nada'
}
