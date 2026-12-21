/**
 * Sincroniza estado_academico de reintegros (fuerza_aplica) desde U+ PROD MT_ALUMNO.ESTACAD
 * hacia mnp_datos_alumnos + consolidado 2027-1 + progreso.
 *
 * Uso (en uniacc-api, con DB_* y SUPABASE_PG_*):
 *   node sync-estado-reintegros-up.cjs           # dry-run
 *   node sync-estado-reintegros-up.cjs --apply
 */
const sql = require('mssql')
const { Client } = require('pg')

const APPLY = process.argv.includes('--apply')
const ANIO = 2027
const PERIODO = 1
const PERIODO_REMAT = '2027-1'
const BATCH = 200

async function main() {
  const pg = new Client({
    host: process.env.SUPABASE_PG_HOST || process.env.POSTGRES_HOST || '127.0.0.1',
    port: Number(process.env.SUPABASE_PG_PORT || process.env.POSTGRES_PORT || 54322),
    user: process.env.SUPABASE_PG_USER || process.env.POSTGRES_USER || 'postgres',
    password: process.env.SUPABASE_PG_PASSWORD || process.env.POSTGRES_PASSWORD || '',
    database: process.env.SUPABASE_PG_DB || process.env.POSTGRES_DB || 'postgres',
  })
  await pg.connect()

  const { rows: codRows } = await pg.query(`
    SELECT b.codcli_excel AS codcli
    FROM public.mnp_cartera_beneficios b
    WHERE b.periodo = '2027-01' AND b.fuerza_aplica IS TRUE
    ORDER BY 1
  `)
  const codclis = codRows.map((r) => String(r.codcli))
  console.log('reintegros', codclis.length, 'modo', APPLY ? 'apply' : 'dry-run')

  const pool = await sql.connect({
    server: process.env.DB_SERVER,
    database: process.env.DB_DATABASE,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    port: parseInt(process.env.DB_PORT || '1433', 10),
    options: {
      encrypt: process.env.DB_ENCRYPT === 'true',
      trustServerCertificate: process.env.DB_TRUST_SERVER_CERTIFICATE !== 'false',
      enableArithAbort: true,
    },
    requestTimeout: 120000,
    connectionTimeout: 30000,
  })
  console.log('erp', process.env.DB_DATABASE, process.env.DB_SERVER)

  /** @type {Map<string,{estacad:string,tipositu:string|null}>} */
  const erp = new Map()
  for (let i = 0; i < codclis.length; i += BATCH) {
    const chunk = codclis.slice(i, i + BATCH)
    const req = pool.request()
    chunk.forEach((c, idx) => req.input(`c${idx}`, sql.VarChar(20), c))
    const marks = chunk.map((_, idx) => `@c${idx}`).join(',')
    const result = await req.query(`
      SELECT LTRIM(RTRIM(CODCLI)) AS codcli,
             UPPER(LTRIM(RTRIM(ESTACAD))) AS estacad,
             LTRIM(RTRIM(CAST(TIPOSITU AS varchar(20)))) AS tipositu
      FROM dbo.MT_ALUMNO
      WHERE CODCLI IN (${marks})
    `)
    for (const row of result.recordset) {
      erp.set(String(row.codcli).trim(), {
        estacad: String(row.estacad || '').trim() || 'SUSPENDIDO',
        tipositu: row.tipositu ? String(row.tipositu).trim() : null,
      })
    }
  }
  await pool.close()

  const dist = {}
  let missing = 0
  for (const c of codclis) {
    const e = erp.get(c)
    if (!e) {
      missing += 1
      continue
    }
    dist[e.estacad] = (dist[e.estacad] || 0) + 1
  }
  console.log('erp_found', erp.size, 'missing_in_up', missing, 'dist', dist)

  const { rows: molRows } = await pg.query(
    `
    SELECT d.codcli, UPPER(BTRIM(d.estado_academico)) AS estado
    FROM public.mnp_datos_alumnos d
    WHERE d.codcli = ANY($1)
    `,
    [codclis],
  )
  const molMap = new Map(molRows.map((r) => [String(r.codcli), String(r.estado || '')]))

  let iguales = 0
  let cambios = 0
  const byChange = {}
  const updates = []
  for (const c of codclis) {
    const e = erp.get(c)
    if (!e) continue
    const actual = molMap.get(c) || ''
    if (actual === e.estacad) {
      iguales += 1
      continue
    }
    cambios += 1
    const key = `${actual || '(null)'}→${e.estacad}`
    byChange[key] = (byChange[key] || 0) + 1
    updates.push({ codcli: c, estacad: e.estacad, tipositu: e.tipositu })
  }
  console.log('iguales', iguales, 'cambios', cambios, 'byChange', byChange)
  console.log('sample', updates.slice(0, 5))

  if (!APPLY) {
    console.log('dry-run: no se escribió')
    await pg.end()
    return
  }

  await pg.query('BEGIN')
  try {
    for (let i = 0; i < updates.length; i += BATCH) {
      const chunk = updates.slice(i, i + BATCH)
      const cods = chunk.map((u) => u.codcli)
      const estados = chunk.map((u) => u.estacad)
      const tipos = chunk.map((u) => u.tipositu)
      await pg.query(
        `
        UPDATE public.mnp_datos_alumnos d
        SET estado_academico = v.estacad
        FROM (
          SELECT UNNEST($1::text[]) AS codcli, UNNEST($2::text[]) AS estacad
        ) v
        WHERE d.codcli = v.codcli
        `,
        [cods, estados],
      )
      await pg.query(
        `
        UPDATE public.mnp_mv_plan_pagos_consolidado c
        SET estado_academico = v.estacad,
            ultima_situacion = COALESCE(v.tipositu, c.ultima_situacion)
        FROM (
          SELECT UNNEST($1::text[]) AS codcli,
                 UNNEST($2::text[]) AS estacad,
                 UNNEST($3::text[]) AS tipositu
        ) v
        WHERE c.codcli = v.codcli
          AND c.periodo_rematricula = $4
        `,
        [cods, estados, tipos, PERIODO_REMAT],
      )
      await pg.query(
        `
        UPDATE public.mnp_mv_alumnos_matricular_periodo p
        SET estado_academico = v.estacad
        FROM (
          SELECT UNNEST($1::text[]) AS codcli, UNNEST($2::text[]) AS estacad
        ) v
        WHERE p.codcli = v.codcli
          AND p.anio_matricula = $3
          AND p.periodo_matricula = $4
        `,
        [cods, estados, ANIO, PERIODO],
      )
    }
    await pg.query('COMMIT')
  } catch (err) {
    await pg.query('ROLLBACK')
    throw err
  }

  const { rows: after } = await pg.query(`
    SELECT UPPER(BTRIM(d.estado_academico)) AS estado, count(*)::int AS n
    FROM public.mnp_datos_alumnos d
    JOIN public.mnp_cartera_beneficios b
      ON b.codcli_excel = d.codcli AND b.periodo = '2027-01' AND b.fuerza_aplica
    GROUP BY 1 ORDER BY 2 DESC
  `)
  console.log('after_datos', after)
  await pg.end()
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
