# KPI Por MOL: desglose SIES vs Reingreso

Fecha: 2026-12-01  
Proyecto: `mol-docker`  
Pantalla: Rematrícula KPI (`RematriculaKpiView`) — tarjeta Total matriculados cartera → bloque **Por MOL**

## Goal

Bajo el número **Por MOL**, mostrar dos subconteos compactos:

- **SIES:** matriculados por canal MOL cuya fila en cartera oficial **no** es reintegro
- **Reingreso:** matriculados por canal MOL cuya `fuente` de cartera empieza con `reintegro`

Ambos son subconjuntos de Por MOL. No cambian Por BO ni el total de la tarjeta.

## Non-goals

- Drill-down / listado al hacer clic
- Cargar la columna Excel `SIES=OK` (no se usa; “SIES” aquí = cartera base)
- Cambiar la lógica de sync de `mnp_matricula_cartera_canal`
- Desglose equivalente bajo Por BO

## Definiciones (aprobadas)

| Etiqueta UI | Criterio |
| --- | --- |
| Por MOL | `mnp_matricula_cartera_canal.canal = 'MOL'` (sin cambio) |
| SIES | MOL ∩ `mnp_cartera_oficial` con `fuente` que **no** empieza con `reintegro` (case-insensitive), p. ej. `BASE PARA PRUEBA.xlsx` |
| Reingreso | MOL ∩ cartera con `lower(fuente) LIKE 'reintegro%'` (`reintegro_2025_ult_mat`, `reintegro_2026`, …) |
| Sin match de cartera / fuentes raras (`Meta Ingresos…`, pruebas manuales) | Solo cuentan en el total Por MOL; **no** en SIES ni Reingreso |

Join: `mnp_matricula_cartera_canal.rut_norm = mnp_cartera_oficial.rut_norm`.

No se exige `SIES + Reingreso = Por MOL` (pueden quedar residuales).

## Enfoque (aprobado)

Extender el RPC existente `kpi_matricula_cartera_canal(p_anio, p_semestre)`.

### API / SQL

Retorno actual + dos enteros:

- `por_mol_sies integer`
- `por_mol_reingreso integer`

Misma firma de llamada; columnas nuevas (compatibles hacia adelante). Un solo round-trip.

Borrador de conteo:

```sql
count(*) FILTER (
  WHERE c.canal = 'MOL'
    AND o.rut_norm IS NOT NULL
    AND lower(coalesce(o.fuente, '')) NOT LIKE 'reintegro%'
)::integer AS por_mol_sies,
count(*) FILTER (
  WHERE c.canal = 'MOL'
    AND o.rut_norm IS NOT NULL
    AND lower(coalesce(o.fuente, '')) LIKE 'reintegro%'
)::integer AS por_mol_reingreso
```

`LEFT JOIN public.mnp_cartera_oficial o ON o.rut_norm = c.rut_norm`.

Migración en `supabase/migrations/` que reemplace la función y re-grant a `anon, authenticated, service_role`.

### Front

- `matriculaCarteraCanalApi.ts`: tipar y mapear `por_mol_sies` / `por_mol_reingreso` (default `0` si faltan).
- `RematriculaKpiView.vue`: dentro del bloque verde **Por MOL**, bajo el número grande, dos líneas:

  - label `text-xs text-muted-foreground`
  - valor `tabular-nums` (misma familia tipográfica del bloque)

  Texto: `SIES` y `Reingreso` (o “SIES: N” / “Reingreso: M”).

- Por BO y el resto de la tarjeta sin cambios.
- Estado de error / loading: mismos defaults en cero; no error nuevo si el RPC viejo aún no tiene columnas (defensivo con `?? 0`).

## UI (aprobada)

Líneas compactas bajo Por MOL (no mini-cajas tipo CAE/BECA de Reserva).

## Testing

- SQL: periodo con MOL conocidos; verificar SIES + Reingreso ≤ `por_mol`; reintegros solo en Reingreso; fila `Meta Ingresos…` / sin cartera no infla SIES/Reingreso.
- Front: smoke visual en KPI; tipos TS; si hay test del API mapper, cubrir defaults.

## Rollout

1. Migración RPC en MOL (dev → prod según proceso habitual).
2. Deploy front que consume los nuevos campos.
3. Sin backfill: los conteos son live sobre tablas actuales.
