-- Campaña reintegro: matrícula $0 (cod. 2003). Faltaba en prod; desarrollo ya la tenía.
INSERT INTO public.tp_mnp_descuento_matricula_anticipada (
    cod_beneficio,
    nombre,
    periodo,
    vigencia_desde,
    vigencia_hasta,
    aplicable_a,
    activo,
    monto_descuento,
    reserva_hasta
)
VALUES (
    2003,
    'Descuento Matricula Reintegro',
    '2027-1',
    DATE '2026-11-01',
    DATE '2027-03-31',
    'MATRICULA',
    true,
    250000,
    NULL
)
ON CONFLICT (cod_beneficio, periodo, aplicable_a) DO UPDATE
SET
    nombre = EXCLUDED.nombre,
    vigencia_desde = EXCLUDED.vigencia_desde,
    vigencia_hasta = EXCLUDED.vigencia_hasta,
    activo = EXCLUDED.activo,
    monto_descuento = EXCLUDED.monto_descuento,
    updated_at = now();
