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

## 3. Commits (`dev`, 2026-12-10 10:51 CLT)

Formato en código/SQL: `YYYYMMDD JPS flujo …, porque …; commit <sha>`.

```
20261210 JPS flujo post-firma CAE APLICABLE=2 (CODBEN 4), porque POSBEN casuística exige 2 y hardcodeábamos 1; commit b63d635
20261210 JPS flujo cierre ficha USUARIO caja MOL (69065/68678) a SP, porque MT_ALUMNO quedaba en "MOL"; commit 5a5810a
20261210 JPS flujo firma TuFirma fallback Preprod v3, porque Staging devolvía 503; commit 0128b96
20261210 JPS flujo grabado front CAE con CODBEN 4 + APLICABLE 2, porque el pagaré sacaba el código y el SP no veía el beneficio; commit 12c6246
20261210 JPS flujo SP grabar inserta CTADOC 21 + upsert POSBEN, porque faltaba la cuota CAE en la op de matrícula; commit 6ca892b
20261210 JPS flujo SP ficha @USUARIO + handoff, porque la ficha no persistía caja MOL; commit ab5dc23
20261210 JPS docs agent tabla SHAs; commit f1ab98c
20261202 JPS (previo) congelar dto/monto Webpay entre meses; commit a6a8a0a
20261202 JPS (previo) API rechaza grabado si monto ≠ Webpay; commit 13515ad
```

| Repo | SHA | Fecha | Asunto |
|------|-----|-------|--------|
| uniacc-api-docker | `b63d635` | 2026-12-10 10:51:15 -0300 | CAE APLICABLE=2 post-firma |
| uniacc-api-docker | `5a5810a` | 2026-12-10 10:51:15 -0300 | USUARIO → SP ficha |
| uniacc-api-docker | `0128b96` | 2026-12-10 10:51:15 -0300 | TuFirma Preprod |
| mol-docker | `12c6246` | 2026-12-10 10:51:22 -0300 | CAE CODBEN/APLICABLE front |
| mol-docker | `6ca892b` | 2026-12-10 10:51:22 -0300 | SP CTADOC 21 |
| mol-docker | `ab5dc23` | 2026-12-10 10:51:22 -0300 | SP ficha USUARIO |
| mol-docker | `f1ab98c` | 2026-12-10 10:51:28 -0300 | docs SHAs |
| mol-docker | `a6a8a0a` | (previo) | congelar Webpay |
| uniacc-api-docker | `13515ad` | (previo) | rechazar diverge Webpay |

---

## 4. Paquete follow-up 2026-12-15 (dev → qa/main)

### F) Mirror vacío / codcli académico vs RUT
Verificación CAE leía solo mirror; refresh ERP usaba `codcli` MOL (p.ej. `20241PSIC1VR057`) pero `MT_POSBEN.CODCLI` es RUT sin DV → 0 filas → “en espera” pese a CAE en U+ Test.

**Lógica del fix:** `POST /estado-cae-alumnos/refresh` resuelve RUT desde progreso/body; front tras `pendiente_resolucion` refresca con `rutAlumno` y muestra “Cargando tus beneficios…”.

### G) Copago $0 mentiroso al “usar todo el CAE”
Si CAE asignado < saldo tras becas, el modal confirmaba copago `$0` hardcodeado y el resumen luego mostraba resto (caso Bárbara 268.032).

**Lógica del fix:** aplicar `min(asignado, saldo)` y mostrar copago real.

```
20261215 JPS flujo API refresh POSBEN mirror por RUT, porque codcli académico no matchea MT_POSBEN; commit 9a647f9
20261215 JPS flujo CAE monto UI + refresh front + copago real, porque espera falsa y copago $0 incorrecto; commit 155e753
```

| Repo | SHA | Asunto |
|------|-----|--------|
| uniacc-api-docker | `9a647f9` | refresh POSBEN por RUT |
| mol-docker | `155e753` | CAE monto UI, refresh, copago |

## 5. Aún fuera de este paquete (working tree)

Discapacidad step, scripts reintegros, `docs/cursor-chat-recovery`, `backups/`, specs/plans CAE sin cablear, etc.
