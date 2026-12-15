<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogScrollContent,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  CAE_MONTO_MINIMO,
  chipsMontoCae,
  copagoTrasCaeMaximo,
  montoCaeInputValido,
  montoCaeMaximoAplicar,
} from '@/utils/caeMontoSeleccion'
import { formatMontoClpInput, parseMontoClpInput } from '@/utils/montoClpInput'
import { fmtMontoClp } from '@/services/fetchPlanPagosMv'

type Paso = 'pregunta' | 'confirma_todo' | 'elige' | 'aviso' | 'exito'

const props = withDefaults(
  defineProps<{
    open: boolean
    asignado: number
    saldoAplicable: number
    /** Monto ya aprobado (modo cambiar). */
    montoPrevio?: number | null
    esCambio?: boolean
  }>(),
  {
    montoPrevio: null,
    esCambio: false,
  },
)

const emit = defineEmits<{
  'update:open': [value: boolean]
  confirm: [monto: number]
}>()

const paso = ref<Paso>('pregunta')
const montoElegido = ref(0)
const montoAprobado = ref(0)
const inputTexto = ref('')
/** Congela si esta apertura es “cambio” (no reaccionar al confirm mid-dialog). */
const modoCambioSesion = ref(false)

const chips = computed(() =>
  chipsMontoCae({ asignado: props.asignado, saldoAplicable: props.saldoAplicable }),
)

/** Tope real: no se puede aplicar más CAE que el asignado ni más que el saldo tras becas. */
const montoMaximoAplicar = computed(() =>
  montoCaeMaximoAplicar(props.asignado, props.saldoAplicable),
)

const copagoConMaximo = computed(() =>
  copagoTrasCaeMaximo(props.asignado, props.saldoAplicable),
)

const errorInput = computed(() => {
  const n = parseMontoClpInput(inputTexto.value)
  if (inputTexto.value.trim() === '' || n == null) return null
  if (n < CAE_MONTO_MINIMO) return `El monto mínimo es ${fmtMontoClp(CAE_MONTO_MINIMO)}.`
  if (n > props.asignado) return `El monto máximo es ${fmtMontoClp(props.asignado)}.`
  return null
})

/** Monto válido pero mayor al saldo: solo aplica hasta el saldo al arancel. */
const avisoTopeSaldo = computed(() => {
  if (errorInput.value) return null
  if (!montoCaeInputValido(montoElegido.value, props.asignado)) return null
  if (montoElegido.value <= props.saldoAplicable) return null
  return `Al arancel UNIACC solo se aplican ${fmtMontoClp(props.saldoAplicable)} (saldo tras becas). El excedente no reduce el copago. Ingresa un monto correcto para continuar.`
})

const montoElegidoValido = computed(() =>
  montoCaeInputValido(montoElegido.value, props.asignado),
)

/** Confirmable solo si está en rango y no supera el saldo aplicable. */
const puedeConfirmarMontoElegido = computed(
  () => montoElegidoValido.value && avisoTopeSaldo.value == null,
)

const caeQueAplicaEnSimulacion = computed(() =>
  montoElegidoValido.value ? Math.min(montoElegido.value, props.saldoAplicable) : 0,
)

const arancelAPagarConElegido = computed(() =>
  Math.max(0, props.saldoAplicable - caeQueAplicaEnSimulacion.value),
)

const arancelAPagarAprobado = computed(() =>
  Math.max(0, props.saldoAplicable - Math.min(montoAprobado.value, props.saldoAplicable)),
)

const chipsFijos = computed(() => chips.value.filter((c) => c.tipo === 'fijo'))
const chipSaldo = computed(() => chips.value.find((c) => c.tipo === 'saldo') ?? null)

const tituloPaso = computed(() => {
  const cambio = modoCambioSesion.value
  switch (paso.value) {
    case 'pregunta':
      return cambio
        ? '¿Quieres cambiar cómo aplicas el arancel CAE?'
        : '¿Quieres ocupar todo el arancel CAE en el arancel UNIACC?'
    case 'confirma_todo':
      return cambio ? 'Confirma el nuevo monto CAE' : 'Confirma el monto CAE'
    case 'elige':
      return cambio ? 'Cambiar monto CAE' : 'Elige el monto CAE'
    case 'aviso':
      return 'Recuerda'
    case 'exito':
      return cambio ? 'Monto CAE actualizado' : 'Monto CAE aprobado'
    default: {
      const _exhaustive: never = paso.value
      return _exhaustive
    }
  }
})

