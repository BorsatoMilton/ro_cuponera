import { NextResponse } from "next/server";
import { pool } from "@/lib/server/db";

export async function GET() {
  const { rows } = await pool.query(
    "SELECT id, nombre, icono, color FROM rubros ORDER BY id ASC"
  );
  return NextResponse.json({ rubros: rows });
}