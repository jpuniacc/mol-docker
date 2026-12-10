# Handoff — CAE CTADOC 21, USUARIO ficha MOL, TuFirma Preprod (2026-12-09/10)

**Ramas:** `dev` en `mol-docker` y `uniacc-api-docker`  
**Contexto chat:** rematrícula TEST (Ghislaine) + caso prod Camilo Webpay nov.

Responder en **español**. Commits listados al final (se completan al cerrar el PR de commits).

---

## 1. Problemas y lógica

### A) CAE sin cuota documento (`CTADOC` 21)
Al grabar matrícula con beneficio CAE (`CODBEN` 4, `FPAGOGENERADA` 21), el SP solo insertaba `CTAPAG`/`CTADEP` y **no** la fila `MT_CTADOC` tipodoc **21** en la misma `NUM_OPERACION`. En PROD esa cuota existe al matricular y, al pagar, U+ la mueve dejando `NUM_OPERACION2`.

**Lógica del fix:** en `SP_MOL_GRABAR_PLAN_PAGOS`, tras los CTAPAG de beneficios, insertar `MT_CTADOC` 21 cuando `MT_BENEFICIO.FPAGOGENERADA = 21`, mismo folio/`NUM_OPERACION`/`USUARIO` caja MOL. Además upsert POSBEN sin rechazar si ya venía en estado ≠ 2 (MOL manda al grabar).

### B) CAE con `APLICABLE` incorrecto / sin `CODBEN` en pagaré
- Front: `lineasBeneficioPagare` quitaba el `CODBEN` del CAE → el SP no lo veía en `@beneficios`.
- API post-firma: `beneficiosDelPlan` / `beneficiosDelPago` hardcodeaban `aplicable: 1`. Casuística POSBEN: **CAE = 2**, becas/dctos = 1.

**Lógica del fix:** conservar `CODBEN` 4 en pagaré; al armar beneficios usar `aplicable = codben === 4 ? 2 : 1` (front `grabarPlanPagosApi` + API `matricular-contrato-firmado`).

### C) `MT_ALUMNO.USUARIO` quedaba en `MOL`
`SP_MOL_ACTUALIZA_MATRICULA_FIRMADA` no recibía usuario. Control sí iba con `69065`/`68678`, la ficha no.

**Lógica del fix:** SP con `@USUARIO VARCHAR(8)`; API pasa `USUARIO_CAJA_MOL[ambiente]` (test `69065`, prod `68678`) al cerrar ficha tras grabar.

### D) TuFirma Staging 503
Default/fallback de cliente apuntaba a Staging. Migración operativa a **Preprod v3**.

**Lógica del fix:** fallback `https://api.preprod.v3.tufirma.digital/api` (sigue ganando `TU_FIRMA_BASE_URL` si está definida).

### E) Caso Camilo (ya en commits previos)
Webpay nov `$200k` vs borrador dic `$225k` → API rechaza post-firma. Congelar monto: mol `a6a8a0a`, api `13515ad`. Remedio ops Camilo 2026-12-10. Mejora futura acordada (brainstorm): **auto-sanar con monto tx** (aún no implementada).

---

## 2. Artefactos

| Pieza | Ubicación |
|-------|-----------|
| Spec CTADOC 21 | `docs/superpowers/specs/2026-12-09-cae-ctadoc-cuota-grab-design.md` |
| Plan CTADOC 21 | `docs/superpowers/plans/2026-12-09-cae-ctadoc-cuota-grab.md` |
| Migration SP grabar | `docs/SP a U+/migrations/2026-12-09-sp-mol-grabar-cae-ctadoc21.sql` |
| Backup pre-cambio | `docs/SP a U+/migrations/2026-12-09-sp-mol-grabar-BACKUP-pre-cae-ctadoc.sql` |
| Migration SP ficha USUARIO | `docs/SP a U+/migrations/2026-12-09-sp-mol-actualiza-matricula-usuario.sql` |
| SP canónico repo | `docs/SP a U+/sp_mol_grabar_plan_pagos.sql` |

**Aplicado en TEST_UNIACC** (no PROD todavía salvo TuFirma/env): SP grabar CTADOC21 + SP ficha USUARIO.

---

## 3. Commits (rellenar SHAs)

| Repo | SHA | Mensaje / lógica |
|------|-----|------------------|
| uniacc-api-docker | _(pendiente)_ | CAE `APLICABLE=2` en plan post-firma |
| uniacc-api-docker | _(pendiente)_ | `USUARIO` caja MOL → SP ficha |
| uniacc-api-docker | _(pendiente)_ | TuFirma default Preprod |
| mol-docker | _(pendiente)_ | CAE CODBEN/APLICABLE en grabado front |
| mol-docker | _(pendiente)_ | SP CTADOC 21 + docs/migrations |
| mol-docker | _(pendiente)_ | SP ficha USUARIO migration |
| mol-docker | `a6a8a0a` | (previo) congelar dto/monto Webpay |
| uniacc-api-docker | `13515ad` | (previo) rechazar grabado si diverge Webpay |

---

## 4. Fuera de este paquete (working tree sucio, no incluido)

CAE monto selección UI, sync borrador sesión huérfana, discapacidad step, scripts reintegros, `docs/cursor-chat-recovery`, `backups/`, etc. Quedan locales hasta otro commit.