watch(
  () => props.open,
  (abierto) => {
    if (!abierto) return
    modoCambioSesion.value = props.esCambio === true
    const previo =
      modoCambioSesion.value && props.montoPrevio != null && props.montoPrevio > 0
        ? Math.round(props.montoPrevio)
        : 0
    paso.value = 'pregunta'
    montoElegido.value = previo
    montoAprobado.value = previo
    inputTexto.value = previo > 0 ? formatMontoClpInput(previo) : ''
  },
)

function setOpen(v: boolean) {
  emit('update:open', v)
}

function irConfirmaTodo() {
  montoElegido.value = montoMaximoAplicar.value
  paso.value = 'confirma_todo'
}

function irElige() {
  paso.value = 'elige'
  if (!(modoCambioSesion.value && montoElegido.value > 0)) {
    montoElegido.value = 0
    inputTexto.value = ''
  }
}

function seleccionarChip(monto: number) {
  montoElegido.value = monto
  inputTexto.value = formatMontoClpInput(monto)
}

function onInputMonto(raw: string) {
  const parsed = parseMontoClpInput(raw)
  if (parsed == null) {
    inputTexto.value = raw.replace(/[^\d]/g, '')
    montoElegido.value = 0
    return
  }
  inputTexto.value = formatMontoClpInput(parsed)
  montoElegido.value = parsed
}

function usarMontoElegido() {
  if (!montoCaeInputValido(montoElegido.value, props.asignado)) return
  if (montoElegido.value > props.saldoAplicable) return
  if (montoElegido.value < props.saldoAplicable) {
    paso.value = 'aviso'
    return
  }
  registrarAprobacion(montoElegido.value)
}

function registrarAprobacion(monto: number) {
  montoAprobado.value = monto
  emit('confirm', monto)
  paso.value = 'exito'
}

function confirmarTodo() {
  registrarAprobacion(montoMaximoAplicar.value)
}

function confirmarAviso() {
  registrarAprobacion(montoElegido.value)
}

function continuarTrasExito() {
  setOpen(false)
}
</script>

