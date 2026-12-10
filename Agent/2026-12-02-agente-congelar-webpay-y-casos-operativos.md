# Handoff agente Cursor — Congelar Webpay matrícula + casos operativos (2026-12-02)

**Para:** compañero que retoma el hilo sin releer el chat completo.  
**Agente / transcript:** `b0a92990-b542-46ca-9261-d5554507eff7`  
**Repos:** mol-docker + uniacc-api-docker  
**Hosts:** desarrollo `devsclapp1` (`/opt/mol-docker`, `/opt/uniacc-api-docker`) → deploy `uniacc-mol` (`puacscldocker02`, paths `/opt/mol-docker/mol` y `/opt/mol-docker/uniacc-api-docker`)

Responder en **español**. No commitear secretos. Commits/push solo si lo piden.

---

## 1. Qué hizo este agente (resumen ejecutivo)

En la misma sesión (y continuación post-compacción) se trabajó:

1. **KPI SIES / Reingreso** (corte previo, ya cerrado): RPC + UI bajo “Por MOL”; lista oficial CSV `alumnos_SIES_2026.csv` → tabla `mnp_sies_oficial`.
2. **Casos operativos puntuales:** Huala BO; Constanza TuFirma; Antonia Alegría sacada de arancel diferenciado.
3. **Caso caja Finanzas (nov→dic):** Lucas Maldonado y María Fontalva — pagaron Webpay $200k en nov; al grabar en dic U+ quedó $225k. **Corrección operativa opción 2** (asiento a $200k + dto nov $50k), no anulación.
4. **Fix de producto:** congelar dto/monto de matrícula Webpay para que no vuelva a ocurrir (front + reserva BD + guard API). Spec/plan, implementación, deploy mol, commit + merge `dev`→`qa`→`main` + push.
5. **Marcar 22 alumnos CAE en consolidado MOL** (solo cartera): `mnp_cartera_consolidado.consolidado = 'CAE'` + refresh progreso 2027-1. Aplicado en **prod** (`uniacc-mol` / `mol.uniacc.cl`) y **desarrollo** (`devsclapp1` / `mol-dev.uniacc.cl`).

---

## 2. Problema de negocio (el núcleo a recordar)

| Momento | Qué pasa |
|---------|----------|
| Noviembre | Catálogo dto matrícula anticipada = **$50.000** → neto Webpay **$200.000** (bruto $250.000). |
| Diciembre | Catálogo = **$25.000** → neto teórico **$225.000**. |
| Bug | Al continuar arancel/firma en dic, `persistirMediosYMontosWebpay()` **recalculaba** con el dto del día y **pisaba** `webpayMontoMatricula` y líneas de beneficio. El grabado a U+ usaba $225k → descuadre vs cartola Transbank $200k. |

Finanzas veía PDTE MAT / venta $200k vs asiento $225k y pedía anular. Decisión: **ajustar asiento**, no anular; después **congelar en producto**.

---

## 3. Corrección operativa (ya hecha en U+ PROD)

| Alumno | RUT | CODCLI MOL | Op U+ (CODCLI=RUT sin DV) | Auth Webpay |
|--------|-----|------------|---------------------------|-------------|
| Lucas Nicolás Maldonado Chinga | 21023197-8 | `20231PSIC1SR222` | **995880** | `AZLHIZ` |
| María Gracia Fontalva Schulz | 21934244-6 | `20251TEAT1DR011` | **996331** | `007117` |
| Paula Natalia Navarro Molina | 14237276-2 | `20231PSIC1SR055` | **996330** | `009922` |
| Gabriela Patricia Araya Villalobos | 21639424-0 | `20241CDAD1DR044` | **996350** | `777360` |
| Camilo Martin Hernández Salgado | 22166786-7 | `20251MUCO1DR066` | **998651** | `I05SOZ` |

**Cambios U+ (por alumno):**

- `MT_CTAPAG` / `MT_CTADEP` tipodoc **435**: $225.000 → **$200.000**
- `MT_CTAPAG` / `MT_CTADEP` tipodoc **373** (solo folio dto matrícula): $25.000 → **$50.000**
- `MT_CTADOC` **810**: $225.000 → **$200.000**
- `MT_POSBEN`: `CODBEN` **2028** → **2025**, montos **$50.000**
- Borrador MOL: `webpayMontoMatricula=200000` + descuentos nov

