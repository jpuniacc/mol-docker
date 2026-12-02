-- Permite reservar el descuento de matrícula al iniciar/autorizar Webpay.
-- No pisa una reserva CAE/ESTATAL ya hecha (ON CONFLICT DO NOTHING).

ALTER TABLE public.mnp_reserva_descuento_matricula
  DROP CONSTRAINT IF EXISTS mnp_reserva_descuento_matricula_motivo_check;

ALTER TABLE public.mnp_reserva_descuento_matricula
  ADD CONSTRAINT mnp_reserva_descuento_matricula_motivo_check
  CHECK (motivo = ANY (ARRAY['CAE'::text, 'ESTATAL'::text, 'WEBPAY'::text]));

CREATE OR REPLACE FUNCTION public.reservar_descuento_matricula(
    p_codcli text,
    p_anio_periodo integer,
    p_semestre_periodo integer,
    p_rut_alumno text DEFAULT NULL,
    p_motivo text DEFAULT 'CAE'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_codcli text := nullif(trim(coalesce(p_codcli, '')), '');
    v_motivo text := upper(trim(coalesce(p_motivo, '')));
    v_hoy date := (timezone('America/Santiago', now()))::date;
    v_periodo text;
    v_fila record;
BEGIN
    IF v_codcli IS NULL THEN
        RAISE EXCEPTION 'codcli requerido';
    END IF;
    IF p_anio_periodo IS NULL OR p_semestre_periodo IS NULL THEN
        RAISE EXCEPTION 'anio_periodo y semestre_periodo requeridos';
    END IF;
    IF v_motivo NOT IN ('CAE', 'ESTATAL', 'WEBPAY') THEN
        RAISE EXCEPTION 'motivo inválido';
    END IF;

    v_periodo := p_anio_periodo::text || '-' || p_semestre_periodo::text;

    SELECT d.id, d.cod_beneficio, d.nombre, d.monto_descuento
    INTO v_fila
    FROM public.tp_mnp_descuento_matricula_anticipada d
    WHERE d.activo = true
      AND d.aplicable_a = 'MATRICULA'
      AND d.periodo = v_periodo
      AND d.vigencia_desde <= v_hoy
      AND d.vigencia_hasta >= v_hoy
      AND to_char(d.vigencia_desde, 'YYYY-MM') = to_char(d.vigencia_hasta, 'YYYY-MM')
      AND d.reserva_hasta IS NOT NULL
      AND d.monto_descuento > 0
    ORDER BY d.vigencia_desde
    LIMIT 1;

    IF FOUND THEN
        INSERT INTO public.mnp_reserva_descuento_matricula (
            codcli,
            rut_alumno,
            anio_periodo,
            semestre_periodo,
            descuento_id,
            cod_beneficio,
            nombre,
            monto_reservado,
            motivo
        )
        VALUES (
            v_codcli,
            nullif(trim(coalesce(p_rut_alumno, '')), ''),
            p_anio_periodo,
            p_semestre_periodo,
            v_fila.id,
            v_fila.cod_beneficio,
            v_fila.nombre,
            v_fila.monto_descuento,
            v_motivo
        )
        ON CONFLICT (codcli, anio_periodo, semestre_periodo) DO NOTHING;
    END IF;

    RETURN public.consultar_reserva_descuento_matricula(
        v_codcli,
        p_anio_periodo,
        p_semestre_periodo
    );
END;
$$;

COMMENT ON FUNCTION public.reservar_descuento_matricula IS
    'Guarda la primera reserva del descuento de matrícula (CAE, ESTATAL o WEBPAY). No pisa una reserva ya hecha.';
