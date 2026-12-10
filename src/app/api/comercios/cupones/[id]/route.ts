import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/server/db";
import { obtenerSesionComercio } from "@/lib/server/auth";

const ESTADOS_VALIDOS = new Set(["activo", "pausado", "eliminado"]);

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const sesion = await obtenerSesionComercio();
  if (!sesion) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const { id } = await params;
  const cuponId = Number(id);
  if (!Number.isInteger(cuponId) || cuponId <= 0) {
    return NextResponse.json({ error: "ID de cupón inválido" }, { status: 400 });
  }

  try {
    const body = await req.json();
    const estado = String(body.estado || "").trim();

    if (!ESTADOS_VALIDOS.has(estado)) {
      return NextResponse.json(
        { error: "Estado inválido. Usá: activo, pausado o eliminado" },
        { status: 400 }
      );
    }

    const { rows } = await pool.query(
      `UPDATE cupones
       SET estado = $1
       WHERE id = $2
         AND comercio_id = $3
         AND estado <> 'eliminado'
       RETURNING id, producto, estado`,
      [estado, cuponId, sesion.comercio_id]
    );

    if (!rows[0]) {
      return NextResponse.json(
        { error: "Promoción no encontrada" },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, cupon: rows[0] });
  } catch {
    return NextResponse.json(
      { error: "No pudimos actualizar la promoción" },
      { status: 500 }
    );
  }
}