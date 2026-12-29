import './assets/index.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'
import { useAuthStore } from './stores/auth'
import { installJwtFetchInterceptor } from './services/jwtFetchInterceptor'
import { restaurarAuditoriaTrasRecarga } from './services/sessionLog'
import { useMockContactoOtpUiStore } from './stores/mockContactoOtpUi'
import { useMatriculaAlumnoContextStore } from './stores/matriculaAlumnoContext'
import { useMockMatriculaContextStore } from './stores/mockMatriculaContext'
import { logMockContactoOtp } from './utils/mockContactoOtpDebug'

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
installJwtFetchInterceptor()

void (async () => {
  logMockContactoOtp('boot.inicio')
  useMockContactoOtpUiStore().resetAll()
  await useAuthStore().hydrateFromStorage()
  useMockMatriculaContextStore().hydrateFromSessionStorage()
  useMatriculaAlumnoContextStore().hydrateFromSessionStorage()
  restaurarAuditoriaTrasRecarga(useAuthStore().sessionLogId)
  logMockContactoOtp('boot.listo')
  app.use(router)
  app.mount('#app')
})()
