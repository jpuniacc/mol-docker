# CAE: cuota `MT_CTADOC` 21 al grabar plan — Design

Fecha: 2026-12-09  
Proyecto: `uniacc-api-docker` / SP `dbo.sp_mol_grabar_plan_pagos` (U+ **TEST** primero)  
Estado: aprobado para plan/implementación

## Goal

Al matricular con CAE, además de `MT_CTAPAG` tipo **21** y `MT_CTADEP` hacia boleta 41, debe existir la **cuota CAE** en `MT_CTADOC`:

- `CTADOC = 21`
- mismo `NUM_OPERACION` que el control de matrícula
- `NUM_OPERACION2` NULL (se llena después, cuando U+ mueve el documento al pagar)
- `CTADOCNUM = {corrpag}01` (ej. header `90121413034` → cuota `9012141303401`)
- `CUOTA = 1`, `NUMCUOT = 1`
- `MONTO = SALDO =` monto CAE del `@beneficios`
- `ESTADO = 2`

Así `SELECT * FROM MT_CTADOC WHERE NUM_OPERACION = @op` muestra la cuota CAE al momento del grabado (como en PROD recién matriculado).

## Evidence

| Momento | Patrón PROD |
| --- | --- |
| Post-matrícula, sin cobro CAE | `CTADOC=21` en la **misma** op que `MT_CONTROL_MATRICULA`; `NUM_OPERACION2` NULL; saldo = monto; estado 2 (ej. op `986727`) |
| Tras pago | Fila **movida** a otra op; `NUM_OPERACION2` = op de matrícula; saldo 0; estado 1 (ej. Ghislaine `968162` → `NUM_OPERACION2=932194`) |

Test op **983958** (Ghislaine 2027-1): tiene `CTAPAG` 21 + `CTADEP`, **falta** `CTADOC` 21. Causa: el SP solo inserta `CTAPAG`/`CTADEP` para `@beneficios`, no `CTADOC`.

## Non-goals

- No generar `CTADOC` para beneficios 373 (becas/dctos); en PROD no es el patrón habitual.
- No simular el movimiento de pago (`NUM_OPERACION` → otra op / `NUM_OPERACION2`).
- No cambiar montos, `APLICABLE`, ni `POSBEN`.
- No desplegar el cambio de SP en **PROD** en este ciclo (solo TEST hasta validar).

## Approach (aprobado)

**Un solo cambio en** `dbo.sp_mol_grabar_plan_pagos` (TEST):

Después del `INSERT INTO MT_CTAPAG … FROM @beneficios` (y antes o junto al `INSERT MT_CTADEP` de beneficios), agregar:

```sql
INSERT INTO dbo.MT_CTADOC (
    CTADOC, CTADOCNUM, CUOTA, NUMCUOT, CODCLI, CODAPOD, CODCARR,
    MONTO, SALDO, SALDO_AD, ESTADO, RECIBIDO, CONTRATO, CAJA,
    CTATRANS, FECVEN, VCTOORI, FECDEUDA, FECREP, UBICACION, TIPOCARR,
    ANO, PERIODO, GASTOSOP, USUARIO, CODBAN, NUM_OPERACION,
    FECREG, FECHA, SEDE, jornada
)
SELECT
    21,
    CAST(CAST(b.corrpag AS varchar(20)) + '01' AS decimal(20, 0)),
    1, 1,
    @codcli, @codapod_boleta, @codcarr,
    b.monto, b.monto, 0, 2, 'S', @contrato, @caja,
    b.corrpag,
    DATEFROMPARTS(@ano, 12, 31),  -- FECVEN / VCTOORI alineado a muestras PROD
    DATEFROMPARTS(@ano, 12, 31),
    @hoy, @hoy, 1, 1,
    @ano, @periodo, 0, @usuario, 0, @num_operacion,
    @fecreg_caja, @hoy, 'STGO', @jornada
FROM @beneficios b
INNER JOIN dbo.MT_BENEFICIO ben ON ben.CODBEN = b.codben
WHERE ben.FPAGOGENERADA = 21;
```

Filtro por `FPAGOGENERADA = 21` (catálogo), no hardcodear solo `codben = 4`, por si el código CAE se mantiene vía forma de pago.

Columnas alineadas al insert de cuotas pagaré **14** del mismo SP.

## Verification

1. Alter SP en `TEST_UNIACC` únicamente.
2. Re-prueba (alumno limpio) o reparación controlada de una op de prueba:
   - `MT_CTAPAG` CTAPAG=21 con monto CAE
   - `MT_CTADOC` CTADOC=21, `CTADOCNUM={corrpag}01`, mismo `NUM_OPERACION`, `NUM_OPERACION2` NULL, saldo=monto
   - `MT_CTADEP` 21 → boleta 41 sin cambio de comportamiento
3. Becas 373: sin nuevas filas `CTADOC`.
4. No tocar PROD hasta OK en TEST.

## Rollback

`ALTER` del SP a la definición previa (guardar script pre-cambio en `uniacc-api-docker` / docs SP).

## Open points (cerrados)

- ¿373 también? **No** en este ciclo.
- ¿Reparar 983958 in-place? Opcional ops; preferible re-grabar limpio tras el ALTER.
