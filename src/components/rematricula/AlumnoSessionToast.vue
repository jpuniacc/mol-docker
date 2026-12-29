<script setup lang="ts">
import { CheckCircle2, Clock, LogOut, RefreshCw } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { useAlumnoSession } from '@/composables/useAlumnoSession'

const {
  esFuncionario,
  estadoToast,
  tiempoFormateado,
  progresoPorcentaje,
  renovando,
  renovarAhora,
  descartarAvisoMaximo,
  cerrarSesionManual,
} = useAlumnoSession()
</script>

<template>
  <Transition name="fade">
    <div
      v-if="estadoToast !== 'oculto'"
      role="alert"
      aria-live="assertive"
      class="fixed top-3 left-3 right-3 z-50 sm:top-auto sm:left-auto sm:bottom-5 sm:right-5 sm:w-[380px]"
    >
      <div
        class="overflow-hidden rounded-lg border bg-white shadow-lg"
        :class="{
          'border-amber-300': estadoToast === 'inactividad' || estadoToast === 'maximo',
          'border-emerald-300': estadoToast === 'renovada',
        }"
      >
        <div class="p-4">
          <template v-if="estadoToast === 'inactividad'">
            <div class="flex items-start gap-3">
              <Clock class="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
              <div class="min-w-0 flex-1">
                <p class="text-sm font-semibold text-zinc-900">Tu sesión está por cerrarse</p>
                <p class="mt-1 text-xs leading-relaxed text-zinc-600">
                  Por seguridad, cerraremos tu sesión en
                  <span class="font-semibold tabular-nums text-zinc-900">{{ tiempoFormateado }}</span>
                  si no hay actividad.
                </p>
                <div class="mt-3 flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    :disabled="renovando"
                    @click="renovarAhora"
                  >
                    <RefreshCw
                      class="mr-1.5 h-3.5 w-3.5"
                      :class="{ 'animate-spin': renovando }"
                      aria-hidden="true"
                    />
                    Seguir conectado
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    :disabled="renovando"
                    @click="cerrarSesionManual"
                  >
                    <LogOut class="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    Cerrar sesión
                  </Button>
                </div>
              </div>
            </div>
          </template>

          <template v-else-if="estadoToast === 'maximo'">
            <div class="flex items-start gap-3">
              <Clock class="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
              <div class="min-w-0 flex-1">
                <p class="text-sm font-semibold text-zinc-900">Tu sesión terminará pronto</p>
                <p v-if="esFuncionario" class="mt-1 text-xs leading-relaxed text-zinc-600">
                  Llevas casi 8 horas conectado. Tu sesión se cerrará en
                  <span class="font-semibold tabular-nums text-zinc-900">{{ tiempoFormateado }}</span>.
                </p>
                <p v-else class="mt-1 text-xs leading-relaxed text-zinc-600">
                  Llevas casi 2 horas conectado. Tu sesión se cerrará en
                  <span class="font-semibold tabular-nums text-zinc-900">{{ tiempoFormateado }}</span>.
                  Tu avance queda guardado y podrás volver a ingresar.
                </p>
                <div class="mt-3 flex items-center gap-2">
                  <Button size="sm" variant="outline" @click="descartarAvisoMaximo">
                    Entendido
                  </Button>
                </div>
              </div>
            </div>
          </template>

          <template v-else-if="estadoToast === 'renovada'">
            <div class="flex items-start gap-3">
              <CheckCircle2 class="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
              <div class="min-w-0 flex-1">
                <p class="text-sm font-semibold text-zinc-900">Sesión renovada</p>
                <p class="mt-1 text-xs leading-relaxed text-zinc-600">
                  {{ esFuncionario ? 'Puedes seguir trabajando.' : 'Puedes seguir con tu rematrícula.' }}
                </p>
              </div>
            </div>
          </template>
        </div>

        <div
          v-if="estadoToast === 'inactividad' || estadoToast === 'maximo'"
          class="h-1.5 w-full bg-zinc-100"
        >
          <div
            class="h-full bg-amber-500 transition-[width] duration-1000 ease-linear"
            :style="{ width: `${progresoPorcentaje}%` }"
          />
        </div>
      </div>
    </div>
  </Transition>
</template>
