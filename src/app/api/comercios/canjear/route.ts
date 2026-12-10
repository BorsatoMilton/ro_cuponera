import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/server/db";
import { obtenerSesionComercio } from "@/lib/server/auth";

export async function POST(req: NextRequest) {
  const sesion = await obtenerSesionComercio();
  if (!sesion) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const codigo = String(body.codigo || "").trim().toUpperCase();

    if (!codigo) {
      return NextResponse.json(
        { error: "Ingresá el código del cupón" },
        { status: 400 }
      );
    }

    const { rows } = await pool.query(
      "SELECT * FROM canjear_cupon($1, $2)",
      [codigo, sesion.comercio_id]
    );

    const resultado = rows[0];
    if (!resultado || !resultado.ok) {
      return NextResponse.json(
        { ok: false, error: resultado?.mensaje || "Código inválido" },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      mensaje: resultado.mensaje,
      cupon_emitido_id: resultado.cupon_emitido_id,
      producto: resultado.producto,
    });
  } catch {
    return NextResponse.json(
      { error: "No pudimos validar el código" },
      { status: 500 }
    );
  }
}