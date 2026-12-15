import { defineStore } from 'pinia'

import { consultarMolBorrador, guardarMolBorrador } from '@/services/borradorRematriculaApi'
import {
  decidirBorrador,
  senalesCierreDesdePayload,
  tieneCierreBorrador,
  type ClaveBorradorRematricula,
} from '@/utils/borradorRematriculaSync'

import { useMatriculaFlujoPreflightStore } from '@/stores/datos_erp/matricula_flujo_preflight'
import { usePa08MtArancelSelMatriculaNetStore } from '@/stores/datos_erp/pa08_MT_ARANCEL_sel_MATRICULA_NET'
import { useSpAlumnoDeudaNetStore } from '@/stores/datos_erp/sp_alumno_deuda_net'
import { useSpListaDocpagMatriculaCajaArancelStore } from '@/stores/datos_erp/sp_lista_docpag_matricula_caja_arancel'
import { useSpListaDocpagMatriculaCajaMatriculaStore } from '@/stores/datos_erp/sp_lista_docpag_matricula_caja_matricula'
import type {
  MockConvenioDocumento,
  MockDiscapacidadRespuesta,
  MockPagoMatricula,
  MockVerificacionCae,
} from '@/stores/mockMatriculaContext'
import type { ContratoDescuentoLinea } from '@/types/contratoMatricula'
import type { LineaParaDocumentoDescuento } from '@/utils/documentosDescuentoContrato'
import type { MedioConcepto } from '@/utils/webpaySiguientePaso'
import type { WebpayPagoDetalle } from '@/utils/webpayPagoDetalle'

export type PlanCuentaWebpayPersistido = {
  contrato: string
  fechaInicio: string
  caja: number | null
  montoMatricula: number
  montoArancel: number
  descuentos: Array<{
    codben: string
    documento: string
    monto: number
    porc: number | null
    montoSolicitado: number | null
    concepto: 'matricula' | 'arancel'
  }>
}

const ALUMNO_CTX_STORAGE_KEY = 'rematricula-alumno-matricula'
const ESPERA_SUBIDA_MS = 400

let subidaTimer: ReturnType<typeof setTimeout> | null = null
let revisionSubida = 0

function cancelarSubidaProgramada(): void {
  if (subidaTimer) {
    clearTimeout(subidaTimer)
    subidaTimer = null
  }
  revisionSubida += 1
}

export type WebpayConceptoEstado = 'autorizada' | 'rechazada' | 'abortada'

type StoredAlumnoMatriculaContext = {
  tycAccepted: boolean
  discapacidad: MockDiscapacidadRespuesta | null
  verificacionCae: MockVerificacionCae | null
  formaPagoSeleccionada: 'webpay' | 'pagare' | 'toku' | null
  firmaCompletada: boolean
  conveniosDocumentos: Record<string, MockConvenioDocumento>
  pagoMatricula: MockPagoMatricula | null
  apoderadoConfirmado: boolean | null
  apoderadoBloqueo: boolean
  convenioCertificadoBloqueo: boolean
  estatalBloqueo: boolean
  promedioBloqueo: boolean
  contactoCorreoValidado: string | null
  contactoTelefonoValidado: string | null
  medioMatricula: MedioConcepto | null
  medioArancel: MedioConcepto | null
  webpayMatriculaEstado: WebpayConceptoEstado | null
  webpayArancelEstado: WebpayConceptoEstado | null
  webpayMatriculaDetalle: WebpayPagoDetalle | null
  webpayArancelDetalle: WebpayPagoDetalle | null
  webpayMontoMatricula: number | null
  numOperacionCuenta: string | null
  webpayMontoArancel: number | null
  valorMatriculaBruto: number | null
  valorArancelBruto: number | null
  descuentosContrato: ContratoDescuentoLinea[]
  lineasBeneficioGrabar: LineaParaDocumentoDescuento[]
  pasoAlcanzado: number
  envioFirmaIniciado: boolean
  cuentaWebpayGrabada: boolean
  planCuentaWebpay: PlanCuentaWebpayPersistido | null
  /** Monto CAE elegido por el alumno (CLP entero). */
  montoCaeSeleccionado: number | null
  /** true tras confirmar en el modal de selección CAE. */
  caeMontoConfirmado: boolean
}

function sanitizeConveniosDocumentos(v: unknown): Record<string, MockConvenioDocumento> {
  if (typeof v !== 'object' || v === null) return {}
  const out: Record<string, MockConvenioDocumento> = {}
  for (const [key, val] of Object.entries(v as Record<string, unknown>)) {
    if (
      typeof val === 'object' &&
      val !== null &&
      typeof (val as MockConvenioDocumento).storagePath === 'string' &&
      typeof (val as MockConvenioDocumento).nombreArchivo === 'string'
    ) {
      out[key] = {
        storagePath: (val as MockConvenioDocumento).storagePath,
        nombreArchivo: (val as MockConvenioDocumento).nombreArchivo,
      }
    }
  }
  return out
}

