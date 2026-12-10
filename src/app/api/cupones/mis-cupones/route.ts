import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/server/db";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const email = String(searchParams.get("email") || "").trim().toLowerCase();

  if (!email) {
    return NextResponse.json({ cupones: [] });
  }

  const { rows } = await pool.query(
    `SELECT
       ce.id,
       ce.cupon_id,
       ce.codigo,
       ce.emitido_en,
       ce.vence_en,
       ce.estado,
       co.nombre AS comercio_nombre,
       c.producto
     FROM cupones_emitidos ce
     JOIN cupones c ON c.id = ce.cupon_id
     JOIN comercios co ON co.id = c.comercio_id
     WHERE ce.email = $1
     ORDER BY ce.emitido_en DESC`,
    [email]
  );

  return NextResponse.json({ cupones: rows });
}