# KPI Por MOL SIES/Reingreso Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bajo el número Por MOL en la tarjeta de matriculados del KPI, mostrar subconteos SIES y Reingreso (canal MOL ∩ cartera oficial).

**Architecture:** Extender el RPC `kpi_matricula_cartera_canal` con `LEFT JOIN mnp_cartera_oficial` y dos `count(*) FILTER`. El front tipa/mapea los campos nuevos y los pinta como dos líneas compactas dentro del bloque verde Por MOL. El número grande Por MOL sigue viniendo del embudo (`kpi.matriculado`); los subconteos vienen del canal (pueden no sumar exacto al grande — residuales sin cartera / fuentes raras).

**Tech Stack:** Postgres (Supabase migrations), Vue 3 + TypeScript, Vitest, Pinia no aplica.

**Spec:** `docs/superpowers/specs/2026-12-01-kpi-mol-sies-reingreso-design.md`

## Global Constraints

- SIES = MOL ∩ cartera con `fuente` que **no** empieza con `reintegro` (case-insensitive).
- Reingreso = MOL ∩ cartera con `lower(fuente) LIKE 'reintegro%'`.
- Sin match de cartera / fuentes raras: solo en total Por MOL del canal, **no** en SIES ni Reingreso.
- No drill-down. No desglose bajo Por BO. No columna Excel `SIES=OK`.
- UI: líneas compactas (`text-xs` + `tabular-nums`), no mini-cajas tipo Reserva.
- Reusar criterio de `esFuenteReintegroCartera` (`src/constants/carteraOficial.ts`) en comentarios/tests de front si aplica; el SQL usa `LIKE 'reintegro%'`.

## File map

| File | Responsibility |
| --- | --- |
| `supabase/migrations/20261201120000_kpi_matricula_cartera_canal_sies_reingreso.sql` | REPLACE `kpi_matricula_cartera_canal` + COMMENT + GRANT |
| `src/services/matriculaCarteraCanalApi.ts` | Tipo + mapper defensivo (`?? 0`) |
| `src/services/matriculaCarteraCanalApi.test.ts` | Tests del mapper |
| `src/views/dashboard/rematricula/RematriculaKpiView.vue` | Dos líneas bajo Por MOL; defaults en error/loading |

---

### Task 1: Migración RPC `kpi_matricula_cartera_canal`

**Files:**
- Create: `supabase/migrations/20261201120000_kpi_matricula_cartera_canal_sies_reingreso.sql`
- Reference: `supabase/migrations/20261104140000_mnp_matricula_cartera_canal.sql:41-70`

**Interfaces:**
- Consumes: `public.mnp_matricula_cartera_canal`, `public.mnp_cartera_oficial`
- Produces: RPC `kpi_matricula_cartera_canal(integer, integer)` returns `total, por_mol, por_bo, por_mol_sies, por_mol_reingreso, synced_at`

- [ ] **Step 1: Crear la migración con el REPLACE completo**

```sql
-- Desglose Por MOL: SIES (cartera no-reintegro) vs Reingreso (fuente reintegro*).
-- DROP requerido: cambia el RETURNS TABLE (columnas nuevas).

DROP FUNCTION IF EXISTS public.kpi_matricula_cartera_canal(integer, integer);

CREATE OR REPLACE FUNCTION public.kpi_matricula_cartera_canal(
  p_anio integer,
  p_semestre integer
)
RETURNS TABLE (
  total integer,
  por_mol integer,
  por_bo integer,
  por_mol_sies integer,
  por_mol_reingreso integer,
  synced_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    count(*)::integer AS total,
    count(*) FILTER (WHERE c.canal = 'MOL')::integer AS por_mol,
    count(*) FILTER (WHERE c.canal = 'BO')::integer AS por_bo,
    count(*) FILTER (
      WHERE c.canal = 'MOL'
        AND o.rut_norm IS NOT NULL
        AND lower(coalesce(o.fuente, '')) NOT LIKE 'reintegro%'
    )::integer AS por_mol_sies,
    count(*) FILTER (
      WHERE c.canal = 'MOL'
        AND o.rut_norm IS NOT NULL
        AND lower(coalesce(o.fuente, '')) LIKE 'reintegro%'
    )::integer AS por_mol_reingreso,
    max(c.synced_at) AS synced_at
  FROM public.mnp_matricula_cartera_canal c
  LEFT JOIN public.mnp_cartera_oficial o ON o.rut_norm = c.rut_norm
  WHERE c.anio_periodo = p_anio
    AND c.semestre_periodo = p_semestre;
$$;

COMMENT ON FUNCTION public.kpi_matricula_cartera_canal(integer, integer) IS
  'Totales Total / MOL / BO, desglose MOL SIES vs reingreso (fuente cartera), y última sync del batch de canal.';

GRANT EXECUTE ON FUNCTION public.kpi_matricula_cartera_canal(integer, integer)
  TO anon, authenticated, service_role;
```

