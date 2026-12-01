-- SIES KPI: lista oficial (CSV) en vez de “cartera no-reintegro”.
-- Reingreso sigue siendo MOL ∩ cartera con fuente reintegro*.

CREATE TABLE IF NOT EXISTS public.mnp_sies_oficial (
  rut_norm text NOT NULL,
  anio_periodo integer NOT NULL,
  semestre_periodo integer NOT NULL,
  fuente text NOT NULL DEFAULT 'alumnos_SIES_2026.csv',
  loaded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (anio_periodo, semestre_periodo, rut_norm)
);

CREATE INDEX IF NOT EXISTS idx_mnp_sies_oficial_rut
  ON public.mnp_sies_oficial (rut_norm);

COMMENT ON TABLE public.mnp_sies_oficial IS
  'Lista SIES del periodo (p. ej. alumnos_SIES_2026.csv). Usada por kpi_matricula_cartera_canal.por_mol_sies.';

GRANT SELECT ON public.mnp_sies_oficial TO anon, authenticated, service_role;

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
        AND s.rut_norm IS NOT NULL
    )::integer AS por_mol_sies,
    count(*) FILTER (
      WHERE c.canal = 'MOL'
        AND o.rut_norm IS NOT NULL
        AND lower(coalesce(o.fuente, '')) LIKE 'reintegro%'
    )::integer AS por_mol_reingreso,
    max(c.synced_at) AS synced_at
  FROM public.mnp_matricula_cartera_canal c
  LEFT JOIN public.mnp_sies_oficial s
    ON s.rut_norm = c.rut_norm
   AND s.anio_periodo = c.anio_periodo
   AND s.semestre_periodo = c.semestre_periodo
  LEFT JOIN public.mnp_cartera_oficial o ON o.rut_norm = c.rut_norm
  WHERE c.anio_periodo = p_anio
    AND c.semestre_periodo = p_semestre;
$$;

COMMENT ON FUNCTION public.kpi_matricula_cartera_canal(integer, integer) IS
  'Totales Total / MOL / BO; MOL SIES (lista mnp_sies_oficial) vs reingreso (fuente cartera); última sync canal.';

GRANT EXECUTE ON FUNCTION public.kpi_matricula_cartera_canal(integer, integer)
  TO anon, authenticated, service_role;
