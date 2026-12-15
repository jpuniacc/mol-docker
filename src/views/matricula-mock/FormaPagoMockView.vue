<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import { toast } from 'vue-sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogScrollContent,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import ConvenioVigenteUpload from '@/components/rematricula/ConvenioVigenteUpload.vue'
import TextoPortalSolicitudes from '@/components/rematricula/TextoPortalSolicitudes.vue'
import { MSG_DEUDA_PENDIENTE } from '@/constants/carteraOficial'
import { useMockAlumnoFuente } from '@/composables/useMockAlumnoFuente'
import { Check, CreditCard, FileText } from 'lucide-vue-next'
import { rutSinDv } from '@/services/alumnoDeudaNetApi'
import { crearWebpay, redirigirAWebpay } from '@/services/webpayPlusApi'
import { useMatriculaAlumnoContextStore } from '@/stores/matriculaAlumnoContext'
import { siguientePaso } from '@/utils/webpaySiguientePaso'
import { abrirCasoRematricula, consultarCasosAlumno } from '@/services/casoRematriculaApi'
import {
  consultarCarteraBeneficios,
  PERIODO_CARTERA_BENEFICIOS,
} from '@/services/carteraBeneficiosApi'
import { detectarConveniosAlumno } from '@/services/convenioAlumno'
import { fetchBeneficioPeriodo } from '@/services/fetchBeneficioPeriodo'
import { fmtMontoClp, fetchPlanPagosMvByCodcli } from '@/services/fetchPlanPagosMv'
import { contextoMolAuditoria, type ContextoMolAuditoriaOpciones } from '@/services/molAuditContext'
import { refreshEstadoCaeAlumnoFromErp } from '@/services/estadoCaeAlumnosSyncApi'
import { ejecutarVerificacionCae } from '@/services/verificacionCae'
import {
  consultarResolucionBecaEstatal,
  reservarDescuentoMatricula,
} from '@/services/reservaDescuentoMatricula'
import { esperaDesdeConsolidado, requiereVerificacionCae } from '@/utils/esperaConsolidado'
import MatriculaAlumnoVerificacionEstatalStep from '@/views/matricula-alumno/MatriculaAlumnoVerificacionEstatalStep.vue'
import { registrarFormaPagoAudit } from '@/services/formaPagoAuditLog'
import {
  beneficioSeleccionable,
  etiquetaNoAplica,
  flagsConsolidado,
  itemsBeneficioDesdeCartera,
  montoUplusTrasCatalogo,
  type BeneficioExcelUiItem,
  type CarteraBeneficioRow,
  type CatalogoBeneficioAplica,
} from '@/utils/carteraBeneficiosUi'
import type { MnpMvBeneficioPeriodoRow } from '@/types/supabase'
import {
  casoCertificadoConvenio,
  evaluarGateMatriculaConvenios,
  planDocumentosConvenioDesdeCasos,
} from '@/utils/convenioCertificadoGate'
import { periodoCatalogoLabel } from '@/utils/periodoCatalogo'
import { rutNorm } from '@/utils/rutNorm'
import { useConvenioInstitucionalStore } from '@/stores/convenioInstitucional'
import { useMatriculaFlujoPreflightStore } from '@/stores/datos_erp/matricula_flujo_preflight'
import { usePa08MtArancelSelMatriculaNetStore } from '@/stores/datos_erp/pa08_MT_ARANCEL_sel_MATRICULA_NET'
import { useSpAlumnoDeudaNetStore } from '@/stores/datos_erp/sp_alumno_deuda_net'
import { useSpListaDocpagMatriculaCajaArancelStore } from '@/stores/datos_erp/sp_lista_docpag_matricula_caja_arancel'
import { useSpListaDocpagMatriculaCajaMatriculaStore } from '@/stores/datos_erp/sp_lista_docpag_matricula_caja_matricula'
import { useErpSpAmbienteStore } from '@/stores/erpSpAmbiente'
import {
  useMockMatriculaContextStore,
  type MockConvenioDocumento,
  type MockCuotaPagareDetalle,
  type MockPagoMatricula,
} from '@/stores/mockMatriculaContext'
import { usePeriodoActivoStore } from '@/stores/periodoActivo'
import {
  buildPagareCuotasDraft,
  incrementPeek,
  type CuotaPagareDraftRow,
} from '@/utils/pagareCuotasDraft'
import { fechaInicioPagarePeriodo } from '@/utils/pagareFechaInicio'
import MatriculaMockVerificacionCaeStep from '@/views/matricula-mock/MatriculaMockVerificacionCaeStep.vue'
import type { MnpCasoRematriculaRow, PlanPagosMvRow } from '@/types/supabase'

const route = useRoute()
const router = useRouter()
const mockCtx = useMockMatriculaContextStore()
const alumnoCtx = useMatriculaAlumnoContextStore()
const periodoActivo = usePeriodoActivoStore()
const erpSpAmbiente = useErpSpAmbienteStore()
const { label: periodoActivoLabel } = storeToRefs(periodoActivo)
const { badgeText: erpSpBadgeText, isTest: erpSpIsTest } = storeToRefs(erpSpAmbiente)
const { pagoMatricula } = storeToRefs(mockCtx)
const fuente = useMockAlumnoFuente()
const { nombreMostrado, codcliMostrado, rutMostrado } = fuente
const convenioStore = useConvenioInstitucionalStore()
const arancelSp = usePa08MtArancelSelMatriculaNetStore()
const docpagMatricula = useSpListaDocpagMatriculaCajaMatriculaStore()
const docpagArancel = useSpListaDocpagMatriculaCajaArancelStore()
const deudaNet = useSpAlumnoDeudaNetStore()
const preflight = useMatriculaFlujoPreflightStore()
const { loading: cargandoArancelSp, error: errorArancelSp, paramsUsados: paramsUsadosSp } =
  storeToRefs(arancelSp)
const { docs: docsPagoMatricula } = storeToRefs(docpagMatricula)
const { docs: docsPagoArancel } = storeToRefs(docpagArancel)
const { loading: cargandoDeuda, tieneDeuda, deudaValor } = storeToRefs(deudaNet)
const {
  corrpagnumPreview,
  correlativoPreview,
  contratoPreview,
  loading: cargandoPreflight,
} = storeToRefs(preflight)

const deudaModalOpen = ref(false)
const pagoMatriculaDialogOpen = ref(false)
/** 'selector' | 'pagare' */
const pagoMatriculaPaso = ref<'selector' | 'pagare'>('selector')
type MedioPagoConcepto = 'pagare' | 'webpay'
const medioPagoMatricula = ref<MedioPagoConcepto | null>(null)
const medioPagoArancel = ref<MedioPagoConcepto | null>(null)
const creandoWebpay = ref(false)
const pagareDiaVencimiento = ref<string>('5')
const pagareTotalCuotas = ref<'10' | '12'>('10')
const pagareFechaInicio = ref('')
const abriendoPagoMatricula = ref(false)

function totalCuotasActual(): 10 | 12 {
  return pagareTotalCuotas.value === '12' ? 12 : 10
}

const puedeContinuarSelectorMedios = computed(
  () => medioPagoMatricula.value != null && medioPagoArancel.value != null,
)

function clasesBotonMedio(activo: boolean): string {
  const base =
    'flex w-full cursor-pointer items-center gap-3 rounded-lg border bg-white px-3 py-3 text-left shadow-sm transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-uniacc-orange'
  return activo
    ? `${base} border-uniacc-orange ring-1 ring-uniacc-orange/40 hover:bg-uniacc-orange/5`
    : `${base} border-zinc-200 hover:border-zinc-300 hover:bg-zinc-50`
}

