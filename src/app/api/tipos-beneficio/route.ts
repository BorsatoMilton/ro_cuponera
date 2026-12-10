import { NextResponse } from "next/server";
import { pool } from "@/lib/server/db";

export async function GET() {
  const { rows } = await pool.query(
    `SELECT codigo, nombre, requiere_valor
     FROM tipos_beneficio
     WHERE activo = TRUE
     ORDER BY requiere_valor ASC, nombre ASC`
  );

  return NextResponse.json({ tipos: rows });
}