**Backups U+:**
- Lucas/María: `dbo._bak_ctapag_dto_nov_20261202`, `_bak_ctadep_…`, `_bak_ctadoc810_…`, `_bak_posben_…`
- Paula: `dbo._bak_ctapag_paula_14237276_20261202`, `_bak_ctadep_paula_…`, `_bak_ctadoc810_paula_…`, `_bak_posben_paula_…` + MOL `public._bak_borrador_paula_14237276_20261202`
- Camilo (2026-12-10): aviso no-grabado por diverge $225k vs Webpay $200k; corregido U+ + borrador + `matricularContratoFirmado` → CONTROL/ALUMNO 2027-1. Backups `_bak_*_camilo_22166786_20261210` + `_bak_borrador_camilo_…`. Dto nov insertado `373/90121427001` + POSBEN `2025`.
- Gabriela (2026-12-03): `dbo._bak_ctapag_gabriela_21639424_20261203`, `_bak_ctadep_gabriela_…`, `_bak_ctadoc810_gabriela_…`, `_bak_posben_gabriela_…` + MOL `public._bak_borrador_gabriela_21639424_20261203` (snapshot post-fix; pre-image en U+)

**Paula — folios clave (op 996330):** 435/`9922`; 373 dto/`90121425197` (no tocar arancel `90121425198` $603k); 810/`9922`. Webpay matrícula prod: `buy_order …-2002`, auth `009922`, **$200.000** (detalle 30-11-2026).

**Gabriela — folios clave (op 996350):** 435/`777360`; 373 dto/`90121425212` (no tocar arancel `90121425213` $1.392.000 ni 435/`738297`); 810/`777360`; POSBEN `2028→2025`. Webpay nov: `buy_order 216394242027-1-1906`, auth `777360`, **$200.000** (30-11-2026). Boleta 41/`504897` ya estaba en **$250.000** (sin cambio).

Cuadre: `200k + 50k = 250k` boleta matrícula.

---

## 4. Fix de producto (congelar) — diseño acordado

**Enfoque B — defensa en profundidad:**

1. **Front:** si `webpayMatriculaEstado === 'autorizada'`, no pisar `webpayMontoMatricula` ni línea dto matrícula en `descuentosContrato` / `lineasBeneficioGrabar` (sí puede actualizar arancel).
2. **Reserva BD:** `reservar_descuento_matricula(..., motivo='WEBPAY')` al **iniciar** Webpay matrícula y, si faltaba, al **autorizar**. `ON CONFLICT DO NOTHING` → **no toca** reserva CAE/ESTATAL existente.
3. **API:** al armar plan post-firma, si hay tx matrícula autorizada y el monto del borrador/plan **diverge** → **rechazar grabado** (no forzar monto en silencio).

Docs canónicos:

- Spec: `docs/superpowers/specs/2026-12-02-congelar-descuento-webpay-matricula-design.md`
- Plan: `docs/superpowers/plans/2026-12-02-congelar-descuento-webpay-matricula.md`

---

## 5. Archivos clave

### mol-docker

| Archivo | Rol |
|---------|-----|
| `supabase/migrations/20261202120000_reserva_descuento_matricula_motivo_webpay.sql` | Check `motivo` + RPC acepta `WEBPAY` |
| `src/utils/preservarMontosMatriculaWebpayAutorizada.ts` | Helper puro no-pisar (+ test) |
| `src/views/matricula-alumno/FormaPagoAlumnoView.vue` | Usa helper; reserva WEBPAY al iniciar |
| `src/views/matricula-alumno/WebpayRetornoAlumnoView.vue` | Reserva WEBPAY al autorizar |
| `src/views/matricula-mock/FormaPagoMockView.vue` | No pisa monto si autorizada |
| `src/services/reservaDescuentoMatricula.ts` | Tipo motivo `WEBPAY` |
| `src/types/supabase.ts` | Motivo en Returns RPC |

También entraron en el mismo commit deps que ya estaban cableadas en `FormaPagoAlumnoView` (prelación CAE / líneas contrato / fetch CAE por RUT): `prelacionArancelCae.ts`, `lineasBeneficioContratoWebpay.ts`, `fetchMnpEstadoCaeAlumnos.ts`.

### uniacc-api-docker

| Archivo | Rol |
|---------|-----|
| `src/services/matricular-contrato-firmado.ts` | `montoMatriculaCoincideConWebpayTx` + mensaje diverge |
| `src/services/matricular-contrato-firmado-runtime.ts` | `leerMontoWebpayMatriculaAutorizada` desde `mnp_webpay_transaccion` |
| `src/services/matricular-contrato-firmado.test.ts` | Tests diverge / iguales |

---

## 6. Commits y ramas (pusheados)