function hoyIsoLocal(d = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function diaVencimientoActual(): 5 | 15 | 25 {
  const n = Number(pagareDiaVencimiento.value)
  if (n === 15 || n === 25) return n
  return 5
}

function sincronizarFechaInicioConDiaVencimiento() {
  pagareFechaInicio.value = fechaInicioPagarePeriodo({
    dia: diaVencimientoActual(),
    anioPeriodo: periodoActivo.anio,
    semestrePeriodo: periodoActivo.semestre,
  })
  invalidarCuotasGeneradas()
}

watch(pagareDiaVencimiento, () => {
  sincronizarFechaInicioConDiaVencimiento()
})

watch(pagareFechaInicio, () => {
  invalidarCuotasGeneradas()
})

watch(pagareTotalCuotas, () => {
  invalidarCuotasGeneradas()
})


type CuotaPagarePreview = CuotaPagareDraftRow

const pagareCuotasPreview = ref<CuotaPagarePreview[]>([])

const pagareCuotasMat = computed(() =>
  pagareCuotasPreview.value.filter((r) => r.items === 'MATRICULA'),
)
const pagareCuotasAra = computed(() =>
  pagareCuotasPreview.value.filter((r) => r.items === 'ARANCEL'),
)

function invalidarCuotasGeneradas() {
  if (pagareCuotasPreview.value.length > 0) {
    pagareCuotasPreview.value = []
  }
}

function codCarrParaPreflight(): string {
  const desdePlan = (plan.value?.cod_carrera ?? '').trim()
  if (desdePlan) return desdePlan
  return (paramsUsadosSp.value?.codCarr ?? '').trim()
}

async function asegurarPreflightPagare(force = false): Promise<boolean> {
  const rut = rutMostrado.value
  if (!rut || rut === '—') {
    toast.error('Sin RUT para consultar correlativos ERP')
    return false
  }
  const codCarr = codCarrParaPreflight()
  if (!codCarr) {
    toast.error('Sin código de carrera para preflight ERP')
    return false
  }
  if (!force && corrpagnumPreview.value) return true

  const ok = await preflight.fetchFromErp({
    rutCompleto: rut,
    codCarr,
    ano: periodoActivo.anio,
    periodo: periodoActivo.semestre,
  })
  console.log('[forma-pago] gate preflight antes de pagar matrícula y arancel', {
    ok: preflight.ok,
    steps: preflight.steps,
    error: preflight.error,
  })
  if (!ok || !corrpagnumPreview.value) {
    toast.error(preflight.error || 'No se pudo obtener CORRPAGNUM del preflight ERP')
    return false
  }
  return true
}

async function generarCuotasPagare() {
  const fecha = pagareFechaInicio.value
  const dia = diaVencimientoActual()
  const hoy = hoyIsoLocal()
  if (!fecha || fecha < hoy) {
    toast.error('Fecha de inicio inválida')
    sincronizarFechaInicioConDiaVencimiento()
    return
  }
  if (Number(fecha.slice(8, 10)) !== dia) {
    toast.error(`La fecha de inicio debe caer el día ${dia}`)
    sincronizarFechaInicioConDiaVencimiento()
    return
  }

  const peeksOk = await asegurarPreflightPagare()
  if (!peeksOk) return

  const corrpag = (corrpagnumPreview.value ?? '').trim()
  if (!/^\d+$/.test(corrpag)) {
    toast.error('Falta peek CORRPAGNUM del preflight')
    return
  }

  let corrpagAra: string
  try {
    corrpagAra = incrementPeek(corrpag, 1)
  } catch {
    toast.error('Peek CORRPAGNUM no numérico')
    return
  }

  const result = buildPagareCuotasDraft({
    fechaInicio: fecha,
    dia,
    montoMat: montoNetoMatricula(),
    montoAra: montoNetoArancel(),
    corrpagMat: corrpag,
    corrpagAra,
    n: totalCuotasActual(),
  })
  if (!result.ok) {
    toast.error(result.error)
    return
  }

  pagareCuotasPreview.value = result.rows
  console.log('[forma-pago] cuotas pagaré generadas (correlativo peek / no consumido)', {
    corrpagMat: corrpag,
    corrpagAra,
    n: totalCuotasActual(),
    rows: result.rows,
  })
  toast.success('Cuotas generadas (correlativo preview ERP)')
}

const resumenPagoMatricula = computed(() => {
  const p = pagoMatricula.value
  if (!p) return null
  if (p.medio === 'pagare') {
    return `Pagaré · ${p.cuotas} cuotas · día ${p.diaVencimiento} · desde ${p.fechaInicio}`
  }
  return `${p.nombre} (simulado)`
})

/** Badge ERP SP: prioriza echo del API; si no, flag del mantenedor. */
const erpSpBadge = computed(() => {
  const amb = paramsUsadosSp.value?.ambiente
  if (amb === 'test') return 'ERP SP: TEST'
  if (amb === 'prod') return 'ERP SP: PROD'
  return erpSpBadgeText.value
})
const erpSpBadgeEsTest = computed(() => {
  const amb = paramsUsadosSp.value?.ambiente
  if (amb === 'test') return true
  if (amb === 'prod') return false
  return erpSpIsTest.value
})

/** Params que se envían / se enviaron al SP (para depuración en pantalla). */
const paramsErpPantalla = computed(() => {
  const usados = paramsUsadosSp.value
  if (usados) {
    return [
      { sp: '@CODCARR', valor: usados.codCarr, origen: 'cod_carrera' },
      { sp: '@ANO', valor: String(usados.ano), origen: 'anio_matricula' },
      { sp: '@ANOINI', valor: String(usados.anoIni), origen: 'ano_ingreso' },
      {
        sp: '@PERIODOINGRESO',
        valor: String(usados.periodoIngreso),
        origen: 'periodo_ingreso',
      },
      {
        sp: '@FECMOD',
        valor: usados.fecMod ?? '—',
        origen: "servidor (YYYY-MM-DDTHH:mm:ss)",
      },
      { sp: '@PERIODO', valor: String(usados.periodo), origen: 'periodo_matricula' },
      { sp: '@CATALUMNO', valor: usados.catAlumno, origen: 'categoria_alumno' },
      { sp: '@JORNADA', valor: usados.jornada, origen: 'jornada_carrera' },
    ]
  }
  const p = plan.value
  if (!p) return []
  return [
    { sp: '@CODCARR', valor: (p.cod_carrera ?? '—').trim() || '—', origen: 'cod_carrera' },
    {
      sp: '@ANO',
      valor: p.anio_matricula != null ? String(p.anio_matricula) : '—',
      origen: 'anio_matricula',
    },
    {
      sp: '@ANOINI',
      valor: p.ano_ingreso != null ? String(p.ano_ingreso) : '—',
      origen: 'ano_ingreso',
    },
    {
      sp: '@PERIODOINGRESO',
      valor: p.periodo_ingreso != null ? String(p.periodo_ingreso) : '—',
      origen: 'periodo_ingreso',
    },
    { sp: '@FECMOD', valor: '(lo define la API)', origen: 'servidor' },
    {
      sp: '@PERIODO',
      valor: p.periodo_matricula != null ? String(p.periodo_matricula) : '—',
      origen: 'periodo_matricula',
    },
    {
      sp: '@CATALUMNO',
      valor: p.categoria_alumno != null ? String(p.categoria_alumno) : '—',
      origen: 'categoria_alumno',
    },
    {
      sp: '@JORNADA',
      valor: (p.jornada_carrera ?? '—').trim().toUpperCase() || '—',
      origen: 'jornada_carrera',
    },
  ]
})

type SubPaso = 'verificacion-cae' | 'verificacion-estatal' | 'becas' | 'pago'
const subPaso = ref<SubPaso>('becas')

const fmt = fmtMontoClp

/** YYYY-MM-DD → DD/MM/YYYY para la grilla. */
function fmtFechaCuota(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return iso
  return `${m[3]}/${m[2]}/${m[1]}`
}

const textoFechaInicio = computed(() =>
  pagareFechaInicio.value ? fmtFechaCuota(pagareFechaInicio.value) : '—',
)
const plan = computed(() => mockCtx.selectedPlanPagos)

const verificandoCae = ref(false)
const reintentandoCae = ref(false)
const cargandoBeneficiosCae = ref(false)
const reintentandoEstatal = ref(false)

const carteraBeneficiosRow = ref<CarteraBeneficioRow | null>(null)
const esperaConsolidado = computed(() =>
  esperaDesdeConsolidado(carteraBeneficiosRow.value?.consolidado),
)
const requiereCae = computed(() =>
  requiereVerificacionCae(carteraBeneficiosRow.value?.consolidado),
)
const nombresBecaEstatal = computed(() => {
  const texto = esperaConsolidado.value.textoMinisterial
  return texto ? [texto] : []
})
const cargandoCarteraBeneficios = ref(false)
const errorCarteraBeneficios = ref<string | null>(null)

const catalogoPeriodo = ref<MnpMvBeneficioPeriodoRow[]>([])

const catalogoAplica = computed((): CatalogoBeneficioAplica[] =>
  catalogoPeriodo.value.map((c) => ({
    codigo_beneficio: c.codigo_beneficio,
    flujo: c.flujo,
    aplica: c.aplica,
  })),
)

const beneficios = computed((): BeneficioExcelUiItem[] =>
  itemsBeneficioDesdeCartera(carteraBeneficiosRow.value, catalogoAplica.value),
)

const flagsConsolidadoUi = computed(() =>
  flagsConsolidado(carteraBeneficiosRow.value?.consolidado ?? null),
)

const periodoBeneficioLabel = computed(
  () => carteraBeneficiosRow.value?.periodo ?? PERIODO_CARTERA_BENEFICIOS,
)

const beneficiosSeleccionados = ref<Record<number, boolean>>({})

function pickCampoAlumno(val: string): string | null {
  const t = val.trim()
  if (!t || t === '—') return null
  return t
}

const codigosNoAplican = computed(() => {
  const set = new Set<string>()
  for (const c of catalogoAplica.value) {
    if (!c.aplica) set.add(c.codigo_beneficio.trim())
  }
  return set
})

const conveniosDetectados = computed(() =>
  detectarConveniosAlumno(plan.value, convenioStore.rows).filter(
    (m) => !codigosNoAplican.value.has((m.convenio.codigo_beneficio ?? '').trim()),
  ),
)

const conveniosVigentes = computed(() =>
  conveniosDetectados.value.filter((m) => m.esVigente),
)

const casosConvenio = ref<MnpCasoRematriculaRow[]>([])

const gateConvenioMatricula = computed(() =>
  evaluarGateMatriculaConvenios({
    vigentes: conveniosVigentes.value.map((m) => ({
      id: m.convenio.id,
      codigoBeneficio: m.convenio.codigo_beneficio,
    })),
    casos: casosConvenio.value,
    docsByConvenioId: mockCtx.conveniosDocumentos,
  }),
)

function estadoUiConvenio(convenioId: string): MnpCasoRematriculaRow['estado'] | null {
  const match = conveniosVigentes.value.find((m) => m.convenio.id === convenioId)
  if (!match) return null
  const doc = mockCtx.conveniosDocumentos[convenioId]
  return (
    casoCertificadoConvenio(
      casosConvenio.value,
      { id: match.convenio.id, codigoBeneficio: match.convenio.codigo_beneficio },
      doc?.storagePath,
    )?.estado ?? null
  )
}

const estadoPorConvenioId = computed(() => {
  const out: Record<string, MnpCasoRematriculaRow['estado'] | null> = {}
  for (const m of conveniosDetectados.value) {
    out[m.convenio.id] = estadoUiConvenio(m.convenio.id)
  }
  return out
})

const motivoPorConvenioId = computed(() => {
  const out: Record<string, string | null> = {}
  for (const m of conveniosDetectados.value) {
    const doc = mockCtx.conveniosDocumentos[m.convenio.id]
    out[m.convenio.id] =
      casoCertificadoConvenio(
        casosConvenio.value,
        { id: m.convenio.id, codigoBeneficio: m.convenio.codigo_beneficio },
        doc?.storagePath,
      )?.motivo ?? null
  }
  return out
})

const contextoConvenio = computed<ContextoMolAuditoriaOpciones>(() => ({
  rutAlumno: pickCampoAlumno(fuente.rutMostrado.value),
  codcli: pickCampoAlumno(fuente.codcliMostrado.value),
  nombreAlumno: pickCampoAlumno(fuente.nombreMostrado.value),
  anioPeriodo: periodoActivo.anio,
  semestrePeriodo: periodoActivo.semestre,
  esMock: mockCtx.tieneAlumnoSeleccionado,
}))

async function refrescarCasosConvenio(): Promise<void> {
  const ctx = contextoConvenio.value
  const anio = ctx.anioPeriodo
  const sem = ctx.semestrePeriodo
  const codcli = pickCampoAlumno(fuente.codcliMostrado.value)
  if (!codcli || anio == null || sem == null) {
    casosConvenio.value = []
    return
  }
  const { data, error } = await consultarCasosAlumno(
    codcli,
    periodoCatalogoLabel(anio, sem),
  )
  if (error) {
    console.warn('[forma-pago] consultar_casos_alumno', error)
    return
  }
  casosConvenio.value = (data ?? []).filter((c) => c.tipo === 'CONVENIO_CERTIFICADO')
  const plan = planDocumentosConvenioDesdeCasos(casosConvenio.value)
  for (const convenioId of plan.quitar) {
    mockCtx.removeConvenioDocumento(convenioId)
  }
  for (const doc of plan.poner) {
    if (mockCtx.conveniosDocumentos[doc.convenioId]) continue
    mockCtx.setConvenioDocumento(doc.convenioId, {
      storagePath: doc.storagePath,
      nombreArchivo: doc.nombreArchivo,
    })
  }
}

async function onConvenioSubido(payload: {
  convenioId: string
  doc: MockConvenioDocumento
  documentoId?: string | null
}) {
  mockCtx.setConvenioDocumento(payload.convenioId, payload.doc)
  const refId = payload.documentoId?.trim() || payload.doc.storagePath?.trim()
  if (!refId) {
    toast.error('No se pudo abrir el caso: el documento no tiene una referencia válida.')
    return
  }
  const ctx = contextoMolAuditoria({
    rutAlumno: pickCampoAlumno(fuente.rutMostrado.value),
    codcli: pickCampoAlumno(fuente.codcliMostrado.value),
    nombreAlumno: pickCampoAlumno(fuente.nombreMostrado.value),
    anioPeriodo: periodoActivo.anio,
    semestrePeriodo: periodoActivo.semestre,
    esMock: mockCtx.tieneAlumnoSeleccionado,
  })
  const anio = ctx.anioPeriodo
  const sem = ctx.semestrePeriodo
  if (!ctx.codcli || anio == null || sem == null) return
  const match = conveniosDetectados.value.find((m) => m.convenio.id === payload.convenioId)
  await abrirCasoRematricula({
    periodo: periodoCatalogoLabel(anio, sem),
    tipo: 'CONVENIO_CERTIFICADO',
    estado: 'EN_REVISION',
    codcli: ctx.codcli,
    rutAlumno: ctx.rutAlumno,
    nombreAlumno: ctx.nombreAlumno,
    carrera: (plan.value?.carrera ?? plan.value?.nombre_carrera ?? '').trim() || undefined,
    jornada: (plan.value?.jornada_carrera ?? '').trim() || undefined,
    titulo: 'Certificado de convenio en revisión',
    detalle: 'El alumno subió el documento de vigencia del convenio.',
    refTipo: 'convenio_documento',
    refId,
    esMock: ctx.esMock,
    payload: {
      convenio_id: payload.convenioId,
      storage_path: payload.doc.storagePath,
      codigo_beneficio: match?.convenio.codigo_beneficio ?? null,
    },
  })
  await refrescarCasosConvenio()
}

async function onConvenioEliminado(payload: { convenioId: string }) {
  mockCtx.removeConvenioDocumento(payload.convenioId)
  await refrescarCasosConvenio()
}

function initBeneficiosSeleccionados() {
  const sel: Record<number, boolean> = {}
  beneficios.value.forEach((b) => {
    if (beneficioSeleccionable(b)) sel[b.slot] = true
  })
  beneficiosSeleccionados.value = sel
}

async function cargarCatalogoPeriodo() {
  const { data, error } = await fetchBeneficioPeriodo(PERIODO_CARTERA_BENEFICIOS)
  if (error) {
    console.warn('[forma-pago] catálogo beneficio periodo', error)
    return
  }
  catalogoPeriodo.value = data
}

async function cargarCarteraBeneficios() {
  const codcli = pickCampoAlumno(fuente.codcliMostrado.value)
  const rut = pickCampoAlumno(fuente.rutMostrado.value)
  if (!codcli && !rut) {
    carteraBeneficiosRow.value = null
    errorCarteraBeneficios.value = null
    initBeneficiosSeleccionados()
    return
  }

  cargandoCarteraBeneficios.value = true
  errorCarteraBeneficios.value = null
  try {
    const { data, error } = await consultarCarteraBeneficios({
      periodo: PERIODO_CARTERA_BENEFICIOS,
      codcliExcel: codcli,
      rutNorm: rut ? rutNorm(rut) : null,
    })
    if (error) {
      errorCarteraBeneficios.value = error
      carteraBeneficiosRow.value = null
    } else {
      carteraBeneficiosRow.value = data
    }
  } finally {
    cargandoCarteraBeneficios.value = false
  }
  initBeneficiosSeleccionados()
}

watch([codcliMostrado, rutMostrado], () => {
  void cargarCarteraBeneficios()
})

watch(catalogoAplica, () => {
  initBeneficiosSeleccionados()
})

function periodoFormaPago(): { codcli: string; anio: number; semestre: number } | null {
  const codcli = pickCampoAlumno(fuente.codcliMostrado.value)
  const anio = periodoActivo.anio
  const semestre = periodoActivo.semestre
  if (!codcli || anio == null || semestre == null) return null
  return { codcli, anio, semestre }
}

async function reservarEspera(motivo: 'CAE' | 'ESTATAL') {
  const periodo = periodoFormaPago()
  if (!periodo) return
  const { error } = await reservarDescuentoMatricula({
    codcli: periodo.codcli,
    anioPeriodo: periodo.anio,
    semestrePeriodo: periodo.semestre,
    rutAlumno: pickCampoAlumno(fuente.rutMostrado.value),
    motivo,
  })
  if (error) console.warn('[forma-pago] reserva de matrícula', error)
}

async function abrirCasoEsperaMinisterial() {
  const periodo = periodoFormaPago()
  if (!periodo) return
  const ctx = contextoMolAuditoria({
    rutAlumno: pickCampoAlumno(fuente.rutMostrado.value),
    codcli: periodo.codcli,
    nombreAlumno: pickCampoAlumno(fuente.nombreMostrado.value),
    anioPeriodo: periodo.anio,
    semestrePeriodo: periodo.semestre,
    esMock: mockCtx.tieneAlumnoSeleccionado,
  })
  const { error } = await abrirCasoRematricula({
    periodo: periodoCatalogoLabel(periodo.anio, periodo.semestre),
    tipo: 'ESTATAL_MINEDUC',
    estado: 'ABIERTO',
    codcli: periodo.codcli,
    rutAlumno: ctx.rutAlumno,
    nombreAlumno: ctx.nombreAlumno,
    carrera: (plan.value?.carrera ?? plan.value?.nombre_carrera ?? '').trim() || undefined,
    jornada: (plan.value?.jornada_carrera ?? '').trim() || undefined,
    titulo: 'Beca ministerial en espera',
    detalle: esperaConsolidado.value.textoMinisterial ?? 'BECA MINISTERIAL',
    refTipo: 'log_evento',
    esMock: ctx.esMock,
  })
  if (error) console.warn('[forma-pago] caso ministerial', error)
}

async function entrarSiBecaEstatalOPlan() {
  if (errorCarteraBeneficios.value) return
  if (!esperaConsolidado.value.ministerial) {
    subPaso.value = 'becas'
    return
  }
  const periodo = periodoFormaPago()
  if (!periodo) {
    toast.error('No se pudo verificar la beca ministerial: faltan codcli o periodo activo.')
    subPaso.value = 'verificacion-estatal'
    return
  }
  const { disponible, error } = await consultarResolucionBecaEstatal({
    codcli: periodo.codcli,
    anioPeriodo: periodo.anio,
    semestrePeriodo: periodo.semestre,
  })
  if (error) {
    toast.error('No se pudo verificar la beca ministerial. Intenta de nuevo.')
    subPaso.value = 'verificacion-estatal'
    return
  }
  if (disponible) {
    subPaso.value = 'becas'
    return
  }
  await reservarEspera('ESTATAL')
  await abrirCasoEsperaMinisterial()
  subPaso.value = 'verificacion-estatal'
}

async function correrVerificacionEstatal() {
  reintentandoEstatal.value = true
  try {
    await entrarSiBecaEstatalOPlan()
  } finally {
    reintentandoEstatal.value = false
  }
}

async function decidirEsperaInicial() {
  if (errorCarteraBeneficios.value) return
  if (!requiereCae.value) {
    await entrarSiBecaEstatalOPlan()
  } else if (mockCtx.verificacionCae?.resultado === 'continua') {
    await entrarSiBecaEstatalOPlan()
  } else {
    // Sin resultado o pendiente_resolucion: revalidar (pendiente en sesión puede estar stale).
    await correrVerificacionCae()
  }
}

async function reintentarTrasCartera() {
  await cargarCarteraBeneficios()
  await decidirEsperaInicial()
}

async function correrVerificacionCae(reintento = false) {
  const p = plan.value
  if (!p || !requiereCae.value) {
    await entrarSiBecaEstatalOPlan()
    return
  }

  const codcli = pickCampoAlumno(fuente.codcliMostrado.value)
  const anio = periodoActivo.anio
  const semestre = periodoActivo.semestre
  if (!codcli || anio == null || semestre == null) {
    toast.error('No se pudo verificar CAE: faltan codcli o periodo activo.')
    subPaso.value = 'verificacion-cae'
    return
  }

  if (reintento) {
    reintentandoCae.value = true
  } else {
    verificandoCae.value = true
    subPaso.value = 'verificacion-cae'
  }

  const ctx = contextoMolAuditoria({
    rutAlumno: pickCampoAlumno(fuente.rutMostrado.value),
    codcli,
    nombreAlumno: pickCampoAlumno(fuente.nombreMostrado.value),
    anioPeriodo: anio,
    semestrePeriodo: semestre,
    esMock: mockCtx.tieneAlumnoSeleccionado,
  })

  const payloadVerificacion = {
    codcli,
    anioPeriodo: anio,
    semestrePeriodo: semestre,
    sesionId: ctx.sesionId,
    rutAlumno: ctx.rutAlumno,
    nombreAlumno: ctx.nombreAlumno,
    periodoLabel: ctx.periodoLabel,
    esMock: ctx.esMock,
    urlOrigen: ctx.urlOrigen,
  }

  try {
    let { data, error } = await ejecutarVerificacionCae(payloadVerificacion)

    if (error || !data) {
      console.warn('[verificacionCae]', error)
      toast.error('No se pudo verificar CAE. Intenta de nuevo.')
      subPaso.value = 'verificacion-cae'
      return
    }

    if (data.resultado === 'pendiente_resolucion') {
      cargandoBeneficiosCae.value = true
      const refresh = await refreshEstadoCaeAlumnoFromErp({
        codcli,
        anio,
        semestre,
        rutAlumno: ctx.rutAlumno,
      })
      if (!refresh.ok) {
        console.warn('[verificacionCae] refresh U+', refresh.error)
      }

      ;({ data, error } = await ejecutarVerificacionCae(payloadVerificacion))
      if (error || !data) {
        console.warn('[verificacionCae] post-refresh', error)
        toast.error('No se pudo verificar CAE. Intenta de nuevo.')
        subPaso.value = 'verificacion-cae'
        return
      }
    }

    mockCtx.setVerificacionCae({ resultado: data.resultado })

    if (data.resultado === 'continua') {
      await entrarSiBecaEstatalOPlan()
      return
    }

    await reservarEspera('CAE')
    subPaso.value = 'verificacion-cae'
  } finally {
    cargandoBeneficiosCae.value = false
    verificandoCae.value = false
    reintentandoCae.value = false
  }
}

onMounted(async () => {
  await Promise.all([
    periodoActivo.ensureLoaded(),
    convenioStore.ensureLoaded(),
    erpSpAmbiente.ensureLoaded(),
    docpagMatricula.ensureLoaded(),
    docpagArancel.ensureLoaded(),
    cargarCarteraBeneficios(),
    cargarCatalogoPeriodo(),
  ])
  await refrescarCasosConvenio()

  if (errorCarteraBeneficios.value) return
  let p = plan.value
  if (!p) return

  p = await refrescarPlanSiFaltanParamsErp(p)

  await Promise.all([cargarArancelDesdeErp(p), precargarDeudaSiHayRut()])

  await decidirEsperaInicial()

  if (subPaso.value === 'becas') await abrirPlanSiVieneDeWebpay()
})

function camposFaltantesErp(p: PlanPagosMvRow): string[] {
  const faltan: string[] = []
  if (!(p.cod_carrera ?? '').trim()) faltan.push('cod_carrera')
  if (!(p.jornada_carrera ?? '').trim()) faltan.push('jornada_carrera')
  if (p.anio_matricula == null) faltan.push('anio_matricula')
  if (p.ano_ingreso == null) faltan.push('ano_ingreso')
  if (p.periodo_ingreso == null || !Number.isInteger(Number(p.periodo_ingreso))) {
    faltan.push('periodo_ingreso')
  }
  if (p.periodo_matricula == null) faltan.push('periodo_matricula')
  if (p.categoria_alumno == null || !Number.isFinite(Number(p.categoria_alumno))) {
    faltan.push('categoria_alumno')
  }
  return faltan
}

/**
 * Si la fila en sessionStorage es anterior al sync de jornada_carrera,
 * la relee desde v_mnp_mv_plan_pagos sin reiniciar el flujo mock.
 */
async function refrescarPlanSiFaltanParamsErp(p: PlanPagosMvRow): Promise<PlanPagosMvRow> {
  const faltan = camposFaltantesErp(p)
  if (faltan.length === 0) return p
  if (!p.codcli?.trim()) return p

  const { data, error } = await fetchPlanPagosMvByCodcli({
    codcli: p.codcli,
    anioMatricula: p.anio_matricula,
    periodoMatricula: p.periodo_matricula,
  })
  if (error || !data) {
    console.warn('[forma-pago] no se pudo refrescar plan:', error)
    return p
  }
  mockCtx.patchSelectedPlanPagos(data)
  return data
}

function paramsDesdePlan(p: PlanPagosMvRow): {
  codCarr: string
  ano: number
  anoIni: number
  periodoIngreso: number
  periodo: number
  catAlumno: string
  jornada: string
} | null {
  const faltan = camposFaltantesErp(p)
  if (faltan.length > 0) return null

  return {
    codCarr: (p.cod_carrera ?? '').trim(),
    ano: p.anio_matricula as number,
    anoIni: p.ano_ingreso as number,
    periodoIngreso: Number(p.periodo_ingreso),
    periodo: p.periodo_matricula as number,
    catAlumno: String(p.categoria_alumno),
    jornada: (p.jornada_carrera ?? '').trim().toUpperCase(),
  }
}

async function cargarArancelDesdeErp(p: PlanPagosMvRow) {
  const params = paramsDesdePlan(p)
  if (!params) {
    arancelSp.reset()
    const faltan = camposFaltantesErp(p)
    toast.error(
      `Faltan datos para consultar arancel en ERP: ${faltan.join(', ') || 'desconocidos'}.`,
    )
    return
  }

  const ok = await arancelSp.fetchFromErp(params)
  if (!ok) {
    toast.error(arancelSp.error || 'No se pudo obtener matrícula/arancel desde el ERP.')
  }
}

function montoBrutoMatricula(): number {
  return arancelSp.montoMatricula
}

function montoBrutoArancel(): number {
  return arancelSp.montoArancel
}

function montoBecaMatricula(): number {
  return Number(plan.value?.beca_matricula ?? 0)
}

function montoBecaArancel(): number {
  return Number(plan.value?.beca_arancel ?? 0)
}

// Regla de negocio: los beneficios/convenios SIEMPRE se aplican sobre el
// arancel, nunca sobre la matrícula. Por eso consolidamos beca_matricula +
// beca_arancel y los descontamos del arancel; la matrícula queda a valor pleno.
function montoBeneficiosArancel(): number {
  const detalle = Array.isArray(plan.value?.beneficios_detalle) ? plan.value.beneficios_detalle : []
  return montoUplusTrasCatalogo(
    montoBecaMatricula() + montoBecaArancel(),
    detalle,
    catalogoAplica.value,
  )
}

function montoNetoMatricula(): number {
  return Math.max(0, montoBrutoMatricula())
}

function montoNetoArancel(): number {
  return Math.max(0, montoBrutoArancel() - montoBeneficiosArancel())
}

const puedeAbrirPagoMatricula = computed(() => {
  const rut = rutMostrado.value
  const tieneRut = !!rut && rut !== '—'
  return (
    tieneRut &&
    !cargandoDeuda.value &&
    !tieneDeuda.value &&
    !abriendoPagoMatricula.value &&
    gateConvenioMatricula.value.puedePagarPorConvenio
  )
})

const valorCuotaPagareMat = computed(() =>
  Math.round(montoNetoMatricula() / totalCuotasActual()),
)
const valorCuotaPagareAra = computed(() =>
  Math.round(montoNetoArancel() / totalCuotasActual()),
)

async function precargarDeudaSiHayRut() {
  const rut = rutMostrado.value
  if (!rut || rut === '—') return
  if (deudaNet.data != null || deudaNet.error) return
  await deudaNet.fetchFromErp(rut)
}

async function abrirPagoMatricula() {
  abriendoPagoMatricula.value = true
  try {
    const rut = rutMostrado.value
    if (!rut || rut === '—') {
      toast.error('Sin RUT para validar deuda / pagar matrícula')
      return
    }
    if (deudaNet.data == null) {
      await deudaNet.fetchFromErp(rut)
    }
    console.log('[forma-pago] gate deuda antes de pagar matrícula', {
      tieneDeuda: deudaNet.tieneDeuda,
      deuda: deudaNet.deudaValor,
      data: deudaNet.data,
    })
    if (deudaNet.tieneDeuda) {
      deudaModalOpen.value = true
      return
    }
    await asegurarPreflightPagare(true)
    pagoMatriculaPaso.value = 'selector'
    medioPagoMatricula.value = null
    medioPagoArancel.value = null
    pagareDiaVencimiento.value = '5'
    pagareTotalCuotas.value = '10'
    sincronizarFechaInicioConDiaVencimiento()
    pagoMatriculaDialogOpen.value = true
  } finally {
    abriendoPagoMatricula.value = false
  }
}

function cerrarPagoMatriculaDialog() {
  pagoMatriculaDialogOpen.value = false
  pagoMatriculaPaso.value = 'selector'
  medioPagoMatricula.value = null
  medioPagoArancel.value = null
  pagareCuotasPreview.value = []
}

function volverSelectorPagoMatricula() {
  pagoMatriculaPaso.value = 'selector'
  pagareCuotasPreview.value = []
}

function onPagoMatriculaDialogOpenChange(open: boolean) {
  if (!open) cerrarPagoMatriculaDialog()
  else pagoMatriculaDialogOpen.value = true
}

function persistirMediosYMontosWebpay(): void {
  if (medioPagoMatricula.value != null) {
    alumnoCtx.setMedioMatricula(medioPagoMatricula.value)
  }
  if (medioPagoArancel.value != null) {
    alumnoCtx.setMedioArancel(medioPagoArancel.value)
  }
  // No pisar el monto cobrado si la matrícula Webpay ya está autorizada.
  if (alumnoCtx.webpayMatriculaEstado !== 'autorizada') {
    alumnoCtx.setWebpayMontoMatricula(montoNetoMatricula())
  }
  alumnoCtx.setWebpayMontoArancel(montoNetoArancel())
}

function contextoCrearWebpay(): {
  codcli: string
  codcliAcademico: string
  rut: string
  anio: number
  periodo: 1 | 2
} | null {
  const codcli = rutSinDv(fuente.rutMostrado.value)
  const rut = pickCampoAlumno(fuente.rutMostrado.value)
  const codcliAcademico = pickCampoAlumno(fuente.codcliMostrado.value)
  const anio = periodoActivo.anio
  const semestre = periodoActivo.semestre
  if (!rut || !codcliAcademico || !/^\d{7,8}$/.test(codcli) || anio == null) return null
  if (semestre !== 1 && semestre !== 2) return null
  return { codcli, codcliAcademico, rut, anio, periodo: semestre }
}

async function iniciarWebpay(concepto: 'matricula' | 'arancel'): Promise<void> {
  const ctx = contextoCrearWebpay()
  if (!ctx) {
    toast.error('Faltan codcli o periodo de matrícula para Webpay')
    return
  }
  const monto = concepto === 'matricula' ? montoNetoMatricula() : montoNetoArancel()
  if (!Number.isInteger(monto) || monto <= 0) {
    toast.error('El monto a pagar no es un entero mayor que cero')
    return
  }
  persistirMediosYMontosWebpay()
  creandoWebpay.value = true
  try {
    const creado = await crearWebpay({
      codcli: ctx.codcli,
      codcliAcademico: ctx.codcliAcademico,
      rut: ctx.rut,
      anio: ctx.anio,
      periodo: ctx.periodo,
      concepto,
      monto,
    })
    if (!creado.ok) {
      toast.error(creado.error)
      return
    }
    redirigirAWebpay(creado.url, creado.token)
  } finally {
    creandoWebpay.value = false
  }
}

async function abrirPasoPlanPagare(): Promise<boolean> {
  const ok = await asegurarPreflightPagare()
  if (!ok) return false
  pagoMatriculaPaso.value = 'pagare'
  pagareCuotasPreview.value = []
  sincronizarFechaInicioConDiaVencimiento()
  pagoMatriculaDialogOpen.value = true
  return true
}

async function abrirPlanSiVieneDeWebpay(): Promise<void> {
  const planQuery = route.query.plan
  if (planQuery !== 'matricula' && planQuery !== 'arancel') return
  const medioMat = alumnoCtx.medioMatricula
  const medioAra = alumnoCtx.medioArancel
  if (medioMat == null || medioAra == null) return
  medioPagoMatricula.value = medioMat
  medioPagoArancel.value = medioAra
  pagareDiaVencimiento.value = '5'
  pagareTotalCuotas.value = '10'
  await abrirPasoPlanPagare()
}

async function continuarSelectorMedios() {
  if (!puedeContinuarSelectorMedios.value) {
    toast.error('Selecciona cómo pagarás matrícula y arancel')
    return
  }
  const medioMat = medioPagoMatricula.value
  const medioAra = medioPagoArancel.value
  if (medioMat == null || medioAra == null) return

  persistirMediosYMontosWebpay()

  const paso = siguientePaso({
    medioMatricula: medioMat,
    medioArancel: medioAra,
    matriculaAutorizada: alumnoCtx.webpayMatriculaEstado === 'autorizada',
    arancelAutorizado: alumnoCtx.webpayArancelEstado === 'autorizada',
    planListo: false,
    arancelPorPagar: alumnoCtx.webpayMontoArancel,
  })

  if (paso.tipo === 'flujo-pagare' || paso.tipo === 'plan-pagare') {
    await abrirPasoPlanPagare()
    return
  }

  if (paso.tipo === 'webpay') {
    await iniciarWebpay(paso.concepto)
  }
}

async function confirmarPagareMatricula() {
  const hoy = hoyIsoLocal()
  const fecha = pagareFechaInicio.value
  const dia = Number(pagareDiaVencimiento.value)
  if (dia !== 5 && dia !== 15 && dia !== 25) {
    toast.error('Selecciona día de vencimiento 5, 15 o 25')
    return
  }
  if (!fecha || fecha < hoy) {
    toast.error('La fecha de inicio no puede ser anterior a hoy')
    return
  }
  const diaMes = Number(fecha.slice(8, 10))
  if (diaMes !== dia) {
    toast.error(`La fecha de inicio debe caer el día ${dia} del mes`)
    sincronizarFechaInicioConDiaVencimiento()
    return
  }
  const nCuotas = totalCuotasActual()
  if (pagareCuotasPreview.value.length !== nCuotas * 2) {
    toast.error('Debes generar las cuotas (matrícula y arancel) antes de confirmar')
    return
  }
  const montoMat = montoNetoMatricula()
  const montoAra = montoNetoArancel()
  const monto = montoMat + montoAra
  const cuotasDetalle: MockCuotaPagareDetalle[] = pagareCuotasPreview.value.map(
    ({ seleccionado: _sel, ...rest }) => rest,
  )
  const numOperacion = (correlativoPreview.value ?? '').trim() || undefined
  const contrato = (contratoPreview.value ?? '').trim() || undefined
  const payload: MockPagoMatricula = {
    medio: 'pagare',
    tipodoc: '5',
    nombre: 'PAGARÉ',
    cuotas: nCuotas,
    diaVencimiento: dia as 5 | 15 | 25,
    fechaInicio: fecha,
    monto,
    valorCuota: cuotasDetalle[0]?.monto ?? Math.round(montoMat / nCuotas),
    simulado: false,
    cuotasDetalle,
    numOperacion,
    contrato,
  }
  console.log('[forma-pago] pagoMatricula pagaré → firma', payload)
  mockCtx.setPagoMatricula(payload)
  mockCtx.setFormaPago('pagare')

  // Registrar evento de forma de pago confirmada
  await registrarFormaPagoAudit({
    rutAlumno: rutMostrado.value,
    codcli: codcliMostrado.value,
    nombreAlumno: nombreMostrado.value,
    anioPeriodo: periodoActivo.anio,
    semestrePeriodo: periodoActivo.semestre,
    esMock: mockCtx.tieneAlumnoSeleccionado,
    accion: 'confirmado',
    payload: {
      medio: 'pagare',
      cuotas: nCuotas,
      montoMatricula: montoMat,
      montoArancel: montoAra,
      montoTotal: monto,
      simulado: false,
      numOperacion: numOperacion ?? null,
      contrato: contrato ?? null,
    },
  })

  toast.success('Plan de pagos confirmado. Continúa con el contrato.')
  cerrarPagoMatriculaDialog()
  void router.push({ name: 'matricula-mock-firma' })
}

function calcularBecasMock() {
  const items = beneficios.value.filter(
    (b) => beneficioSeleccionable(b) && beneficiosSeleccionados.value[b.slot],
  )
  if (items.length === 0) {
    toast.message('Sin beneficios mapeados seleccionados desde Excel.')
    return
  }
  console.log('[forma-pago] becas mock desde Excel', items)
  const lista = items.map((b) => `${b.cod_beneficio} (${b.pct ?? 0}%)`).join(', ')
  toast.success(`Beneficios aplicados (mock): ${lista}`)
}

watch(
  [docsPagoMatricula, docsPagoArancel],
  ([mat, ara]) => {
    console.log('[forma-pago] sp_lista_docpag_matricula_caja DESPLIEGA=M', {
      count: mat.length,
      docs: mat.map((d) => ({ tipodoc: d.tipodoc, nombre: d.nombre, requiereBen: d.requiereBen })),
      params: docpagMatricula.paramsUsados,
    })
    console.log('[forma-pago] sp_lista_docpag_matricula_caja DESPLIEGA=A', {
      count: ara.length,
      docs: ara.map((d) => ({ tipodoc: d.tipodoc, nombre: d.nombre, requiereBen: d.requiereBen })),
      params: docpagArancel.paramsUsados,
    })
  },
  { deep: true },
)

function simularPago(medio: 'webpay' | 'pagare' | 'toku') {
  console.log('[forma-pago] simularPago mock', {
    medio,
    docsMatriculaErp: docsPagoMatricula.value.map((d) => ({
      tipodoc: d.tipodoc,
      nombre: d.nombre,
    })),
    docsArancelErp: docsPagoArancel.value.map((d) => ({
      tipodoc: d.tipodoc,
      nombre: d.nombre,
    })),
    deudaErp: deudaNet.data,
  })
  mockCtx.setFormaPago(medio)
  const labels = { webpay: 'WebPay', pagare: 'Pagaré', toku: 'TOKU' } as const
  toast.success(`Pago simulado vía ${labels[medio]}.`)
  void router.push({ name: 'matricula-mock-firma' })
}

function cerrarModalDeuda() {
  deudaModalOpen.value = false
}

function volverDatosPersonales() {
  void router.push({ name: 'matricula-mock-datos' })
}

function anterior() {
  if (subPaso.value === 'pago') {
    subPaso.value = 'becas'
    return
  }
  if (subPaso.value === 'becas') {
    void router.push({ name: 'matricula-mock-datos' })
  }
}

const estadoVerificacionCae = computed((): 'verificando' | 'pendiente' => {
  if (verificandoCae.value || reintentandoCae.value || cargandoBeneficiosCae.value) return 'verificando'
  return 'pendiente'
})
</script>

<template>
  <div class="space-y-6">
    <!-- Verificación CAE (solo si el consolidado de la cartera dice CAE) -->
    <div v-if="errorCarteraBeneficios && subPaso !== 'verificacion-cae'" class="space-y-4">
      <p class="text-sm text-red-700">{{ errorCarteraBeneficios }}</p>
      <Button variant="outline" type="button" class="cursor-pointer" @click="reintentarTrasCartera">
        Reintentar
      </Button>
    </div>

    <MatriculaMockVerificacionCaeStep
      v-else-if="subPaso === 'verificacion-cae'"
      :estado="estadoVerificacionCae"
      :reintentando="reintentandoCae"
      :cargando-beneficios="cargandoBeneficiosCae"
      :periodo-label="periodoActivoLabel"
      :nombre-alumno="nombreMostrado"
      :codcli="codcliMostrado"
      @reintentar="correrVerificacionCae(true)"
      @volver="volverDatosPersonales"
    />

    <MatriculaAlumnoVerificacionEstatalStep
      v-else-if="subPaso === 'verificacion-estatal'"
      :periodo-label="periodoActivoLabel"
      :nombre-alumno="nombreMostrado"
      :codcli="codcliMostrado"
      :beneficios="nombresBecaEstatal"
      :reintentando="reintentandoEstatal"
      @reintentar="correrVerificacionEstatal"
      @volver="volverDatosPersonales"
    />

    <!-- V06 Becas y plan -->
    <template v-else-if="subPaso === 'becas'">
      <div
        class="rounded-lg border border-uniacc-orange/30 bg-uniacc-orange/10 px-4 py-3 text-sm text-zinc-800"
      >
        <strong class="text-uniacc-orange">Plan de pagos.</strong>
        Montos de matrícula/arancel desde el SP
        <code class="text-xs">pa08_MT_ARANCEL_sel_MATRICULA_NET</code>
        (on-demand ERP).
      </div>

      <div
        v-if="paramsErpPantalla.length > 0"
        class="rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-800"
      >
        <div class="mb-2 flex flex-wrap items-center gap-2">
          <p class="font-medium text-zinc-700">Parámetros enviados al SP</p>
          <Badge
            :class="
              erpSpBadgeEsTest
                ? 'bg-amber-600 hover:bg-amber-600'
                : 'bg-emerald-700 hover:bg-emerald-700'
            "
          >
            {{ erpSpBadge }}
          </Badge>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead class="w-[140px]">Param SP</TableHead>
              <TableHead>Valor</TableHead>
              <TableHead class="hidden sm:table-cell">Origen consolidado</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-for="row in paramsErpPantalla" :key="row.sp">
              <TableCell class="font-mono text-xs">{{ row.sp }}</TableCell>
              <TableCell class="font-mono text-xs font-semibold">{{ row.valor }}</TableCell>
              <TableCell class="hidden font-mono text-xs text-muted-foreground sm:table-cell">
                {{ row.origen }}
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>

      <div
        v-if="cargandoArancelSp"
        class="rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-700"
      >
        Consultando matrícula y arancel en el ERP…
      </div>
      <div
        v-else-if="errorArancelSp"
        class="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
      >
        <p>{{ errorArancelSp }}</p>
        <Button
          variant="outline"
          size="sm"
          class="mt-3"
          type="button"
          :disabled="!plan"
          @click="plan && cargarArancelDesdeErp(plan)"
        >
          Reintentar
        </Button>
      </div>

      <div class="grid gap-6 lg:grid-cols-2">
        <Card class="shadow-md">
          <CardHeader>
            <CardTitle class="text-lg text-uniacc-orange">Beneficios del alumno</CardTitle>
            <CardDescription>Periodo beneficio: {{ periodoBeneficioLabel }}</CardDescription>
          </CardHeader>
          <CardContent class="space-y-4">
            <p v-if="cargandoCarteraBeneficios" class="text-sm text-muted-foreground">
              Consultando cartera de beneficios (Excel)…
            </p>
            <p v-else-if="errorCarteraBeneficios" class="text-sm text-red-700">
              {{ errorCarteraBeneficios }}
            </p>
            <Table v-else-if="beneficios.length > 0">
              <TableHeader>
                <TableRow>
                  <TableHead>Descripción</TableHead>
                  <TableHead class="hidden sm:table-cell">Código</TableHead>
                  <TableHead class="w-[56px] text-right">%</TableHead>
                  <TableHead class="w-[72px] text-center">Sel.</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow v-for="b in beneficios" :key="b.slot">
                  <TableCell class="text-xs sm:text-sm">
                    {{ b.descripcion || 'Beneficio' }}
                  </TableCell>
                  <TableCell class="hidden sm:table-cell">
                    <span v-if="b.cod_beneficio" class="font-mono text-xs">{{ b.cod_beneficio }}</span>
                    <Badge v-else variant="outline" class="text-[10px]">sin mapear</Badge>
                  </TableCell>
                  <TableCell class="text-right tabular-nums text-xs">
                    {{ b.pct != null ? `${b.pct}%` : '—' }}
                  </TableCell>
                  <TableCell class="text-center">
                    <Checkbox
                      v-if="beneficioSeleccionable(b)"
                      v-model:checked="beneficiosSeleccionados[b.slot]"
                    />
                    <Badge v-else-if="b.aplica === false" variant="outline" class="text-[10px]">
                      {{ etiquetaNoAplica(b.flujo) }}
                    </Badge>
                    <span v-else class="text-xs text-muted-foreground">—</span>
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
            <p v-else class="text-sm text-muted-foreground">
              Sin beneficios en cartera Excel para este alumno.
            </p>
            <p
              v-if="
                !cargandoCarteraBeneficios &&
                (flagsConsolidadoUi.cae ||
                  flagsConsolidadoUi.ministerial ||
                  flagsConsolidadoUi.subdere)
              "
              class="text-xs text-muted-foreground"
            >
              Consolidado:
              <span v-if="flagsConsolidadoUi.cae">CAE</span>
              <span v-if="flagsConsolidadoUi.ministerial">
                {{ flagsConsolidadoUi.cae ? ' · ' : '' }}Ministerial
              </span>
              <span v-if="flagsConsolidadoUi.subdere">
                {{ flagsConsolidadoUi.cae || flagsConsolidadoUi.ministerial ? ' · ' : '' }}SUBDERE
              </span>
            </p>
            <Button variant="secondary" class="w-full" type="button" @click="calcularBecasMock">
              Calcular becas / descuentos
            </Button>
          </CardContent>
        </Card>

        <div class="space-y-4">
          <Card class="border-orange-100 shadow-md">
            <CardHeader class="pb-2">
              <CardTitle class="text-base text-uniacc-orange">Arancel</CardTitle>
            </CardHeader>
            <CardContent class="space-y-2 text-sm">
              <div class="flex justify-between gap-2">
                <span>Valor arancel</span>
                <span>{{ fmt(montoBrutoArancel()) }}</span>
              </div>
              <div v-if="montoBeneficiosArancel() > 0" class="flex justify-between gap-2 text-green-700">
                <span>Beneficios arancel</span>
                <span>− {{ fmt(montoBeneficiosArancel()) }}</span>
              </div>
              <div
                class="mt-3 flex justify-between border-t border-uniacc-orange/30 pt-3 text-base font-bold text-uniacc-orange"
              >
                <span>Total arancel por pagar</span>
                <span>{{ fmt(montoNetoArancel()) }}</span>
              </div>
            </CardContent>
          </Card>

          <Card class="border-orange-100 shadow-md">
            <CardHeader class="pb-2">
              <CardTitle class="text-base text-uniacc-orange">Matrícula</CardTitle>
            </CardHeader>
            <CardContent class="space-y-2 text-sm">
              <div class="flex justify-between gap-2">
                <span>Valor matrícula</span>
                <span>{{ fmt(montoBrutoMatricula()) }}</span>
              </div>
              <div
                class="mt-3 flex justify-between border-t border-uniacc-orange/30 pt-3 text-base font-bold text-uniacc-orange"
              >
                <span>Total matrícula por pagar</span>
                <span>{{ fmt(montoNetoMatricula()) }}</span>
              </div>
              <p v-if="tieneDeuda" class="text-xs text-red-700">
                <TextoPortalSolicitudes :texto="MSG_DEUDA_PENDIENTE" />
              </p>
              <p
                v-else-if="!gateConvenioMatricula.puedePagarPorConvenio && gateConvenioMatricula.mensaje"
                class="text-xs text-amber-800"
              >
                {{ gateConvenioMatricula.mensaje }}
              </p>
              <p v-else-if="resumenPagoMatricula" class="text-xs text-zinc-600">
                Configurado: {{ resumenPagoMatricula }}
              </p>
              <div class="mt-2 grid gap-2 sm:grid-cols-2">
                <Button
                  type="button"
                  class="w-full cursor-pointer bg-uniacc-orange hover:bg-uniacc-orange/90"
                  :disabled="!puedeAbrirPagoMatricula"
                  @click="abrirPagoMatricula"
                >
                  {{
                    abriendoPagoMatricula || cargandoDeuda
                      ? 'Validando…'
                      : tieneDeuda
                        ? 'Deuda pendiente'
                        : 'Pagar matrícula'
                  }}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  class="w-full cursor-pointer border-uniacc-orange text-uniacc-orange hover:bg-uniacc-orange/10"
                  :disabled="!puedeAbrirPagoMatricula"
                  @click="abrirPagoMatricula"
                >
                  Webpay
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <!-- Convenios institucionales del alumno -->
      <Card v-if="conveniosDetectados.length > 0" class="shadow-md">
        <CardHeader>
          <CardTitle class="text-lg text-uniacc-orange">Convenios institucionales</CardTitle>
          <CardDescription>
            El alumno tiene beneficios asociados a convenios registrados. Los convenios vigentes
            requieren subir el documento que acredita su vigencia para poder pagar la matrícula.
          </CardDescription>
        </CardHeader>
        <CardContent class="space-y-3">
          <ConvenioVigenteUpload
            v-for="m in conveniosDetectados"
            :key="m.convenio.id"
            :match="m"
            :documento="mockCtx.conveniosDocumentos[m.convenio.id] ?? null"
            :contexto="contextoConvenio"
            :estado-caso="estadoPorConvenioId[m.convenio.id] ?? null"
            :motivo-rechazo="motivoPorConvenioId[m.convenio.id] ?? null"
            @subido="onConvenioSubido"
            @eliminado="onConvenioEliminado"
          />
        </CardContent>
      </Card>

      <div class="flex flex-wrap justify-between gap-3">
        <Button variant="outline" type="button" @click="anterior">Anterior</Button>
      </div>
    </template>

    <!-- V07 Forma de pago -->
    <template v-else>
      <p class="text-muted-foreground">Selecciona un medio de pago simulado.</p>

      <div class="grid gap-4 sm:grid-cols-3">
        <Card
          class="cursor-pointer shadow-md transition hover:border-uniacc-orange"
          @click="simularPago('webpay')"
        >
          <CardHeader>
            <CardTitle class="text-base">WebPay</CardTitle>
            <CardDescription>Pago en línea simulado (éxito/error mock).</CardDescription>
          </CardHeader>
          <CardContent>
            <Badge variant="outline">Tarjeta / débito</Badge>
          </CardContent>
        </Card>

        <Card
          class="cursor-pointer shadow-md transition hover:border-uniacc-orange"
          @click="simularPago('pagare')"
        >
          <CardHeader>
            <CardTitle class="text-base">Pagaré</CardTitle>
            <CardDescription>Compromiso de pago firmado (mock).</CardDescription>
          </CardHeader>
          <CardContent>
            <Badge variant="outline">Documento</Badge>
          </CardContent>
        </Card>

        <Card class="cursor-pointer shadow-md transition hover:border-uniacc-orange" @click="simularPago('toku')">
          <CardHeader>
            <CardTitle class="text-base">TOKU</CardTitle>
            <CardDescription>Suscripción PAC/PAT simulada.</CardDescription>
          </CardHeader>
          <CardContent>
            <Badge variant="outline">Recurrente</Badge>
          </CardContent>
        </Card>
      </div>

      <p v-if="mockCtx.formaPagoSeleccionada" class="text-sm text-muted-foreground">
        Medio seleccionado: {{ mockCtx.formaPagoSeleccionada }}
      </p>

      <div class="flex flex-wrap justify-between gap-3">
        <Button variant="outline" type="button" @click="subPaso = 'becas'">Anterior</Button>
      </div>
    </template>

    <AlertDialog v-model:open="deudaModalOpen">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Deuda pendiente</AlertDialogTitle>
          <AlertDialogDescription class="space-y-2 text-left">
            <span class="block">
              El alumno registra deuda en el ERP y debe regularizarla antes de continuar con la
              rematrícula.
            </span>
            <span v-if="deudaValor != null" class="block font-mono text-xs text-zinc-600">
              DEUDA (SP): {{ deudaValor }}
            </span>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction
            class="bg-uniacc-orange hover:bg-uniacc-orange/90"
            @click="cerrarModalDeuda"
          >
            Entendido
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    <Dialog :open="pagoMatriculaDialogOpen" @update:open="onPagoMatriculaDialogOpenChange">
      <DialogScrollContent
        :class="
          pagoMatriculaPaso === 'pagare'
            ? 'flex max-h-[90vh] w-[min(96vw,72rem)] max-w-6xl flex-col overflow-hidden'
            : 'max-h-[85vh] max-w-lg sm:max-w-xl'
        "
      >
        <DialogHeader class="shrink-0 space-y-3 text-left">
          <DialogTitle class="text-xl text-zinc-900">
            {{
              pagoMatriculaPaso === 'selector'
                ? 'Forma de pago'
                : 'Configurar pagaré'
            }}
          </DialogTitle>
          <DialogDescription v-if="pagoMatriculaPaso === 'selector'" class="text-sm text-muted-foreground">
            Confirma el medio para matrícula y arancel. Luego definirás cuotas y vencimientos.
          </DialogDescription>
          <DialogDescription v-else>
            Monto total:
            <strong class="text-zinc-900">{{ fmt(montoNetoMatricula() + montoNetoArancel()) }}</strong>
          </DialogDescription>
        </DialogHeader>

        <div v-if="pagoMatriculaPaso === 'selector'" class="space-y-5 py-1">
          <div
            class="rounded-lg border border-uniacc-orange/25 bg-gradient-to-br from-uniacc-orange/10 to-white px-4 py-3"
          >
            <p class="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Total a financiar
            </p>
            <p class="mt-1 text-2xl font-semibold tabular-nums text-uniacc-orange">
              {{ fmt(montoNetoMatricula() + montoNetoArancel()) }}
            </p>
            <div class="mt-3 grid gap-1.5 text-sm text-zinc-700 sm:grid-cols-2">
              <p class="flex justify-between gap-2 sm:block">
                <span class="text-muted-foreground">Matrícula</span>
                <span class="font-medium tabular-nums">{{ fmt(montoNetoMatricula()) }}</span>
              </p>
              <p class="flex justify-between gap-2 sm:block">
                <span class="text-muted-foreground">Arancel</span>
                <span class="font-medium tabular-nums">{{ fmt(montoNetoArancel()) }}</span>
              </p>
            </div>
          </div>

          <section class="space-y-2">
            <h3 class="text-sm font-semibold text-zinc-900">Matrícula</h3>
            <div class="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                :class="clasesBotonMedio(medioPagoMatricula === 'pagare')"
                :aria-pressed="medioPagoMatricula === 'pagare'"
                @click="medioPagoMatricula = 'pagare'"
              >
                <span
                  class="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-uniacc-orange/15 text-uniacc-orange"
                >
                  <FileText class="h-5 w-5" aria-hidden="true" />
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block text-sm font-semibold text-zinc-900">Pagaré</span>
                  <span class="block text-xs text-muted-foreground">
                    En cuotas · {{ fmt(montoNetoMatricula()) }}
                  </span>
                </span>
                <span
                  v-if="medioPagoMatricula === 'pagare'"
                  class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-uniacc-orange text-white"
                  aria-hidden="true"
                >
                  <Check class="h-3.5 w-3.5" />
                </span>
              </button>
              <button
                type="button"
                :class="clasesBotonMedio(medioPagoMatricula === 'webpay')"
                :aria-pressed="medioPagoMatricula === 'webpay'"
                @click="medioPagoMatricula = 'webpay'"
              >
                <span
                  class="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-uniacc-orange/15 text-uniacc-orange"
                >
                  <CreditCard class="h-5 w-5" aria-hidden="true" />
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block text-sm font-semibold text-zinc-900">Webpay</span>
                  <span class="block text-xs text-muted-foreground">
                    Pago en línea · {{ fmt(montoNetoMatricula()) }}
                  </span>
                </span>
                <span
                  v-if="medioPagoMatricula === 'webpay'"
                  class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-uniacc-orange text-white"
                  aria-hidden="true"
                >
                  <Check class="h-3.5 w-3.5" />
                </span>
              </button>
            </div>
          </section>

          <section class="space-y-2">
            <h3 class="text-sm font-semibold text-zinc-900">Arancel</h3>
            <div class="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                :class="clasesBotonMedio(medioPagoArancel === 'pagare')"
                :aria-pressed="medioPagoArancel === 'pagare'"
                @click="medioPagoArancel = 'pagare'"
              >
                <span
                  class="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-uniacc-orange/15 text-uniacc-orange"
                >
                  <FileText class="h-5 w-5" aria-hidden="true" />
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block text-sm font-semibold text-zinc-900">Pagaré</span>
                  <span class="block text-xs text-muted-foreground">
                    En cuotas · {{ fmt(montoNetoArancel()) }}
                  </span>
                </span>
                <span
                  v-if="medioPagoArancel === 'pagare'"
                  class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-uniacc-orange text-white"
                  aria-hidden="true"
                >
                  <Check class="h-3.5 w-3.5" />
                </span>
              </button>
              <button
                type="button"
                :class="clasesBotonMedio(medioPagoArancel === 'webpay')"
                :aria-pressed="medioPagoArancel === 'webpay'"
                @click="medioPagoArancel = 'webpay'"
              >
                <span
                  class="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-uniacc-orange/15 text-uniacc-orange"
                >
                  <CreditCard class="h-5 w-5" aria-hidden="true" />
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block text-sm font-semibold text-zinc-900">Webpay</span>
                  <span class="block text-xs text-muted-foreground">
                    Pago en línea · {{ fmt(montoNetoArancel()) }}
                  </span>
                </span>
                <span
                  v-if="medioPagoArancel === 'webpay'"
                  class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-uniacc-orange text-white"
                  aria-hidden="true"
                >
                  <Check class="h-3.5 w-3.5" />
                </span>
              </button>
            </div>
          </section>

          <p class="text-xs text-muted-foreground">
            Elige Pagaré o Webpay en cada concepto. Si hay pagaré, después defines cuotas y vencimientos.
          </p>
        </div>

        <div v-else class="flex min-h-0 flex-1 flex-col gap-4 py-2">
          <div class="shrink-0 space-y-4">
            <div class="rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm">
              <p>
                Forma:
                <strong>Pagaré</strong>
              </p>
              <p class="mt-1">
                Cuotas:
                <strong>{{ pagareTotalCuotas }} matrícula + {{ pagareTotalCuotas }} arancel</strong>
                · Valor cuota mat:
                <strong>{{ fmt(valorCuotaPagareMat) }}</strong>
                · arancel:
                <strong>{{ fmt(valorCuotaPagareAra) }}</strong>
              </p>
            </div>

            <div class="space-y-2">
              <Label>Cantidad de cuotas</Label>
              <Select v-model="pagareTotalCuotas">
                <SelectTrigger>
                  <SelectValue placeholder="Cuotas" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">10 cuotas</SelectItem>
                  <SelectItem value="12">12 cuotas</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div class="space-y-2">
              <Label>Día de vencimiento</Label>
              <Select v-model="pagareDiaVencimiento">
                <SelectTrigger>
                  <SelectValue placeholder="Día" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="5">Día 5</SelectItem>
                  <SelectItem value="15">Día 15</SelectItem>
                  <SelectItem value="25">Día 25</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div class="space-y-2">
              <Label id="pagare-fecha-inicio-label">Fecha de inicio</Label>
              <p
                id="pagare-fecha-inicio"
                class="flex h-11 items-center rounded-md border border-zinc-200 bg-zinc-50 px-3 text-sm tabular-nums text-zinc-900"
                aria-readonly="true"
                aria-labelledby="pagare-fecha-inicio-label"
              >
                {{ textoFechaInicio }}
              </p>
              <p class="text-xs text-muted-foreground">
                El primer cobro comienza el {{ textoFechaInicio }}.
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                :disabled="!pagareFechaInicio || !pagareDiaVencimiento || cargandoPreflight"
                @click="generarCuotasPagare"
              >
                {{ cargandoPreflight ? 'Consultando ERP…' : 'Generar cuotas' }}
              </Button>
              <Badge v-if="pagareCuotasPreview.length" variant="outline" class="text-[10px]">
                {{
                  corrpagnumPreview
                    ? 'Correlativo preview ERP (no consumido)'
                    : 'Correlativo provisional (sin preview ERP)'
                }}
              </Badge>
            </div>
          </div>

          <div
            v-if="pagareCuotasPreview.length"
            class="min-h-0 flex-1 space-y-3 overflow-y-auto pr-0.5"
          >
            <div
              v-for="bloque in [
                { titulo: 'Matrícula', rows: pagareCuotasMat },
                { titulo: 'Arancel', rows: pagareCuotasAra },
              ]"
              :key="bloque.titulo"
              class="overflow-auto rounded-md border border-zinc-200"
            >
              <p class="sticky top-0 z-10 border-b border-zinc-200 bg-zinc-50 px-2 py-1.5 text-xs font-medium">
                {{ bloque.titulo }}
                <span class="font-normal text-muted-foreground">
                  ({{ bloque.rows.length }} cuotas)
                </span>
              </p>
              <table class="w-max min-w-full border-collapse text-left text-[11px] leading-tight">
                <thead class="bg-zinc-50/80">
                  <tr class="border-b border-zinc-200">
                    <th class="w-8 px-2 py-2" />
                    <th class="whitespace-nowrap px-2 py-2 font-medium text-muted-foreground">
                      DOCUMENTO
                    </th>
                    <th class="whitespace-nowrap px-2 py-2 font-medium text-muted-foreground">
                      CORRELATIVO
                    </th>
                    <th class="whitespace-nowrap px-2 py-2 font-medium text-muted-foreground">
                      VENCIMIENTO
                    </th>
                    <th
                      class="whitespace-nowrap px-2 py-2 text-right font-medium text-muted-foreground"
                    >
                      MONTO
                    </th>
                    <th class="whitespace-nowrap px-2 py-2 font-medium text-muted-foreground">
                      GASTOS
                    </th>
                    <th
                      class="whitespace-nowrap px-2 py-2 text-right font-medium text-muted-foreground"
                    >
                      TOTAL
                    </th>
                    <th class="whitespace-nowrap px-2 py-2 font-medium text-muted-foreground">
                      ÍTEMS
                    </th>
                    <th
                      class="whitespace-nowrap px-2 py-2 text-center font-medium text-muted-foreground"
                    >
                      CUOTA
                    </th>
                    <th
                      class="whitespace-nowrap px-2 py-2 text-center font-medium text-muted-foreground"
                    >
                      TOTAL CUOTA
                    </th>
                    <th
                      class="whitespace-nowrap px-2 py-2 text-center font-medium text-muted-foreground"
                    >
                      ID DOCUMENTO
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="row in bloque.rows"
                    :key="row.correlativo"
                    class="border-b border-zinc-100 last:border-0"
                  >
                    <td class="px-2 py-1.5">
                      <Checkbox :checked="row.seleccionado" aria-label="Seleccionar cuota" />
                    </td>
                    <td class="whitespace-nowrap px-2 py-1.5">{{ row.documento }}</td>
                    <td class="whitespace-nowrap px-2 py-1.5 font-mono text-[10px]">
                      {{ row.correlativo }}
                    </td>
                    <td class="whitespace-nowrap px-2 py-1.5">
                      {{ fmtFechaCuota(row.vencimiento) }}
                    </td>
                    <td class="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">
                      {{ fmt(row.monto) }}
                    </td>
                    <td class="whitespace-nowrap px-2 py-1.5 text-muted-foreground">—</td>
                    <td class="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">
                      {{ fmt(row.totalAcumulado) }}
                    </td>
                    <td class="whitespace-nowrap px-2 py-1.5">{{ row.items }}</td>
                    <td class="whitespace-nowrap px-2 py-1.5 text-center">{{ row.cuota }}</td>
                    <td class="whitespace-nowrap px-2 py-1.5 text-center">{{ row.totalCuotas }}</td>
                    <td class="whitespace-nowrap px-2 py-1.5 text-center">{{ row.idDocumento }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <DialogFooter class="shrink-0 gap-2 border-t border-zinc-200 pt-4 sm:gap-0">
          <Button
            v-if="pagoMatriculaPaso === 'pagare'"
            type="button"
            variant="outline"
            @click="volverSelectorPagoMatricula"
          >
            Volver
          </Button>
          <Button type="button" variant="outline" @click="cerrarPagoMatriculaDialog">
            Cancelar
          </Button>
          <Button
            v-if="pagoMatriculaPaso === 'selector'"
            type="button"
            class="bg-uniacc-orange hover:bg-uniacc-orange/90"
            :disabled="!puedeContinuarSelectorMedios || cargandoPreflight || creandoWebpay"
            @click="continuarSelectorMedios"
          >
            {{ creandoWebpay ? 'Redirigiendo…' : 'Continuar' }}
          </Button>
          <Button
            v-if="pagoMatriculaPaso === 'pagare'"
            type="button"
            class="bg-uniacc-orange hover:bg-uniacc-orange/90"
            :disabled="pagareCuotasPreview.length !== totalCuotasActual() * 2"
            @click="confirmarPagareMatricula"
          >
            Confirmar pagaré
          </Button>
        </DialogFooter>
      </DialogScrollContent>
    </Dialog>
  </div>
</template>
