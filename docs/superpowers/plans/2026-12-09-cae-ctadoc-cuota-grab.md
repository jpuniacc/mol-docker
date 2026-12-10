# CAE CTADOC 21 al grabar — Implementation Plan

> **For agentic workers:** Implement task-by-task. Steps use checkbox syntax.

**Goal:** Que `sp_mol_grabar_plan_pagos` en U+ TEST inserte la cuota `MT_CTADOC` tipo 21 al grabar un beneficio CAE (`FPAGOGENERADA=21`).

**Architecture:** Un `INSERT…SELECT` tras el `INSERT MT_CTAPAG` de `@beneficios`, filtrado por `MT_BENEFICIO.FPAGOGENERADA = 21`. Misma forma de columnas que las cuotas pagaré 14 del SP.

**Tech Stack:** SQL Server (`TEST_UNIACC`), script versionado en `docs/SP a U+/`, migración ALTER en `uniacc-api-docker` si aplica.

**Spec:** `docs/superpowers/specs/2026-12-09-cae-ctadoc-cuota-grab-design.md`

## Global Constraints

- Solo ambiente **TEST** en este ciclo.
- No generar `CTADOC` para 373.
- No tocar movimiento de pago / `NUM_OPERACION2`.

---

### Task 1: Actualizar fuente del SP + script ALTER TEST

**Files:**
- Modify: `docs/SP a U+/sp_mol_grabar_plan_pagos.sql` (bloque beneficios)
- Create: `docs/SP a U+/migrations/2026-12-09-sp-mol-grabar-cae-ctadoc21.sql` (ALTER aplicable en TEST)

- [ ] Insertar `CTADOC` 21 tras `CTAPAG` de beneficios
- [ ] Guardar script ALTER con comentario de rollback
- [ ] Aplicar en `TEST_UNIACC`
- [ ] Verificar definición del SP contiene el nuevo INSERT
- [ ] (Ops) Insert de reparación en op de prueba **o** re-grabar limpio y chequear `CTADOC=21`

### Task 2: Documentar verificación

**Files:**
- Modify: `docs/SP a U+/grabacion-erp-sp-plan-pagos.md` o casuística (nota corta: CAE genera `CTADOC` 21 al matricular)

- [ ] Nota de una línea en la doc de grabación