<template>
  <Dialog :open="open" @update:open="setOpen">
    <DialogScrollContent class="max-w-md border-orange-100 sm:max-w-lg">
      <DialogHeader class="text-left">
        <p class="text-xs font-medium uppercase tracking-wide text-zinc-500">Arancel CAE</p>
        <DialogTitle class="text-xl text-zinc-900">
          {{ tituloPaso }}
        </DialogTitle>
        <DialogDescription class="sr-only">
          Selección del monto de Arancel CAE a aplicar en el arancel UNIACC.
        </DialogDescription>
      </DialogHeader>

      <div v-if="paso === 'pregunta'" class="space-y-4 text-sm">
        <div class="overflow-hidden rounded-xl border border-zinc-200">
          <div class="grid grid-cols-1 divide-y divide-zinc-200 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
            <div class="bg-zinc-50 px-3 py-3">
              <p class="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                Monto mínimo a financiar con CAE
              </p>
              <p class="mt-1 text-lg font-semibold tabular-nums text-zinc-900">
                {{ fmtMontoClp(CAE_MONTO_MINIMO) }}
              </p>
            </div>
            <div class="bg-zinc-50 px-3 py-3">
              <p class="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                Monto máximo (asignado)
              </p>
              <p class="mt-1 text-lg font-semibold tabular-nums text-zinc-900">
                {{ fmtMontoClp(asignado) }}
              </p>
            </div>
          </div>
        </div>
        <div class="space-y-2 rounded-xl border border-zinc-200 bg-white px-3 py-3">
          <div class="flex justify-between gap-3">
            <span class="text-zinc-600">Máximo que aplica hoy (tras becas)</span>
            <span class="font-semibold tabular-nums text-zinc-900">{{
              fmtMontoClp(saldoAplicable)
            }}</span>
          </div>
          <div
            v-if="modoCambioSesion && montoPrevio"
            class="flex justify-between gap-3 border-t border-zinc-200 pt-2"
          >
            <span class="text-zinc-600">Monto actual aprobado</span>
            <span class="font-semibold tabular-nums text-zinc-800">{{
              fmtMontoClp(montoPrevio)
            }}</span>
          </div>
        </div>
        <p class="text-xs leading-relaxed text-zinc-500">
          Si eliges “Sí”, aplicamos el máximo posible:
          {{ fmtMontoClp(montoMaximoAplicar) }} (el menor entre CAE asignado y saldo tras becas). Si
          eliges “No”, podrás indicar otro monto (no menor a
          {{ fmtMontoClp(CAE_MONTO_MINIMO) }} ni mayor al asignado).
        </p>
      </div>

      <div v-else-if="paso === 'confirma_todo'" class="space-y-4 text-sm">
        <div class="overflow-hidden rounded-xl border border-zinc-200">
          <div class="grid grid-cols-1 divide-y divide-zinc-200 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
            <div class="bg-zinc-50 px-3 py-3">
              <p class="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                Monto mínimo a financiar con CAE
              </p>
              <p class="mt-1 text-lg font-semibold tabular-nums text-zinc-900">
                {{ fmtMontoClp(CAE_MONTO_MINIMO) }}
              </p>
            </div>
            <div class="bg-zinc-50 px-3 py-3">
              <p class="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                Monto máximo (asignado)
              </p>
              <p class="mt-1 text-lg font-semibold tabular-nums text-zinc-900">
                {{ fmtMontoClp(asignado) }}
              </p>
            </div>
          </div>
        </div>
        <p class="leading-relaxed text-zinc-600">
          Confirmas aplicar el máximo posible al arancel UNIACC (no supera el CAE asignado ni el
          saldo tras becas).
        </p>
        <div class="space-y-2 rounded-xl border border-sky-200 bg-sky-50/80 px-3 py-3">
          <div class="flex justify-between gap-2 text-zinc-600">
            <span>Saldo tras becas</span>
            <span class="tabular-nums">{{ fmtMontoClp(saldoAplicable) }}</span>
          </div>
          <div class="flex justify-between gap-2 text-zinc-600">
            <span>CAE asignado</span>
            <span class="tabular-nums">{{ fmtMontoClp(asignado) }}</span>
          </div>
          <div class="flex justify-between gap-2 font-semibold text-sky-900">
            <span>Monto a aplicar</span>
            <span class="tabular-nums">{{ fmtMontoClp(montoMaximoAplicar) }}</span>
          </div>
          <div
            class="flex justify-between gap-2 border-t border-sky-200 pt-2 text-base font-bold text-uniacc-orange"
          >
            <span>Copago arancel UNIACC</span>
            <span class="tabular-nums">{{ fmtMontoClp(copagoConMaximo) }}</span>
          </div>
          <p
            v-if="copagoConMaximo > 0"
            class="border-t border-sky-200 pt-2 text-xs leading-relaxed text-sky-900"
          >
            El CAE asignado no cubre todo el saldo tras becas; la diferencia queda como arancel por
            pagar.
          </p>
        </div>
      </div>

      <div v-else-if="paso === 'elige'" class="space-y-5">
        <div class="overflow-hidden rounded-xl border border-zinc-200">
          <div class="grid grid-cols-1 divide-y divide-zinc-200 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
            <div class="bg-zinc-50 px-3 py-3">
              <p class="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                Monto mínimo a financiar con CAE
              </p>
              <p class="mt-1 text-lg font-semibold tabular-nums text-zinc-900">
                {{ fmtMontoClp(CAE_MONTO_MINIMO) }}
              </p>
            </div>
            <div class="bg-zinc-50 px-3 py-3">
              <p class="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                Monto máximo (asignado)
              </p>
              <p class="mt-1 text-lg font-semibold tabular-nums text-zinc-900">
                {{ fmtMontoClp(asignado) }}
              </p>
            </div>
          </div>
          <p class="border-t border-zinc-200 bg-white px-3 py-2 text-xs leading-relaxed text-zinc-500">
            Solo se aceptan montos entre esos límites. Si eliges menos que el saldo tras becas, la
            diferencia queda como copago del arancel UNIACC.
          </p>
        </div>

        <div class="space-y-2">
          <p class="text-sm font-medium text-zinc-900">1. Elige un monto sugerido</p>
          <div class="flex flex-wrap gap-2">
            <Button
              v-for="chip in chipsFijos"
              :key="`fijo-${chip.monto}`"
              type="button"
              variant="outline"
              class="h-10 cursor-pointer rounded-lg border-zinc-300 px-4 text-sm font-medium text-zinc-900"
              :class="
                montoElegido === chip.monto
                  ? 'border-uniacc-orange bg-orange-50 text-uniacc-orange ring-1 ring-uniacc-orange/40'
                  : 'hover:border-zinc-400'
              "
              @click="seleccionarChip(chip.monto)"
            >
              {{ chip.label }}
            </Button>
            <Button
              v-if="chipSaldo"
              type="button"
              variant="outline"
              class="h-10 cursor-pointer rounded-lg border-zinc-300 px-4 text-sm font-medium text-zinc-900"
              :class="
                montoElegido === chipSaldo.monto
                  ? 'border-uniacc-orange bg-orange-50 text-uniacc-orange ring-1 ring-uniacc-orange/40'
                  : 'hover:border-zinc-400'
              "
              @click="seleccionarChip(chipSaldo.monto)"
            >
              {{ chipSaldo.label }}
            </Button>
          </div>
        </div>

        <div class="space-y-2">
          <Label for="cae-monto-manual" class="text-sm font-medium text-zinc-900">
            2. O escribe otro monto
          </Label>
          <Input
            id="cae-monto-manual"
            inputmode="numeric"
            autocomplete="off"
            :model-value="inputTexto"
            :placeholder="`Entre ${fmtMontoClp(CAE_MONTO_MINIMO)} y ${fmtMontoClp(asignado)}`"
            class="h-11 tabular-nums text-base"
            :aria-invalid="errorInput ? true : undefined"
            @update:model-value="(v) => onInputMonto(String(v ?? ''))"
          />
          <p v-if="errorInput" class="text-xs font-medium text-red-700" role="alert">
            {{ errorInput }}
          </p>
          <p v-else-if="avisoTopeSaldo" class="text-xs font-medium text-amber-800" role="status">
            {{ avisoTopeSaldo }}
          </p>
          <p v-else class="text-xs text-zinc-500">Solo números. Se formatean con puntos de miles.</p>
        </div>

        <div
          class="space-y-2 rounded-xl border px-3 py-3 text-sm"
          :class="
            avisoTopeSaldo
              ? 'border-amber-200 bg-amber-50/90'
              : 'border-sky-200 bg-sky-50/90'
          "
          aria-live="polite"
        >
          <p
            class="text-[11px] font-semibold uppercase tracking-wide"
            :class="avisoTopeSaldo ? 'text-amber-900' : 'text-sky-900'"
          >
            3. Simulación en línea — copago arancel UNIACC
          </p>
          <div class="flex justify-between gap-2 text-zinc-600">
            <span>Saldo tras becas</span>
            <span class="tabular-nums">{{ fmtMontoClp(saldoAplicable) }}</span>
          </div>
          <div class="flex justify-between gap-2 text-zinc-600">
            <span>− Monto CAE que aplica</span>
            <span class="tabular-nums">
              {{ montoElegidoValido ? fmtMontoClp(caeQueAplicaEnSimulacion) : '—' }}
            </span>
          </div>
          <div
            class="flex justify-between gap-2 border-t pt-2 text-base font-bold text-uniacc-orange"
            :class="avisoTopeSaldo ? 'border-amber-200' : 'border-sky-200'"
          >
            <span>Copago arancel UNIACC</span>
            <span class="tabular-nums">
              {{ montoElegidoValido ? fmtMontoClp(arancelAPagarConElegido) : '—' }}
            </span>
          </div>
          <p v-if="avisoTopeSaldo" class="text-xs leading-relaxed text-amber-900">
            {{ avisoTopeSaldo }}
          </p>
          <p v-else-if="!montoElegidoValido" class="text-xs text-zinc-500">
            Elige o escribe un monto válido para ver el copago.
          </p>
        </div>
      </div>

      <div v-else-if="paso === 'aviso'" class="space-y-3 text-sm">
        <p class="leading-relaxed text-zinc-600">
          Si eliges menos del total CAE, la diferencia se verá reflejada en el
          <strong>arancel a pagar</strong>.
        </p>
        <div class="space-y-2 rounded-lg border border-orange-200 bg-orange-50 px-3 py-3">
          <div class="flex justify-between gap-2">
            <span>Monto CAE seleccionado</span>
            <span class="font-semibold tabular-nums">{{ fmtMontoClp(montoElegido) }}</span>
          </div>
          <div class="flex justify-between gap-2 text-zinc-600">
            <span>Total aplicable</span>
            <span class="tabular-nums">{{ fmtMontoClp(saldoAplicable) }}</span>
          </div>
          <div
            class="flex justify-between gap-2 border-t border-orange-200 pt-2 font-semibold text-uniacc-orange"
          >
            <span>Arancel a pagar</span>
            <span class="tabular-nums">{{ fmtMontoClp(arancelAPagarConElegido) }}</span>
          </div>
        </div>
      </div>

      <div v-else class="space-y-3 text-sm">
        <div class="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-3">
          <div class="flex justify-between gap-2">
            <span>Asignado</span>
            <span class="tabular-nums">{{ fmtMontoClp(asignado) }}</span>
          </div>
          <div class="flex justify-between gap-2 font-semibold text-emerald-800">
            <span>Monto aprobado</span>
            <span class="tabular-nums">{{ fmtMontoClp(montoAprobado) }}</span>
          </div>
          <div
            class="flex justify-between gap-2 border-t border-emerald-200 pt-2 font-semibold text-uniacc-orange"
          >
            <span>Arancel a pagar</span>
            <span class="tabular-nums">{{ fmtMontoClp(arancelAPagarAprobado) }}</span>
          </div>
        </div>
      </div>

      <DialogFooter class="gap-2 sm:justify-end">
        <template v-if="paso === 'pregunta'">
          <Button type="button" variant="outline" class="cursor-pointer" @click="irElige">
            No
          </Button>
          <Button
            type="button"
            class="cursor-pointer bg-uniacc-orange hover:bg-uniacc-orange/90"
            @click="irConfirmaTodo"
          >
            Sí, usar todo lo aplicable
          </Button>
        </template>
        <template v-else-if="paso === 'confirma_todo'">
          <Button type="button" variant="outline" class="cursor-pointer" @click="paso = 'pregunta'">
            Volver
          </Button>
          <Button
            type="button"
            class="cursor-pointer bg-uniacc-orange hover:bg-uniacc-orange/90"
            @click="confirmarTodo"
          >
            {{ modoCambioSesion ? 'Actualizar monto' : 'Confirmar' }}
          </Button>
        </template>
        <template v-else-if="paso === 'elige'">
          <Button type="button" variant="outline" class="cursor-pointer" @click="paso = 'pregunta'">
            Volver
          </Button>
          <Button
            type="button"
            class="cursor-pointer bg-uniacc-orange hover:bg-uniacc-orange/90"
            :disabled="!puedeConfirmarMontoElegido"
            @click="usarMontoElegido"
          >
            {{ modoCambioSesion ? 'Actualizar monto' : 'Usar este monto' }}
          </Button>
        </template>
        <template v-else-if="paso === 'aviso'">
          <Button type="button" variant="outline" class="cursor-pointer" @click="paso = 'elige'">
            Volver
          </Button>
          <Button
            type="button"
            class="cursor-pointer bg-uniacc-orange hover:bg-uniacc-orange/90"
            @click="confirmarAviso"
          >
            Entiendo, continuar
          </Button>
        </template>
        <template v-else>
          <Button
            type="button"
            class="cursor-pointer bg-uniacc-orange hover:bg-uniacc-orange/90"
            @click="continuarTrasExito"
          >
            Continuar
          </Button>
        </template>
      </DialogFooter>
    </DialogScrollContent>
  </Dialog>
</template>