- [ ] **Step 2: Aplicar en el entorno local/dev (supabase-db o mol destino)**

Run (ajustar host según entorno; ejemplo prod-style vía docker en el host MOL):

```bash
# local supabase-db en este host de desarrollo:
docker exec -i supabase-db psql -U postgres -d postgres < supabase/migrations/20261201120000_kpi_matricula_cartera_canal_sies_reingreso.sql
```

Expected: `CREATE FUNCTION` / sin error.

- [ ] **Step 3: Humo SQL — invariantes del periodo activo**

```bash
docker exec supabase-db psql -U postgres -d postgres -c "
SELECT * FROM public.kpi_matricula_cartera_canal(2027, 1);
SELECT
  por_mol_sies + por_mol_reingreso AS suma_desglose,
  por_mol,
  (por_mol_sies + por_mol_reingreso) <= por_mol AS desglose_le_mol
FROM public.kpi_matricula_cartera_canal(2027, 1);
"
```

Expected: una fila con enteros ≥ 0; `desglose_le_mol = true`.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/20261201120000_kpi_matricula_cartera_canal_sies_reingreso.sql
git commit -m "$(cat <<'EOF'
feat(kpi): RPC canal con desglose MOL SIES y reingreso

EOF
)"
```

---

### Task 2: Mapper + tipos del cliente API (TDD)

**Files:**
- Modify: `src/services/matriculaCarteraCanalApi.ts`
- Create: `src/services/matriculaCarteraCanalApi.test.ts`

**Interfaces:**
- Consumes: respuesta RPC (objeto o array de una fila)
- Produces:
  - `KpiMatriculaCarteraCanal` con `por_mol_sies: number` y `por_mol_reingreso: number`
  - `mapKpiMatriculaCarteraCanalRow(row: Record<string, unknown> | null | undefined): KpiMatriculaCarteraCanal`
  - `fetchKpiMatriculaCarteraCanal` usa el mapper; defaults `0` si faltan columnas

- [ ] **Step 1: Escribir el test que falla (mapper aún no exportado / sin campos)**

Crear `src/services/matriculaCarteraCanalApi.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { mapKpiMatriculaCarteraCanalRow } from '@/services/matriculaCarteraCanalApi'

describe('mapKpiMatriculaCarteraCanalRow', () => {
  it('mapea sies y reingreso', () => {
    expect(
      mapKpiMatriculaCarteraCanalRow({
        total: 10,
        por_mol: 7,
        por_bo: 3,
        por_mol_sies: 5,
        por_mol_reingreso: 2,
        synced_at: '2026-12-01T12:00:00Z',
      }),
    ).toEqual({
      total: 10,
      por_mol: 7,
      por_bo: 3,
      por_mol_sies: 5,
      por_mol_reingreso: 2,
      synced_at: '2026-12-01T12:00:00Z',
    })
  })

  it('defaults a 0 si faltan columnas (RPC viejo / fila vacía)', () => {
    expect(mapKpiMatriculaCarteraCanalRow(null)).toEqual({
      total: 0,
      por_mol: 0,
      por_bo: 0,
      por_mol_sies: 0,
      por_mol_reingreso: 0,
      synced_at: null,
    })
    expect(mapKpiMatriculaCarteraCanalRow({ total: 1, por_mol: 1, por_bo: 0 })).toMatchObject({
      por_mol_sies: 0,
      por_mol_reingreso: 0,
    })
  })
})
```

- [ ] **Step 2: Correr el test y ver que falla**

Run: `npx vitest run src/services/matriculaCarteraCanalApi.test.ts`

Expected: FAIL (export `mapKpiMatriculaCarteraCanalRow` no existe o faltan campos).

- [ ] **Step 3: Implementar tipo + mapper y usarlo en el fetch**

Reemplazar el contenido de `src/services/matriculaCarteraCanalApi.ts` por:

```ts
import { supabase } from '@/services/supabaseClient'
import { rutNorm } from '@/utils/rutNorm'

