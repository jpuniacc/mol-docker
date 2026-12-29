<script setup lang="ts">
import { useErrorStore } from './stores/error'
import { computed, onErrorCaptured } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from './stores/auth'
import { useDatosAlumnoMnpStore } from './stores/datosAlumnoMnp'

import 'vue-sonner/style.css'
import Toaster from '@/components/ui/toast/Toaster.vue'
import { Toaster as Sonner } from 'vue-sonner'
import AlumnoSessionToast from '@/components/rematricula/AlumnoSessionToast.vue'

onErrorCaptured((error) => {
  useErrorStore().setError({ error })
})

const auth = useAuthStore()
const datosMnp = useDatosAlumnoMnpStore()
const router = useRouter()
const restauracionPendiente = computed(
  () => auth.esAlumno && Boolean(datosMnp.error) && datosMnp.cantidadRegistros === 0,
)

function reintentarRestauracion() {
  window.location.reload()
}

function cerrarSesionRestauracion() {
  auth.logout()
  void router.replace({ name: 'login' })
}
</script>

<template>
  <div class="min-h-svh bg-zinc-100">
    <Toaster />
    <Sonner position="top-center" expand richColors />
    <AlumnoSessionToast />

    <div
      v-if="restauracionPendiente"
      role="alert"
      class="fixed inset-0 z-[100] flex items-center justify-center bg-white p-6"
    >
      <div class="max-w-md space-y-4 text-center">
        <p class="text-lg font-semibold">No pudimos cargar tus datos</p>
        <p>Tu sesión sigue activa. Intenta de nuevo en unos momentos.</p>
        <div class="flex justify-center gap-3">
          <button type="button" class="rounded bg-zinc-900 px-4 py-2 text-white" @click="reintentarRestauracion">
            Reintentar
          </button>
          <button type="button" class="rounded border px-4 py-2" @click="cerrarSesionRestauracion">
            Cerrar sesión
          </button>
        </div>
      </div>
    </div>

    <RouterView v-slot="{ Component, route }">
      <Transition name="fade" mode="out-in">
        <div :key="route.fullPath" class="min-h-svh">
          <component :is="Component" />
        </div>
      </Transition>
    </RouterView>
  </div>
</template>

<style>
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
