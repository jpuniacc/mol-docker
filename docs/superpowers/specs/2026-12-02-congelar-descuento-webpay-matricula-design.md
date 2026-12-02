# Congelar descuento/monto matrícula Webpay (nov→dic)

**Fecha:** 2026-12-02  
**Estado:** aprobado  
**Proyecto:** mol-docker + uniacc-api-docker  
**Rollout:** migración supabase MOL → rebuild mol-dev + uniacc-api  

## Problema

Alumnos pagan matrícula Webpay en un mes (p. ej. noviembre: neto $200.000 = $250.000 − dto $50.000). Al continuar arancel/firma en el mes siguiente, `persistirMediosYMontosWebpay` recalcula con el dto. del día (diciembre $25.000 → neto $225.000) y **pisa** `webpayMontoMatricula` y las líneas de beneficio. El grabado a U+ usa ese monto corrupto → descuadre de caja vs Transbank.

## Decisiones

| Tema | Decisión |
|------|----------|
| Enfoque | Defensa en profundidad (front no-pisar + reserva BD + guard API) |
| Reserva | Motivo `WEBPAY`; al iniciar Webpay matrícula y, si faltaba, al autorizar |
| Conflicto CAE/ESTATAL | No tocar fila existente (`ON CONFLICT DO NOTHING`) |
| API si diverge | Rechazar grabado (no forzar monto desde tx) |
| Fuera de alcance | Backfill masivo, reembolsos, anulación, arancel/5% |

## Comportamiento

1. Al iniciar Webpay de matrícula: persistir montos del día e intentar `reservar_descuento_matricula(..., 'WEBPAY')`.
2. Al autorizar: si no hay reserva, intentar de nuevo; no alterar monto cobrado.
3. Si `webpayMatriculaEstado === 'autorizada'`, `persistirMediosYMontosWebpay` conserva `webpayMontoMatricula` y la línea de dto de matrícula; puede actualizar arancel.
4. Al grabar: si hay tx matrícula autorizada y el monto del plan/borrador no coincide → error, no graba.

## Componentes

- Migración RPC `reservar_descuento_matricula` (motivo `WEBPAY`).
- `reservaDescuentoMatricula.ts` + tipos supabase.
- Helper puro + `FormaPagoAlumnoView` / mock paridad.
- `WebpayRetornoAlumnoView` reserva al autorizar.
- `matricular-contrato-firmado.ts` validación vs monto tx.

## Tests

- Helper: autorizada + catálogo nuevo → conserva monto/dto matrícula.
- API: borrador 225k vs tx 200k → `ok: false`; iguales → OK.
- RPC: `WEBPAY` inserta; no pisa CAE previo.