export type KpiMatriculaCarteraCanal = {
  total: number
  por_mol: number
  por_bo: number
  por_mol_sies: number
  por_mol_reingreso: number
  synced_at: string | null
}

export function mapKpiMatriculaCarteraCanalRow(
  row: Record<string, unknown> | null | undefined,
): KpiMatriculaCarteraCanal {
  if (!row || typeof row !== 'object') {
    return {
      total: 0,
      por_mol: 0,
      por_bo: 0,
      por_mol_sies: 0,
      por_mol_reingreso: 0,
      synced_at: null,
    }
  }
  return {
    total: Number(row.total ?? 0) || 0,
    por_mol: Number(row.por_mol ?? 0) || 0,
    por_bo: Number(row.por_bo ?? 0) || 0,
    por_mol_sies: Number(row.por_mol_sies ?? 0) || 0,
    por_mol_reingreso: Number(row.por_mol_reingreso ?? 0) || 0,
    synced_at: row.synced_at == null ? null : String(row.synced_at),
  }
}

export async function fetchKpiMatriculaCarteraCanal(
  anio: number,
  semestre: number,
): Promise<{ data: KpiMatriculaCarteraCanal | null; error: string | null }> {
  const { data, error } = await supabase.rpc('kpi_matricula_cartera_canal', {
    p_anio: anio,
    p_semestre: semestre,
  })
  if (error) return { data: null, error: error.message }
  const row = Array.isArray(data) ? data[0] : data
  return {
    data: mapKpiMatriculaCarteraCanalRow(
      row && typeof row === 'object' ? (row as Record<string, unknown>) : null,
    ),
    error: null,
  }
}

export async function consultarMatriculaCarteraCanalBo(
  rut: string | null | undefined,
  anio: number,
  semestre: number,
): Promise<{ bloqueado: boolean; error: string | null }> {
  const norm = rutNorm(rut)
  if (!norm) return { bloqueado: false, error: null }
  const { data, error } = await supabase.rpc('consultar_matricula_cartera_canal_bo', {
    p_rut: norm,
    p_anio: anio,
    p_semestre: semestre,
  })
  if (error) return { bloqueado: false, error: error.message }
  const row = data as { bloqueado?: boolean } | null
  return { bloqueado: row?.bloqueado === true, error: null }
}
```

- [ ] **Step 4: Correr tests — deben pasar**

Run: `npx vitest run src/services/matriculaCarteraCanalApi.test.ts`

Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/services/matriculaCarteraCanalApi.ts src/services/matriculaCarteraCanalApi.test.ts
git commit -m "$(cat <<'EOF'
feat(kpi): tipar desglose SIES/reingreso del canal de matrícula

EOF
)"
```

---

### Task 3: UI — líneas SIES / Reingreso bajo Por MOL

**Files:**
- Modify: `src/views/dashboard/rematricula/RematriculaKpiView.vue` (bloque ~441–447 y defaults ~335)

**Interfaces:**
- Consumes: `kpiCanal.por_mol_sies`, `kpiCanal.por_mol_reingreso`
- Produces: UI bajo el número Por MOL

- [ ] **Step 1: Actualizar el default de error/loading del canal**

En `cargarKpi`, donde hoy:

```ts
kpiCanal.value = { total: 0, por_mol: 0, por_bo: 0, synced_at: null }
```

cambiar a:

```ts
kpiCanal.value = {
  total: 0,
  por_mol: 0,
  por_bo: 0,
  por_mol_sies: 0,
  por_mol_reingreso: 0,
  synced_at: null,
}
```

- [ ] **Step 2: Añadir computed de lectura (opcionales pero claros)**

Junto a `matriculadosPorMol` / `matriculadosPorBo`:

