import { NextResponse } from "next/server";
import { pool } from "@/lib/server/db";
import { COOKIE_COMERCIO, obtenerSesionComercio } from "@/lib/server/auth";

export async function GET() {
  const sesionC = await obtenerSesionComercio();
  if (!sesionC) return NextResponse.json({ comercio: null });

  const { rows } = await pool.query(
    "SELECT id, nombre, email, direccion, rubro_id, latitud, longitud FROM comercios WHERE id = $1 AND estado = 'activo'",
    [sesionC.comercio_id]
  );

  if (rows[0]) {
    return NextResponse.json({ comercio: rows[0] });
  }

  const res = NextResponse.json({ comercio: null });
  res.cookies.delete(COOKIE_COMERCIO);
  return res;
}