function isVerificacionCae(v: unknown): v is MockVerificacionCae {
  return (
    typeof v === 'object' &&
    v !== null &&
    (v as MockVerificacionCae).resultado !== undefined &&
    ((v as MockVerificacionCae).resultado === 'continua' ||
      (v as MockVerificacionCae).resultado === 'pendiente_resolucion')
  )
}

function isFormaPago(v: unknown): v is 'webpay' | 'pagare' | 'toku' {
  return v === 'webpay' || v === 'pagare' || v === 'toku'
}

function isMedioConcepto(v: unknown): v is MedioConcepto {
  return v === 'webpay' || v === 'pagare'
}

function isWebpayConceptoEstado(v: unknown): v is WebpayConceptoEstado {
  return v === 'autorizada' || v === 'rechazada' || v === 'abortada'
}

function numOperacionPersistido(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const t = v.trim()
  return /^\d+$/.test(t) ? t : null
}

function montoWebpayPersistido(v: unknown, opts?: { allowZero?: boolean }): number | null {
  if (typeof v !== 'number' || !Number.isInteger(v)) return null
  if (opts?.allowZero ? v < 0 : v <= 0) return null
  return v
}

function descuentosContratoPersistidos(v: unknown): ContratoDescuentoLinea[] {
  if (!Array.isArray(v)) return []
  const out: ContratoDescuentoLinea[] = []
  for (const item of v) {
    if (typeof item !== 'object' || item === null) continue
    const d = item as Partial<ContratoDescuentoLinea>
    if (d.concepto !== 'matricula' && d.concepto !== 'arancel') continue
    if (typeof d.monto !== 'number' || !Number.isFinite(d.monto)) continue
    out.push({
      concepto: d.concepto,
      documento: typeof d.documento === 'string' ? d.documento : '—',
      tipoDocumento: typeof d.tipoDocumento === 'string' ? d.tipoDocumento : '—',
      descripcion: typeof d.descripcion === 'string' ? d.descripcion : '—',
      detalle: typeof d.detalle === 'string' ? d.detalle : '—',
      monto: d.monto,
      vencimiento: typeof d.vencimiento === 'string' ? d.vencimiento : '—',
    })
  }
  return out
}

function lineasBeneficioGrabarPersistidas(v: unknown): LineaParaDocumentoDescuento[] {
  if (!Array.isArray(v)) return []
  const out: LineaParaDocumentoDescuento[] = []
  for (const item of v) {
    if (typeof item !== 'object' || item === null) continue
    const d = item as Partial<LineaParaDocumentoDescuento>
    if (d.concepto !== 'matricula' && d.concepto !== 'arancel') continue
    if (typeof d.monto !== 'number' || !Number.isFinite(d.monto)) continue
    out.push({
      concepto: d.concepto,
      flujo: typeof d.flujo === 'string' ? d.flujo : null,
      descripcion: typeof d.descripcion === 'string' ? d.descripcion : '—',
      monto: d.monto,
      codben: typeof d.codben === 'string' && d.codben.trim() ? d.codben.trim() : null,
      porc: typeof d.porc === 'number' && Number.isFinite(d.porc) ? d.porc : null,
      montoSolicitado:
        typeof d.montoSolicitado === 'number' && Number.isFinite(d.montoSolicitado)
          ? d.montoSolicitado
          : null,
    })
  }
  return out
}

