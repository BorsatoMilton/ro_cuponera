import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/server/db";
import { obtenerSesionComercio } from "@/lib/server/auth";

export async function GET() {
  const sesion = await obtenerSesionComercio();
  if (!sesion) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const { rows } = await pool.query(
    `SELECT
       c.id,
       c.producto,
       c.tipo_beneficio,
       c.valor::float8 AS valor,
       c.detalle_beneficio,
       c.cupo_diario,
       cupos_disponibles(c.id) AS cupos_disponibles,
       c.validez_minutos,
       c.inicio,
       c.fin,
       c.estado,
       c.creado_en,
       (
         SELECT COUNT(*)::int
         FROM cupones_emitidos ce
         WHERE ce.cupon_id = c.id
           AND (ce.emitido_en AT TIME ZONE 'America/Argentina/Buenos_Aires')::DATE =
               (NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires')::DATE
       ) AS emitidos_hoy,
       (
         SELECT COUNT(*)::int
         FROM cupones_emitidos ce
         WHERE ce.cupon_id = c.id
           AND ce.estado = 'canjeado'
       ) AS canjeados_total
     FROM cupones c
     WHERE c.comercio_id = $1
       AND c.estado <> 'eliminado'
     ORDER BY c.creado_en DESC`,
    [sesion.comercio_id]
  );

  return NextResponse.json({ cupones: rows });
}

export async function POST(req: NextRequest) {
  const sesion = await obtenerSesionComercio();
  if (!sesion) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const producto = String(body.producto || "").trim();
    const tipoBeneficio = String(body.tipo_beneficio || "").trim();
    const detalleBeneficio = body.detalle_beneficio
      ? String(body.detalle_beneficio).trim()
      : null;
    const cupoDiario = Number(body.cupo_diario);
    const validezMinutos =
      body.validez_minutos !== undefined && body.validez_minutos !== null
        ? Number(body.validez_minutos)
        : 120;
    const fin = body.fin ? new Date(body.fin) : null;
    const inicio = body.inicio ? new Date(body.inicio) : new Date();

    if (producto.length < 3) {
      return NextResponse.json(
        { error: "El nombre del producto debe tener al menos 3 caracteres" },
        { status: 400 }
      );
    }

    if (!Number.isInteger(cupoDiario) || cupoDiario <= 0) {
      return NextResponse.json(
        { error: "El cupo diario debe ser un número entero mayor a 0" },
        { status: 400 }
      );
    }

    if (!Number.isInteger(validezMinutos) || validezMinutos <= 0) {
      return NextResponse.json(
        { error: "La duración en minutos debe ser un número entero mayor a 0" },
        { status: 400 }
      );
    }

    if (!fin || Number.isNaN(fin.getTime()) || fin <= inicio) {
      return NextResponse.json(
        { error: "La fecha de vencimiento debe ser posterior al inicio" },
        { status: 400 }
      );
    }

    const tipoRes = await pool.query(
      "SELECT codigo, requiere_valor FROM tipos_beneficio WHERE codigo = $1 AND activo = TRUE",
      [tipoBeneficio]
    );
    const tipo = tipoRes.rows[0];

    if (!tipo) {
      return NextResponse.json(
        { error: "El tipo de beneficio no es válido" },
        { status: 400 }
      );
    }

    let valorNumerico: number | null = null;
    if (tipo.requiere_valor) {
      valorNumerico = Number(body.valor);
      if (!Number.isFinite(valorNumerico) || valorNumerico <= 0) {
        return NextResponse.json(
          { error: "Ingresá un valor numérico mayor a 0 para este beneficio" },
          { status: 400 }
        );
      }
      if (tipo.codigo === "porcentaje" && valorNumerico > 100) {
        return NextResponse.json(
          { error: "El porcentaje de descuento no puede superar el 100%" },
          { status: 400 }
        );
      }
    }

    const comercioRes = await pool.query(
      "SELECT rubro_id FROM comercios WHERE id = $1 AND estado = 'activo'",
      [sesion.comercio_id]
    );
    const comercio = comercioRes.rows[0];

    if (!comercio) {
      return NextResponse.json(
        { error: "Comercio no encontrado o suspendido" },
        { status: 403 }
      );
    }

    const { rows } = await pool.query(
      `INSERT INTO cupones (
         comercio_id,
         rubro_id,
         producto,
         tipo_beneficio,
         valor,
         detalle_beneficio,
         cupo_diario,
         validez_minutos,
         inicio,
         fin
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING
         id,
         producto,
         tipo_beneficio,
         valor::float8 AS valor,
         detalle_beneficio,
         cupo_diario,
         validez_minutos,
         inicio,
         fin,
         estado,
         creado_en`,
      [
        sesion.comercio_id,
        comercio.rubro_id,
        producto,
        tipo.codigo,
        valorNumerico,
        detalleBeneficio,
        cupoDiario,
        validezMinutos,
        inicio.toISOString(),
        fin.toISOString(),
      ]
    );

    return NextResponse.json({ ok: true, cupon: rows[0] }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "No pudimos crear la promoción" },
      { status: 500 }
    );
  }
}