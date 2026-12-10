import { NextResponse } from "next/server";
import { pool } from "@/lib/server/db";
import { obtenerSesionComercio } from "@/lib/server/auth";

export async function GET() {
  const sesion = await obtenerSesionComercio();
  if (!sesion) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const { rows } = await pool.query(
    `SELECT
       ce.id,
       ce.codigo,
       ce.email,
       ce.canjeado_en,
       c.producto,
       c.tipo_beneficio,
       c.valor::float8 AS valor,
       c.detalle_beneficio
     FROM cupones_emitidos ce
     JOIN cupones c ON c.id = ce.cupon_id
     WHERE c.comercio_id = $1
       AND ce.estado = 'canjeado'
     ORDER BY ce.canjeado_en DESC
     LIMIT 50`,
    [sesion.comercio_id]
  );

  return NextResponse.json({ canjes: rows });
}