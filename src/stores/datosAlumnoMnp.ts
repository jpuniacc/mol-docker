import { defineStore } from 'pinia'

import { esEstadoAcademicoVigente } from '@/constants/accesoMnp'
import { esCodcliArancelDiferenciado } from '@/constants/arancelDiferenciado'
import {
  esFuenteReintegroCartera,
  fueraCarteraDesdeEstado,
} from '@/constants/carteraOficial'
import { estadoCarteraOficial } from '@/services/carteraOficialApi'
import { supabase } from '@/services/supabaseClient'
import type { MnpDatosAlumnosRow } from '@/types/supabase'
import { preferirFilasConPlanRematricula } from '@/utils/preferirFilasConPlanRematricula'

/** Parte local del usuario → correo institucional (minúsculas, alineado al ETL). */
export function emailInstitucionalDesdeUsername(username: string): string {
  return `${username.trim().toLowerCase()}@uniacc.edu`
}

export const useDatosAlumnoMnpStore = defineStore('datosAlumnoMnp', {
  state: () => ({
    loading: false,
    error: null as string | null,
    filas: [] as MnpDatosAlumnosRow[],
    /** true = ausente del Excel oficial o excluido MOL (SUBDERE). */
    fueraCarteraOficial: false,
    /** true = RUT marcado excluido_mol (Beca SUBDERE). */
    excluidoMol: false,
    /** true = hay filas MNP y ninguna está VIGENTE. */
    accesoBloqueadoNoVigente: false,
    /** true = las carreras vigentes son solo arancel diferenciado. */
    accesoBloqueadoArancelDiferenciado: false,
  }),
  getters: {
    primeraFila: (s) => s.filas[0] ?? null,
    cantidadRegistros: (s) => s.filas.length,
  },
  actions: {
    reset() {
      this.loading = false
      this.error = null
      this.filas = []
      this.fueraCarteraOficial = false
      this.excluidoMol = false
      this.accesoBloqueadoNoVigente = false
      this.accesoBloqueadoArancelDiferenciado = false
    },

    async verificarCarteraOficial(): Promise<void> {
      const rut = this.filas[0]?.rut_alumno
      if (!rut) {
        this.fueraCarteraOficial = false
        this.excluidoMol = false
        return
      }
      const estado = await estadoCarteraOficial(rut)
      this.excluidoMol = estado.excluidoMol
      this.fueraCarteraOficial = fueraCarteraDesdeEstado(estado)
    },

    /**
     * Si el RUT tiene varias carreras en MNP, deja las que ya tienen
     * fila en consolidado de rematrícula (evita reintegro Guiones → Videojuegos).
     */
    async filtrarFilasConPlanRematricula(
      filas: MnpDatosAlumnosRow[],
    ): Promise<MnpDatosAlumnosRow[]> {
      if (filas.length <= 1) return filas
      const codclis = [
        ...new Set(filas.map((f) => (f.codcli ?? '').trim()).filter((c) => c.length > 0)),
      ]
      if (codclis.length === 0) return filas
      const { data, error } = await supabase
        .from('mnp_mv_plan_pagos_consolidado')
        .select('codcli')
        .in('codcli', codclis)
      if (error || !data?.length) return filas
      return preferirFilasConPlanRematricula(
        filas,
        data.map((r) => String((r as { codcli?: string }).codcli ?? '')),
      )
    },

    /**
     * Todas las filas de `mnp_datos_alumnos` con ese `email_institucional`.
     * Solo para usuarios sin fila en `mv_usuario` (p. ej. Pixarron).
     */
    async fetchSiSinMvUsuario(
      username: string | null | undefined,
      tieneMvUsuario: boolean,
    ): Promise<void> {
      if (tieneMvUsuario || !username?.trim()) {
        this.reset()
        return
      }
      this.loading = true
      this.error = null
      this.accesoBloqueadoNoVigente = false
      this.accesoBloqueadoArancelDiferenciado = false
      this.fueraCarteraOficial = false
      this.excluidoMol = false
      const email = emailInstitucionalDesdeUsername(username)
      try {
        const { data, error } = await supabase
          .from('mnp_datos_alumnos')
          .select('*')
          .eq('email_institucional', email)
        //.eq('estado_academico', 'VIGENTE')
        if (error) {
          this.error = error.message
          this.filas = []
          return
        }
        const todas = (data as MnpDatosAlumnosRow[]) ?? []
        const vigentes = todas.filter((fila) => esEstadoAcademicoVigente(fila.estado_academico))
        if (todas.length > 0 && vigentes.length === 0) {
          this.filas = todas
          this.accesoBloqueadoNoVigente = true
          this.accesoBloqueadoArancelDiferenciado = false
          await this.verificarCarteraOficial()
          // Campaña reintegro: estado real suele ser SUSPENDIDO en U+; la cartera oficial habilita ingreso.
          const cartera = await estadoCarteraOficial(todas[0]?.rut_alumno)
          if (
            cartera.carteraCargada &&
            cartera.enCartera &&
            !cartera.excluidoMol &&
            esFuenteReintegroCartera(cartera.fuente)
          ) {
            const sinArancelDiferenciado = todas.filter(
              (fila) => !esCodcliArancelDiferenciado(fila.codcli),
            )
            if (sinArancelDiferenciado.length === 0) {
              this.accesoBloqueadoNoVigente = false
              this.accesoBloqueadoArancelDiferenciado = true
              this.filas = todas
              return
            }
            this.accesoBloqueadoNoVigente = false
            this.accesoBloqueadoArancelDiferenciado = false
            this.filas = await this.filtrarFilasConPlanRematricula(sinArancelDiferenciado)
            this.excluidoMol = cartera.excluidoMol
            this.fueraCarteraOficial = fueraCarteraDesdeEstado(cartera)
            return
          }
          return
        }
        const sinArancelDiferenciado = vigentes.filter(
          (fila) => !esCodcliArancelDiferenciado(fila.codcli),
        )
        if (vigentes.length > 0 && sinArancelDiferenciado.length === 0) {
          this.filas = vigentes
          this.accesoBloqueadoNoVigente = false
          this.accesoBloqueadoArancelDiferenciado = true
          return
        }
        this.accesoBloqueadoNoVigente = false
        this.accesoBloqueadoArancelDiferenciado = false
        this.filas = await this.filtrarFilasConPlanRematricula(sinArancelDiferenciado)
        if (this.filas.length > 0) {
          await this.verificarCarteraOficial()
        } else {
          this.fueraCarteraOficial = false
          this.excluidoMol = false
        }
      } finally {
        this.loading = false
      }
    },
  },
})