```ts
const matriculadosMolSies = computed(() => Number(kpiCanal.value?.por_mol_sies ?? 0) || 0)
const matriculadosMolReingreso = computed(
  () => Number(kpiCanal.value?.por_mol_reingreso ?? 0) || 0,
)
```

- [ ] **Step 3: Pintar las dos líneas bajo el número Por MOL**

Reemplazar el bloque verde Por MOL (~442–447) por:

```vue
            <div class="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2">
              <p class="text-xs text-muted-foreground">Por MOL</p>
              <p class="text-xl font-semibold tabular-nums text-emerald-800">
                {{ matriculadosPorMol }}
              </p>
              <div class="mt-1.5 space-y-0.5 text-xs text-muted-foreground">
                <p>
                  SIES:
                  <span class="font-medium tabular-nums text-emerald-900">{{
                    matriculadosMolSies
                  }}</span>
                </p>
                <p>
                  Reingreso:
                  <span class="font-medium tabular-nums text-emerald-900">{{
                    matriculadosMolReingreso
                  }}</span>
                </p>
              </div>
            </div>
```

No tocar el bloque Por BO ni el total de la tarjeta.

- [ ] **Step 4: Smoke TypeScript / vista**

Run: `npx vue-tsc --noEmit` (o el check que use el repo si es más liviano: abrir KPI en mol-dev y verificar las dos líneas).

Expected: sin error de tipo por `KpiMatriculaCarteraCanal`; en UI se ven SIES y Reingreso bajo Por MOL.

- [ ] **Step 5: Commit**

```bash
git add src/views/dashboard/rematricula/RematriculaKpiView.vue
git commit -m "$(cat <<'EOF'
feat(kpi): mostrar SIES y reingreso bajo Por MOL

EOF
)"
```

---

### Task 4: Aplicar migración en MOL destino + verificación cruzada

**Files:**
- None new (ops)

**Interfaces:**
- Consumes: migración Task 1
- Produces: RPC live en el Supabase que alimenta el front KPI

- [ ] **Step 1: Aplicar la migración en el Postgres MOL que usa el KPI (prod o el ambiente acordado)**

```bash
# Ejemplo en host uniacc-mol (supabase-db = datos MOL KPI):
ssh uniacc-mol 'docker exec -i supabase-db psql -U postgres -d postgres' \
  < supabase/migrations/20261201120000_kpi_matricula_cartera_canal_sies_reingreso.sql
```

Expected: función recreada sin error.

- [ ] **Step 2: Verificar conteos vs join manual**

```sql
SELECT * FROM public.kpi_matricula_cartera_canal(2027, 1);

SELECT
  count(*) FILTER (
    WHERE c.canal = 'MOL' AND o.rut_norm IS NOT NULL
      AND lower(coalesce(o.fuente,'')) NOT LIKE 'reintegro%'
  ) AS sies_manual,
  count(*) FILTER (
    WHERE c.canal = 'MOL' AND o.rut_norm IS NOT NULL
      AND lower(coalesce(o.fuente,'')) LIKE 'reintegro%'
  ) AS reingreso_manual
FROM public.mnp_matricula_cartera_canal c
LEFT JOIN public.mnp_cartera_oficial o ON o.rut_norm = c.rut_norm
WHERE c.anio_periodo = 2027 AND c.semestre_periodo = 1;
```

Expected: `por_mol_sies` / `por_mol_reingreso` del RPC = columnas manuales.

- [ ] **Step 3: Commit vacío no aplica** — si hubo ajuste de migración por un bug encontrado aquí, enmendar solo si el commit de Task 1 no se pusheó; si ya se pusheó, commit nuevo `fix(kpi): …`.

---

## Self-review (plan vs spec)

| Spec | Task |
| --- | --- |
| Extender RPC + join cartera | Task 1 |
| `por_mol_sies` / `por_mol_reingreso` | Task 1–2 |
| Defaults `?? 0` | Task 2–3 |
| UI líneas bajo Por MOL | Task 3 |
| No tocar Por BO / total | Task 3 |
| SQL humo + residuales | Task 1 Step 3, Task 4 |
| Rollout migración + front | Task 1, 3, 4 |

Sin placeholders TBD/TODO. Nombres de campos alineados en SQL ↔ mapper ↔ Vue.
