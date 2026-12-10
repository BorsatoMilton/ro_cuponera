import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/server/db";
import {
  COOKIE_COMERCIO,
  SesionComercio,
  firmar,
  opcionesCookie,
} from "@/lib/server/auth";

export async function POST(req: NextRequest) {
  try {
    const { email, clave } = await req.json();
    const correo = String(email || "").trim().toLowerCase();
    const pass = String(clave || "");

    if (!correo || !pass) {
      return NextResponse.json(
        { error: "Completá correo y contraseña" },
        { status: 400 }
      );
    }

    const { rows } = await pool.query(
      `SELECT id, nombre, email, clave_hash, estado
       FROM comercios
       WHERE email = $1`,
      [correo]
    );

    const comercio = rows[0];
    if (!comercio || !(await bcrypt.compare(pass, comercio.clave_hash))) {
      return NextResponse.json(
        { error: "Correo o contraseña incorrectos" },
        { status: 401 }
      );
    }

    if (comercio.estado !== "activo") {
      return NextResponse.json(
        { error: "Este comercio se encuentra suspendido" },
        { status: 403 }
      );
    }

    const sieteDias = 7 * 24 * 60 * 60;
    const token = firmar<SesionComercio>({
      comercio_id: comercio.id,
      email: comercio.email,
      exp: Date.now() + sieteDias * 1000,
    });

    const res = NextResponse.json({
      ok: true,
      comercio: {
        id: comercio.id,
        nombre: comercio.nombre,
        email: comercio.email,
      },
    });
    res.cookies.set(COOKIE_COMERCIO, token, opcionesCookie(sieteDias));
    return res;
  } catch {
    return NextResponse.json(
      { error: "No pudimos iniciar sesión" },
      { status: 500 }
    );
  }
}