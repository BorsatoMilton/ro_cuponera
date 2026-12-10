import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/server/db";

export async function POST(req: NextRequest) {
  try {
    const { cupon_id, email } = await req.json();
    const correo = String(email || "").trim().toLowerCase();

    if (!cupon_id) {
      return NextResponse.json({ error: "Falta el cupón" }, { status: 400 });
    }
    if (!correo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
      return NextResponse.json(
        { error: "Ingresá un correo electrónico válido" },
        { status: 400 }
      );
    }

    const { rows } = await pool.query(
      "SELECT * FROM emitir_cupon($1, $2)",
      [Number(cupon_id), correo]
    );

    return NextResponse.json({ ok: true, emitido: rows[0] });
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : "No pudimos generar el cupón";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}