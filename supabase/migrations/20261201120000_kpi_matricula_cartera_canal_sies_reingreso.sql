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