function planCuentaWebpayPersistido(v: unknown): PlanCuentaWebpayPersistido | null {
  if (typeof v !== 'object' || v === null) return null
  const plan = v as Partial<PlanCuentaWebpayPersistido>
  const contrato = textoPersistido(plan.contrato)
  const fechaInicio = textoPersistido(plan.fechaInicio)
  if (!contrato || !fechaInicio || !/^\d{4}-\d{2}-\d{2}$/.test(fechaInicio)) return null
  if (
    typeof plan.montoMatricula !== 'number' ||
    !Number.isInteger(plan.montoMatricula) ||
    plan.montoMatricula < 0 ||
    typeof plan.montoArancel !== 'number' ||
    !Number.isInteger(plan.montoArancel) ||
    plan.montoArancel < 0
  ) {
    return null
  }
  if (!Array.isArray(plan.descuentos)) return null
  const descuentos: PlanCuentaWebpayPersistido['descuentos'] = []
  for (const item of plan.descuentos) {
    if (typeof item !== 'object' || item === null) return null
    if (item.concepto !== 'matricula' && item.concepto !== 'arancel') return null
    const codben = textoPersistido(item.codben)
    const documento = textoPersistido(item.documento)
    if (!codben || !documento || !/^\d+$/.test(codben) || !/^\d+$/.test(documento)) return null
    if (typeof item.monto !== 'number' || !Number.isFinite(item.monto) || item.monto <= 0) return null
    descuentos.push({
      codben,
      documento,
      monto: item.monto,
      porc: typeof item.porc === 'number' && Number.isFinite(item.porc) ? item.porc : null,
      montoSolicitado:
        typeof item.montoSolicitado === 'number' && Number.isFinite(item.montoSolicitado)
          ? item.montoSolicitado
          : null,
      concepto: item.concepto,
    })
  }
  const caja =
    typeof plan.caja === 'number' && Number.isInteger(plan.caja) && plan.caja > 0 ? plan.caja : null
  return {
    contrato,
    fechaInicio,
    caja,
    montoMatricula: plan.montoMatricula,
    montoArancel: plan.montoArancel,
    descuentos,
  }
}

function hasAnyProgressPayload(parsed: Partial<StoredAlumnoMatriculaContext>): boolean {
  return (
    parsed.tycAccepted === true ||
    parsed.discapacidad != null ||
    parsed.verificacionCae != null ||
    parsed.formaPagoSeleccionada != null ||
    parsed.firmaCompletada === true ||
    (parsed.conveniosDocumentos != null &&
      typeof parsed.conveniosDocumentos === 'object' &&
      Object.keys(parsed.conveniosDocumentos).length > 0) ||
    parsed.pagoMatricula != null ||
    parsed.apoderadoConfirmado != null ||
    parsed.apoderadoBloqueo === true ||
    parsed.convenioCertificadoBloqueo === true ||
    parsed.estatalBloqueo === true ||
    parsed.promedioBloqueo === true ||
    (typeof parsed.contactoCorreoValidado === 'string' &&
      parsed.contactoCorreoValidado.trim().length > 0) ||
    (typeof parsed.contactoTelefonoValidado === 'string' &&
      parsed.contactoTelefonoValidado.trim().length > 0) ||
    parsed.medioMatricula != null ||
    parsed.medioArancel != null ||
    parsed.webpayMatriculaEstado != null ||
    parsed.webpayArancelEstado != null ||
    (typeof parsed.pasoAlcanzado === 'number' && parsed.pasoAlcanzado > 1) ||
    parsed.envioFirmaIniciado === true ||
    parsed.cuentaWebpayGrabada === true ||
    parsed.planCuentaWebpay != null ||
    parsed.caeMontoConfirmado === true ||
    (typeof parsed.montoCaeSeleccionado === 'number' && parsed.montoCaeSeleccionado > 0)
  )
}

function textoDetalle(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const t = v.trim()
  return t.length > 0 ? t : null
}

function detalleWebpayPersistido(v: unknown): WebpayPagoDetalle | null {
  if (typeof v !== 'object' || v === null) return null
  const d = v as Partial<WebpayPagoDetalle>
  if (d.forma !== 'debito' && d.forma !== 'credito') return null
  if (typeof d.autorizacion !== 'string') return null
  const digitos = (d.ultimos4 ?? '').replace(/\D/g, '')
  const comun = {
    autorizacion: d.autorizacion.trim(),
    fecha: textoDetalle(d.fecha),
    hora: textoDetalle(d.hora),
    ultimos4: digitos.length >= 4 ? digitos.slice(-4) : null,
  }
  if (d.forma === 'debito') return { forma: 'debito', cuotas: null, ...comun }
  if (typeof d.cuotas !== 'number' || !Number.isInteger(d.cuotas) || d.cuotas < 1) return null
  return { forma: 'credito', cuotas: d.cuotas, ...comun }
}

function textoPersistido(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const t = v.trim()
  return t.length > 0 ? t : null
}