| Repo | Commit | Mensaje |
|------|--------|---------|
| mol-docker | `a6a8a0a` | `feat(rematricula): congelar dto/monto Webpay de matrícula entre meses` |
| mol-docker | `3cca49e` | docs spec/plan (incluido en el FF) |
| uniacc-api-docker | `13515ad` | `feat(rematricula): rechazar grabado si monto matrícula ≠ Webpay autorizado` |

Ramas: **`dev` = `qa` = `main`** (FF) + **push** a `origin` en ambos repos.

---

## 7. Estado deploy

| Capa | Estado |
|------|--------|
| Migración RPC + check `WEBPAY` en Postgres MOL | Aplicada (vía uniacc-mol → supabase) |
| `uniacc-api` en uniacc-mol | Rebuild/recreate OK |
| `mol-dev` en uniacc-mol | Rebuild/recreate OK (assets con “reserva descuento WEBPAY”) |
| mol-dev local (`devsclapp1`) | Rebuild OK |

**Nota paths en uniacc-mol:** compose de mol bajo `/opt/mol-docker/mol`; API bajo `/opt/mol-docker/uniacc-api-docker` (no `/opt/uniacc-api-docker` en ese host).

---

## 8. Otros casos de la misma sesión (contexto lateral)

| Caso | Qué se hizo |
|------|-------------|
| Antonia Alegría | Sacada de `CODCLI_ARANCEL_DIFERENCIADO` (`20231PUBL1DR020`); commit `77bad08`; deploy mol-dev |
| Constanza | Reenvío TuFirma / correo (ops) |
| Huala | Dejado como matriculado BO (cerrado) |
| KPI SIES | Vista/RPC + CSV oficial; no reabrir salvo bug nuevo |
| 22 alumnos CAE | Solo consolidado → ver §8b |

---

## 8b. Marcar 22 alumnos CAE en consolidado (ops DB)

**Decisión:** opción 1 — **solo cartera**. Valor canónico `consolidado = 'CAE'` (el front detecta con `text.includes('CAE')` en `src/utils/carteraBeneficiosUi.ts` → `flagsConsolidado` / `requiereVerificacionCae`).

**No se tocó:** `mnp_estado_cae_alumnos`, `MT_POSBEN`, montos CAE.

**Estado previo:** las 22 filas ya existían en `mnp_cartera_consolidado` con `consolidado = NULL` → MOL no pedía verificación CAE.

**Plan Cursor:** `~/.cursor/plans/marcar_consolidado_cae_130489f4.plan.md` (no editar el plan).

### Qué se ejecutó (prod + desarrollo)

En ambos entornos, vía `docker exec uniacc-api` + `pg` (mismo patrón que otros ops MOL):

1. Backup tabla temporal `public._bak_cartera_consolidado_cae_20261202` (22 filas: snapshot pre-UPDATE).
2. `UPDATE mnp_cartera_consolidado SET consolidado = 'CAE', loaded_at = now()` por `(rut_norm, codcarpr)` — rowcount **22**.
3. Verify: las 22 quedan en `CAE`, sin faltantes.
4. `SELECT public.refresh_mnp_progreso_rematricula(2027, 1);`
5. `SELECT public.refresh_mnp_progreso_actividad_periodo(2027, 1);`

| Entorno | Host | URL | Backup / UPDATE | Refresh (aprox.) |
|---------|------|-----|-----------------|------------------|
| **Producción** | `uniacc-mol` (`puacscldocker02`) | `https://mol.uniacc.cl` | 22 / 22 | progreso ~5438; actividad ~5522 |
| **Desarrollo** | `devsclapp1` | `https://mol-dev.uniacc.cl` | 22 / 22 (antes NULL) | progreso ~5437; actividad ~863 |

### Pares `(rut_norm, codcarpr)`

```
264095018 TEAT1DR | 26273742K CONA1AR | 163838370 PSIC1SR | 156756229 ADPU3AE
199618555 MUCO1DR | 215855481 DACO1DR | 188364020 PSIC1SR | 216036891 PUBL1DR
220645819 MUIN1DR | 120123491 PSIC1SR | 160405449 PSIC1VR | 217188695 CDAD1DR
170293614 BIBL2AE | 213394460 CDAD1DR | 210794891 CAUC1DR | 203594364 ICOM1AR
18480896K BIBL2AE | 145696747 DERE1VR | 219007809 PSIC1DR | 204430659 ARQU1SR
20474288K TRIE1DR | 123546717 DERE1VR
```

### Efecto esperado en UI

- `requiereVerificacionCae('CAE')` → true → entran a flujo espera/verificación CAE.
- Sin fila en `mnp_estado_cae_alumnos` estado 2/4 ni POSBEN 4 2027-1: **no** hay “resolución disponible”; quedan en **espera CAE** (correcto para “solo consolidado”).

