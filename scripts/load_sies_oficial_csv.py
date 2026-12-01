#!/usr/bin/env python3
"""Carga alumnos_SIES_*.csv en public.mnp_sies_oficial (reemplazo del periodo)."""

from __future__ import annotations

import argparse
import csv
import sys
from pathlib import Path


def rut_norm(rut: str, dig: str, rut_dv: str) -> str | None:
    raw = (rut_dv or "").strip().upper()
    if not raw:
        r = (rut or "").strip()
        d = (dig or "").strip().upper()
        if not r or not d:
            return None
        raw = f"{r}{d}"
    norm = "".join(ch for ch in raw if ch.isalnum()).upper()
    return norm or None


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("csv_path", type=Path)
    ap.add_argument("--anio", type=int, default=2027)
    ap.add_argument("--semestre", type=int, default=1)
    ap.add_argument("--fuente", default=None, help="Nombre de fuente (default: basename CSV)")
    ap.add_argument(
        "--out-sql",
        type=Path,
        default=None,
        help="Escribe SQL INSERT (sin conectar a DB)",
    )
    args = ap.parse_args()

    if not args.csv_path.is_file():
        print(f"No existe {args.csv_path}", file=sys.stderr)
        return 1

    fuente = args.fuente or args.csv_path.name
    ruts: list[str] = []
    with args.csv_path.open(newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f, delimiter=";")
        for row in reader:
            n = rut_norm(row.get("RUT", ""), row.get("DIG", ""), row.get("rut+dv", ""))
            if n:
                ruts.append(n)

    uniq = sorted(set(ruts))
    print(f"filas={len(ruts)} unicos={len(uniq)} periodo={args.anio}-{args.semestre} fuente={fuente}")

    lines = [
        "BEGIN;",
        f"DELETE FROM public.mnp_sies_oficial WHERE anio_periodo = {args.anio} AND semestre_periodo = {args.semestre};",
    ]
    # batch inserts
    batch: list[str] = []
    for i, rut in enumerate(uniq, 1):
        batch.append(
            f"('{rut}', {args.anio}, {args.semestre}, '{fuente.replace(chr(39), chr(39)+chr(39))}')"
        )
        if len(batch) >= 200 or i == len(uniq):
            lines.append(
                "INSERT INTO public.mnp_sies_oficial (rut_norm, anio_periodo, semestre_periodo, fuente) VALUES\n"
                + ",\n".join(batch)
                + ";"
            )
            batch = []
    lines.append(
        f"SELECT count(*) AS cargados FROM public.mnp_sies_oficial "
        f"WHERE anio_periodo = {args.anio} AND semestre_periodo = {args.semestre};"
    )
    lines.append("COMMIT;")
    sql = "\n".join(lines) + "\n"

    out = args.out_sql or Path(f"/tmp/load_sies_{args.anio}_{args.semestre}.sql")
    out.write_text(sql, encoding="utf-8")
    print(f"SQL escrito en {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