export const useMatriculaAlumnoContextStore = defineStore('matriculaAlumnoContext', {
  state: () => ({
    tycAccepted: false,
    discapacidad: null as MockDiscapacidadRespuesta | null,
    verificacionCae: null as MockVerificacionCae | null,
    formaPagoSeleccionada: null as 'webpay' | 'pagare' | 'toku' | null,
    firmaCompletada: false,
    conveniosDocumentos: {} as Record<string, MockConvenioDocumento>,
    pagoMatricula: null as MockPagoMatricula | null,
    apoderadoConfirmado: null as boolean | null,
    apoderadoBloqueo: false,
    convenioCertificadoBloqueo: false,
    estatalBloqueo: false,
    promedioBloqueo: false,
    contactoCorreoValidado: null as string | null,
    contactoTelefonoValidado: null as string | null,
    medioMatricula: null as MedioConcepto | null,
    medioArancel: null as MedioConcepto | null,
    webpayMatriculaEstado: null as WebpayConceptoEstado | null,
    webpayArancelEstado: null as WebpayConceptoEstado | null,
    webpayMatriculaDetalle: null as WebpayPagoDetalle | null,
    webpayArancelDetalle: null as WebpayPagoDetalle | null,
    webpayMontoMatricula: null as number | null,
    numOperacionCuenta: null as string | null,
    webpayMontoArancel: null as number | null,
    valorMatriculaBruto: null as number | null,
    valorArancelBruto: null as number | null,
    descuentosContrato: [] as ContratoDescuentoLinea[],
    lineasBeneficioGrabar: [] as LineaParaDocumentoDescuento[],
    pasoAlcanzado: 1,
    envioFirmaIniciado: false,
    cuentaWebpayGrabada: false,
    planCuentaWebpay: null as PlanCuentaWebpayPersistido | null,
    montoCaeSeleccionado: null as number | null,
    caeMontoConfirmado: false,
    borradorActualizadoEn: null as string | null,
    borradorPendienteDeSubir: false,
    claveBorrador: null as ClaveBorradorRematricula | null,
    /** true cuando terminó la última sync remota (éxito o fallo). */
    hidratacionBorradorLista: false,
  }),
  actions: {
    payloadActual(): StoredAlumnoMatriculaContext {
      return {
        tycAccepted: this.tycAccepted,
        discapacidad: this.discapacidad,
        verificacionCae: this.verificacionCae,
        formaPagoSeleccionada: this.formaPagoSeleccionada,
        firmaCompletada: this.firmaCompletada,
        conveniosDocumentos: this.conveniosDocumentos,
        pagoMatricula: this.pagoMatricula,
        apoderadoConfirmado: this.apoderadoConfirmado,
        apoderadoBloqueo: this.apoderadoBloqueo,
        convenioCertificadoBloqueo: this.convenioCertificadoBloqueo,
        estatalBloqueo: this.estatalBloqueo,
        promedioBloqueo: this.promedioBloqueo,
        contactoCorreoValidado: this.contactoCorreoValidado,
        contactoTelefonoValidado: this.contactoTelefonoValidado,
        medioMatricula: this.medioMatricula,
        medioArancel: this.medioArancel,
        webpayMatriculaEstado: this.webpayMatriculaEstado,
        webpayArancelEstado: this.webpayArancelEstado,
        webpayMatriculaDetalle: this.webpayMatriculaDetalle,
        webpayArancelDetalle: this.webpayArancelDetalle,
        webpayMontoMatricula: this.webpayMontoMatricula,
        numOperacionCuenta: this.numOperacionCuenta,
        webpayMontoArancel: this.webpayMontoArancel,
        valorMatriculaBruto: this.valorMatriculaBruto,
        valorArancelBruto: this.valorArancelBruto,
        descuentosContrato: this.descuentosContrato,
        lineasBeneficioGrabar: this.lineasBeneficioGrabar,
        pasoAlcanzado: this.pasoAlcanzado,
        envioFirmaIniciado: this.envioFirmaIniciado,
        cuentaWebpayGrabada: this.cuentaWebpayGrabada,
        planCuentaWebpay: this.planCuentaWebpay,
        montoCaeSeleccionado: this.montoCaeSeleccionado,
        caeMontoConfirmado: this.caeMontoConfirmado,
      }
    },

    escribirSesion() {
      sessionStorage.setItem(
        ALUMNO_CTX_STORAGE_KEY,
        JSON.stringify({
          ...this.payloadActual(),
          borradorActualizadoEn: this.borradorActualizadoEn,
          borradorPendienteDeSubir: this.borradorPendienteDeSubir,
        }),
      )
    },

    persistToSessionStorage() {
      this.borradorPendienteDeSubir = true
      this.escribirSesion()
      if (!this.claveBorrador) return
      if (subidaTimer) clearTimeout(subidaTimer)
      revisionSubida += 1
      const revision = revisionSubida
      subidaTimer = setTimeout(() => {
        subidaTimer = null
        void this.subirBorrador(revision)
      }, ESPERA_SUBIDA_MS)
    },

    async subirBorrador(revision: number) {
      const clave = this.claveBorrador
      if (!clave || revision !== revisionSubida) return
      const en = await guardarMolBorrador(clave, this.payloadActual())
      if (revision !== revisionSubida || !en) return
      this.borradorActualizadoEn = en
      this.borradorPendienteDeSubir = false
      this.escribirSesion()
    },

    async flushBorrador(): Promise<boolean> {
      cancelarSubidaProgramada()
      const clave = this.claveBorrador
      if (!clave) return false
      revisionSubida += 1
      const revision = revisionSubida
      const en = await guardarMolBorrador(clave, this.payloadActual())
      if (revision !== revisionSubida || !en) return false
      this.borradorActualizadoEn = en
      this.borradorPendienteDeSubir = false
      this.escribirSesion()
      return true
    },

    async sincronizarBorradorServidor(clave: ClaveBorradorRematricula): Promise<boolean> {
      this.hidratacionBorradorLista = false
      this.claveBorrador = clave
      let consulta: Awaited<ReturnType<typeof consultarMolBorrador>>
      try {
        consulta = await consultarMolBorrador(clave)
      } catch {
        this.hidratacionBorradorLista = true
        return false
      }
      if (!consulta.ok) {
        this.hidratacionBorradorLista = true
        return false
      }
      const remoto = consulta.remoto
      const payloadSesion = this.payloadActual()
      const decision = decidirBorrador({
        sesionTieneAvance: hasAnyProgressPayload(payloadSesion),
        pendienteDeSubir: this.borradorPendienteDeSubir,
        sesionActualizadoEn: this.borradorActualizadoEn,
        servidorActualizadoEn: remoto?.actualizadoEn ?? null,
        sesionTieneCierre: tieneCierreBorrador(senalesCierreDesdePayload(payloadSesion)),
        servidorTieneCierre: tieneCierreBorrador(
          senalesCierreDesdePayload(remoto?.payload ?? null),
        ),
      })
      if (decision === 'usar-servidor' && remoto) {
        this.aplicarCampos(remoto.payload)
        this.borradorActualizadoEn = remoto.actualizadoEn
        this.borradorPendienteDeSubir = false
        this.escribirSesion()
        this.hidratacionBorradorLista = true
        return true
      }
      if (decision === 'subir-sesion') {
        if (subidaTimer) clearTimeout(subidaTimer)
        revisionSubida += 1
        const revision = revisionSubida
        await this.subirBorrador(revision)
      }
      this.hidratacionBorradorLista = true
      return true
    },

    /** Aplica conciliación servidor (Webpay/TuFirma) sin crear cobros. */
    aplicarParcheRetencion(parche: {
      medioMatricula?: 'webpay'
      webpayMatriculaEstado?: 'autorizada'
      medioArancel?: 'webpay'
      webpayArancelEstado?: 'autorizada'
      firmaCompletada?: boolean
      envioFirmaIniciado?: false
      limpiarArancelWebpay?: true
    }) {
      if (parche.medioMatricula) this.medioMatricula = parche.medioMatricula
      if (parche.webpayMatriculaEstado) this.webpayMatriculaEstado = parche.webpayMatriculaEstado
      if (parche.medioArancel) this.medioArancel = parche.medioArancel
      if (parche.webpayArancelEstado) this.webpayArancelEstado = parche.webpayArancelEstado
      if (parche.limpiarArancelWebpay) {
        if (this.medioArancel === 'webpay' || this.webpayArancelEstado != null) {
          this.medioArancel = null
          this.webpayArancelEstado = null
          this.webpayArancelDetalle = null
        }
      }
      if (parche.firmaCompletada === true) this.firmaCompletada = true
      if (parche.firmaCompletada === false) this.firmaCompletada = false
      if (parche.envioFirmaIniciado === false) this.envioFirmaIniciado = false
      this.persistToSessionStorage()
    },

    aplicarCampos(entrada: object) {
        const parsed = entrada as Partial<StoredAlumnoMatriculaContext>
        this.tycAccepted = parsed.tycAccepted === true
        this.discapacidad =
          parsed.discapacidad && typeof parsed.discapacidad === 'object'
            ? parsed.discapacidad
            : null
        this.verificacionCae = isVerificacionCae(parsed.verificacionCae)
          ? parsed.verificacionCae
          : null
        this.formaPagoSeleccionada = isFormaPago(parsed.formaPagoSeleccionada)
          ? parsed.formaPagoSeleccionada
          : null
        this.firmaCompletada = parsed.firmaCompletada === true
        this.conveniosDocumentos = sanitizeConveniosDocumentos(parsed.conveniosDocumentos)
        this.pagoMatricula =
          parsed.pagoMatricula && typeof parsed.pagoMatricula === 'object'
            ? parsed.pagoMatricula
            : null
        this.apoderadoConfirmado =
          parsed.apoderadoConfirmado === true || parsed.apoderadoConfirmado === false
            ? parsed.apoderadoConfirmado
            : null
        this.apoderadoBloqueo = parsed.apoderadoBloqueo === true
        this.convenioCertificadoBloqueo = parsed.convenioCertificadoBloqueo === true
        this.estatalBloqueo = parsed.estatalBloqueo === true
        this.promedioBloqueo = parsed.promedioBloqueo === true
        this.contactoCorreoValidado = textoPersistido(parsed.contactoCorreoValidado)
        this.contactoTelefonoValidado = textoPersistido(parsed.contactoTelefonoValidado)
        this.medioMatricula = isMedioConcepto(parsed.medioMatricula) ? parsed.medioMatricula : null
        this.medioArancel = isMedioConcepto(parsed.medioArancel) ? parsed.medioArancel : null
        this.webpayMatriculaEstado = isWebpayConceptoEstado(parsed.webpayMatriculaEstado)
          ? parsed.webpayMatriculaEstado
          : null
        this.webpayArancelEstado = isWebpayConceptoEstado(parsed.webpayArancelEstado)
          ? parsed.webpayArancelEstado
          : null
        this.webpayMatriculaDetalle =
          this.webpayMatriculaEstado === 'autorizada'
            ? detalleWebpayPersistido(parsed.webpayMatriculaDetalle)
            : null
        this.webpayArancelDetalle =
          this.webpayArancelEstado === 'autorizada'
            ? detalleWebpayPersistido(parsed.webpayArancelDetalle)
            : null
        this.webpayMontoMatricula = montoWebpayPersistido(parsed.webpayMontoMatricula, {
          allowZero: true,
        })
        this.numOperacionCuenta = numOperacionPersistido(parsed.numOperacionCuenta)
        this.webpayMontoArancel = montoWebpayPersistido(parsed.webpayMontoArancel, {
          allowZero: true,
        })
        this.valorMatriculaBruto = montoWebpayPersistido(parsed.valorMatriculaBruto)
        this.valorArancelBruto = montoWebpayPersistido(parsed.valorArancelBruto)
        this.descuentosContrato = descuentosContratoPersistidos(parsed.descuentosContrato)
        this.lineasBeneficioGrabar = lineasBeneficioGrabarPersistidas(parsed.lineasBeneficioGrabar)
        this.pasoAlcanzado =
          typeof parsed.pasoAlcanzado === 'number' &&
          parsed.pasoAlcanzado >= 1 &&
          parsed.pasoAlcanzado <= 4
            ? Math.trunc(parsed.pasoAlcanzado)
            : 1
        this.envioFirmaIniciado = parsed.envioFirmaIniciado === true
        this.cuentaWebpayGrabada = parsed.cuentaWebpayGrabada === true
        this.planCuentaWebpay = planCuentaWebpayPersistido(parsed.planCuentaWebpay)
        this.montoCaeSeleccionado = montoWebpayPersistido(parsed.montoCaeSeleccionado)
        this.caeMontoConfirmado = parsed.caeMontoConfirmado === true
    },

    hydrateFromSessionStorage() {
      try {
        const raw = sessionStorage.getItem(ALUMNO_CTX_STORAGE_KEY)
        if (!raw) return
        const parsed = JSON.parse(raw) as Partial<StoredAlumnoMatriculaContext> & {
          borradorActualizadoEn?: unknown
          borradorPendienteDeSubir?: unknown
        }
        if (!hasAnyProgressPayload(parsed)) {
          sessionStorage.removeItem(ALUMNO_CTX_STORAGE_KEY)
          return
        }
        this.aplicarCampos(parsed)
        this.borradorActualizadoEn =
          typeof parsed.borradorActualizadoEn === 'string' ? parsed.borradorActualizadoEn : null
        this.borradorPendienteDeSubir = parsed.borradorPendienteDeSubir === true
      } catch {
        sessionStorage.removeItem(ALUMNO_CTX_STORAGE_KEY)
      }
    },

    clearSessionStorage() {
      sessionStorage.removeItem(ALUMNO_CTX_STORAGE_KEY)
    },

    resetStoresErp() {
      usePa08MtArancelSelMatriculaNetStore().reset()
      useSpListaDocpagMatriculaCajaMatriculaStore().reset()
      useSpListaDocpagMatriculaCajaArancelStore().reset()
      useSpAlumnoDeudaNetStore().reset()
      useMatriculaFlujoPreflightStore().reset()
    },

    resetFlujo() {
      cancelarSubidaProgramada()
      this.claveBorrador = null
      this.borradorActualizadoEn = null
      this.borradorPendienteDeSubir = false
      this.hidratacionBorradorLista = false
      this.tycAccepted = false
      this.discapacidad = null
      this.verificacionCae = null
      this.formaPagoSeleccionada = null
      this.firmaCompletada = false
      this.conveniosDocumentos = {}
      this.pagoMatricula = null
      this.apoderadoConfirmado = null
      this.apoderadoBloqueo = false
      this.convenioCertificadoBloqueo = false
      this.estatalBloqueo = false
      this.promedioBloqueo = false
      this.contactoCorreoValidado = null
      this.contactoTelefonoValidado = null
      this.medioMatricula = null
      this.medioArancel = null
      this.webpayMatriculaEstado = null
      this.webpayArancelEstado = null
      this.webpayMatriculaDetalle = null
      this.webpayArancelDetalle = null
      this.webpayMontoMatricula = null
      this.numOperacionCuenta = null
      this.webpayMontoArancel = null
      this.valorMatriculaBruto = null
      this.valorArancelBruto = null
      this.descuentosContrato = []
      this.lineasBeneficioGrabar = []
      this.pasoAlcanzado = 1
      this.envioFirmaIniciado = false
      this.cuentaWebpayGrabada = false
      this.planCuentaWebpay = null
      this.montoCaeSeleccionado = null
      this.caeMontoConfirmado = false
      this.resetStoresErp()
      this.clearSessionStorage()
    },

    setMontoCaeSeleccionado(monto: number | null, confirmado = true) {
      this.montoCaeSeleccionado = montoWebpayPersistido(monto)
      this.caeMontoConfirmado = confirmado && this.montoCaeSeleccionado != null
      this.persistToSessionStorage()
    },

    marcarPasoAlcanzado(paso: number) {
      const n = Math.min(4, Math.max(1, Math.trunc(paso)))
      if (n <= this.pasoAlcanzado) return
      this.pasoAlcanzado = n
      this.persistToSessionStorage()
    },

    marcarEnvioFirmaIniciado() {
      if (this.envioFirmaIniciado) return
      this.envioFirmaIniciado = true
      this.persistToSessionStorage()
    },

    acceptTyc() {
      this.tycAccepted = true
      this.persistToSessionStorage()
    },

    rejectTyc() {
      this.tycAccepted = false
      this.persistToSessionStorage()
    },

    setDiscapacidad(resp: MockDiscapacidadRespuesta) {
      this.discapacidad = resp
      this.persistToSessionStorage()
    },

    setVerificacionCae(resp: MockVerificacionCae) {
      this.verificacionCae = resp
      this.persistToSessionStorage()
    },

    setFormaPago(medio: 'webpay' | 'pagare' | 'toku') {
      this.formaPagoSeleccionada = medio
      this.persistToSessionStorage()
    },

    setPagoMatricula(pago: MockPagoMatricula) {
      this.pagoMatricula = pago
      this.persistToSessionStorage()
    },

    clearPagoMatricula() {
      this.pagoMatricula = null
      this.persistToSessionStorage()
    },

    setFirmaCompletada(ok: boolean) {
      this.firmaCompletada = ok
      this.persistToSessionStorage()
    },

    setConvenioDocumento(convenioId: string, doc: MockConvenioDocumento) {
      this.conveniosDocumentos = {
        ...this.conveniosDocumentos,
        [convenioId]: doc,
      }
      this.persistToSessionStorage()
    },

    removeConvenioDocumento(convenioId: string) {
      if (!(convenioId in this.conveniosDocumentos)) return
      const { [convenioId]: _omitido, ...resto } = this.conveniosDocumentos
      void _omitido
      this.conveniosDocumentos = resto
      this.persistToSessionStorage()
    },

    confirmarApoderadoOk() {
      this.apoderadoConfirmado = true
      this.apoderadoBloqueo = false
      this.persistToSessionStorage()
    },

    /**
     * Propio sostenedor no pasa por apoderado; un bloqueo viejo del borrador
     * no debe impedir avanzar a forma de pago.
     */
    limpiarApoderadoBloqueoPorNoAplica() {
      if (!this.apoderadoBloqueo && this.apoderadoConfirmado !== false) return
      this.apoderadoBloqueo = false
      if (this.apoderadoConfirmado === false) this.apoderadoConfirmado = null
      this.persistToSessionStorage()
    },

    marcarApoderadoDesactualizado() {
      this.apoderadoConfirmado = false
      this.apoderadoBloqueo = true
      this.persistToSessionStorage()
    },

    setConvenioCertificadoBloqueo(bloqueado: boolean) {
      this.convenioCertificadoBloqueo = bloqueado
      this.persistToSessionStorage()
    },

    setEstatalBloqueo(bloqueado: boolean) {
      this.estatalBloqueo = bloqueado
      this.persistToSessionStorage()
    },

    setPromedioBloqueo(bloqueado: boolean) {
      this.promedioBloqueo = bloqueado
      this.persistToSessionStorage()
    },

    marcarCorreoValidado(correo: string) {
      const t = correo.trim()
      this.contactoCorreoValidado = t.length > 0 ? t : null
      this.persistToSessionStorage()
    },

    limpiarCorreoValidado() {
      if (this.contactoCorreoValidado == null) return
      this.contactoCorreoValidado = null
      this.persistToSessionStorage()
    },

    marcarTelefonoValidado(digitos: string) {
      const d = digitos.replace(/\D/g, '')
      this.contactoTelefonoValidado = d.length > 0 ? d : null
      this.persistToSessionStorage()
    },

    limpiarTelefonoValidado() {
      if (this.contactoTelefonoValidado == null) return
      this.contactoTelefonoValidado = null
      this.persistToSessionStorage()
    },

    setMedioMatricula(medio: MedioConcepto | null) {
      this.medioMatricula = medio
      if (medio !== 'webpay') this.olvidarCuentaWebpayGrabada()
      this.persistToSessionStorage()
    },

    setMedioArancel(medio: MedioConcepto | null) {
      this.medioArancel = medio
      if (medio !== 'webpay') this.olvidarCuentaWebpayGrabada()
      this.persistToSessionStorage()
    },

    setWebpayMatriculaEstado(estado: WebpayConceptoEstado | null) {
      this.webpayMatriculaEstado = estado
      if (estado !== 'autorizada') {
        this.webpayMatriculaDetalle = null
        this.olvidarCuentaWebpayGrabada()
      }
      this.persistToSessionStorage()
    },

    setWebpayArancelEstado(estado: WebpayConceptoEstado | null) {
      this.webpayArancelEstado = estado
      if (estado !== 'autorizada') {
        this.webpayArancelDetalle = null
        this.olvidarCuentaWebpayGrabada()
      }
      this.persistToSessionStorage()
    },

    setWebpayMatriculaDetalle(detalle: WebpayPagoDetalle | null) {
      this.webpayMatriculaDetalle = detalle
      this.persistToSessionStorage()
    },

    setWebpayArancelDetalle(detalle: WebpayPagoDetalle | null) {
      this.webpayArancelDetalle = detalle
      this.persistToSessionStorage()
    },

    setWebpayMontoMatricula(monto: number | null) {
      // Reintegro: matrícula neta $0 debe persistir como 0 (no null).
      this.webpayMontoMatricula = montoWebpayPersistido(monto, { allowZero: true })
      this.persistToSessionStorage()
    },

    setNumOperacionCuenta(valor: string | null) {
      this.numOperacionCuenta = numOperacionPersistido(valor)
      this.persistToSessionStorage()
    },

    setWebpayMontoArancel(monto: number | null) {
      this.webpayMontoArancel = montoWebpayPersistido(monto, { allowZero: true })
      this.persistToSessionStorage()
    },

    /** Guarda el bruto del ERP y las líneas de beneficio para el contrato tras el redirect de Transbank. */
    setDatosContratoWebpay(datos: {
      valorMatriculaBruto: number | null
      valorArancelBruto: number | null
      descuentosContrato: ContratoDescuentoLinea[]
    }) {
      this.valorMatriculaBruto = montoWebpayPersistido(datos.valorMatriculaBruto)
      this.valorArancelBruto = montoWebpayPersistido(datos.valorArancelBruto)
      this.descuentosContrato = descuentosContratoPersistidos(datos.descuentosContrato)
      this.persistToSessionStorage()
    },

    /** Beneficios con CODBEN y sin folio, para grabarlos en la cuenta tras el pago Webpay. */
    setLineasBeneficioGrabar(lineas: LineaParaDocumentoDescuento[]) {
      this.lineasBeneficioGrabar = lineasBeneficioGrabarPersistidas(lineas)
      this.persistToSessionStorage()
    },

    guardarPlanCuentaWebpay(plan: PlanCuentaWebpayPersistido) {
      const persistido = planCuentaWebpayPersistido(plan)
      if (!persistido) return
      this.planCuentaWebpay = persistido
      // Reintegro: el plan trae $0; no dejar webpayMontoMatricula en null (rompe el grabado post-firma).
      if (persistido.montoMatricula === 0) {
        this.webpayMontoMatricula = 0
      }
      this.persistToSessionStorage()
    },

    marcarCuentaWebpayGrabada() {
      this.cuentaWebpayGrabada = true
      this.persistToSessionStorage()
    },

    olvidarCuentaWebpayGrabada() {
      this.cuentaWebpayGrabada = false
      this.planCuentaWebpay = null
    },
  },
})