### Fuera de alcance de este ops

- Insertar CAE en U+ / `mnp_estado_cae_alumnos`.
- Montos CAE (la lista no traía números).
- Spot-check UI 2–3 CODCLI (opcional; no bloqueante).

### Rollback rápido

```sql
UPDATE public.mnp_cartera_consolidado c
SET consolidado = b.consolidado, loaded_at = b.loaded_at
FROM public._bak_cartera_consolidado_cae_20261202 b
WHERE c.rut_norm = b.rut_norm AND c.codcarpr = b.codcarpr;
-- luego refresh_mnp_progreso_rematricula(2027,1) (+ actividad si aplica)
```

---

## 9. Fuera de alcance / pendientes conscientes

- **Backfill masivo** de otros alumnos nov→dic con el mismo patrón (corregidos Lucas/María/Paula/Gabriela; riesgo abierto Camila `21276586-4` y Denis `13715468-4` con borrador aún en $225k/2028 sin grabar).
- Reembolso Transbank / anulación de matrículas.
- Centralización contable (`MT_CENTRA`) / recentralización Finanzas si ya habían cerrado caja con montos viejos: confirmar con ellos.
- Seed/resolución CAE en U+ / `mnp_estado_cae_alumnos` / POSBEN para los 22 (solo consolidado por ahora).
- WIP local **no** commiteado (dejarlo así salvo pedido): SP docs, `datosAlumnoMnp` / `preferirFilasConPlanRematricula`, migraciones CAE POSBEN, `docs/auditoria`, carpeta `mol/`, etc.

---

## 10. Cómo verificar rápido

1. Alumno con matrícula Webpay **autorizada** y dto del catálogo distinto al del día del cobro → al abrir forma de pago / pagar arancel, `webpayMontoMatricula` en borrador **no cambia**.
2. Tras iniciar/autorizar Webpay matrícula sin reserva previa → fila en `mnp_reserva_descuento_matricula` con `motivo='WEBPAY'` (si no había CAE/ESTATAL).
3. Borrador con monto ≠ `mnp_webpay_transaccion.monto` (concepto matrícula, autorizada) → API **no graba** y error `MENSAJE_MONTO_WEBPAY_MATRICULA_DIVERGE`.
4. Tests:  
   - `npx vitest run src/utils/preservarMontosMatriculaWebpayAutorizada.test.ts` (mol)  
   - `npx tsx --test src/services/matricular-contrato-firmado.test.ts` (api)

---

## 11. Inventario útil DB / conexiones

- Supabase MOL **prod** (DBCode / ops): `supabase@uniacc-mol` vía `ssh uniacc-mol` → `docker exec uniacc-api` (PG `host.docker.internal:54322`)
- Supabase MOL **desarrollo**: mismo patrón en `devsclapp1` → contenedor `uniacc-api` local (`MOL_PUBLIC_URL=https://mol-dev.uniacc.cl`) — **DB distinta** a prod
- Backup ops CAE consolidado: `public._bak_cartera_consolidado_cae_20261202` (existe en ambos entornos)
- U+ PROD lectura: `U+ PROD`; DML/DDL backup: `U+ PROD SA` (o `sqlcmd` con `DB_*` de uniacc-api `.env`, usuario `nimbi` para UPDATE con `QUOTED_IDENTIFIER ON`)
- En U+ rematrícula MOL, `MT_*` suelen usar **CODCLI = RUT sin DV**, no el CODCLI académico.

Catálogo dto:

- Nov `cod_beneficio` **2025**, monto 50000  
- Dic **2028**, monto 25000  
- Tabla: `tp_mnp_descuento_matricula_anticipada`  
- Reserva: `mnp_reserva_descuento_matricula` (unique codcli+periodo)

---

## 12. Opinión / cómo usar este MD

Este archivo sirve como **memoria operativa del agente** de esa sesión: problema, decisión, datos tocados, código, commits y deploy. Un compañero debería poder:

1. Leer §§1–4 (negocio + diseño).  
2. Si opera U+/caja → §3.  
3. Si sigue producto → §§4–7 y 10.  
4. Si duda “¿ya está en main/mol?” → §§6–7.  
5. Si retoma los 22 CAE / espera verificación → §8b.

No sustituye el spec/plan en `docs/superpowers/`; este handoff es el **mapa de la sesión**. Si el siguiente trabajo es backfill u otro alumno nov→dic, partir de §3 como plantilla de corrección y de §4 para no reintroducir el bug. Si es resolución CAE real (POSBEN / estado alumnos), partir de §8b “fuera de alcance”.
