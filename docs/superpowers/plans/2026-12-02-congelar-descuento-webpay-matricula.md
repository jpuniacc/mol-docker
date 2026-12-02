# Congelar descuento/monto matrícula Webpay — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Evitar que al continuar el flujo en otro mes se pisen el monto Webpay de matrícula y el descuento cobrado.

**Architecture:** Front no-pisar si matrícula autorizada + reserva `WEBPAY` (ON CONFLICT DO NOTHING) al iniciar/autorizar + API rechaza grabado si monto ≠ tx autorizada.

**Tech Stack:** Vue 3 + Pinia (mol-docker), Fastify/TS (uniacc-api), Postgres RPC supabase.

## Global Constraints

- Composition API / TypeScript explícito; evitar `any`.
- Sin backfill ni anulación en este corte.
- Reserva siempre `ON CONFLICT DO NOTHING`.
- Commits solo si el usuario lo pide (salvo docs de Task 0 del plan de sesión).

---

## Task 1: RPC motivo WEBPAY

- [ ] Migración: permitir `WEBPAY` en `reservar_descuento_matricula`
- [ ] Aplicar en supabase MOL
- [ ] Verificar insert / no pisa CAE

## Task 2: Helper no-pisar (TDD)

- [ ] Test rojo → helper → cablear `persistirMediosYMontosWebpay`
- [ ] Vitest verde

## Task 3: Llamadas reserva WEBPAY

- [ ] Tipos + `reservarDescuentoMatricula` aceptan `WEBPAY`
- [ ] `iniciarWebpay('matricula')` + retorno autorizada

## Task 4: Guard API (TDD)

- [ ] Test diverge → fail; iguales → OK
- [ ] `leerMontoWebpayMatriculaAutorizada` en deps + `armarEntrada`

## Task 5: Deploy checklist

- [ ] Migración destino
- [ ] Rebuild mol-dev + uniacc-api
