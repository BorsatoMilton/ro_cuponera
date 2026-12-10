import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/server/db";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const lat = Number(searchParams.get("lat"));
  const lng = Number(searchParams.get("lng"));
  const tieneCoords = Number.isFinite(lat) && Number.isFinite(lng);

  const { rows } = await pool.query(
    `SELECT
       c.id,
       c.comercio_id,
       co.nombre AS comercio_nombre,
       co.direccion AS comercio_direccion,
       co.latitud,
       co.longitud,
       c.rubro_id,
       r.nombre AS rubro_nombre,
       r.icono AS rubro_icono,
       r.color AS rubro_color,
       c.producto,
       c.tipo_beneficio,
       c.valor::float8 AS valor,
       c.detalle_beneficio,
       c.cupo_diario,
       cupos_disponibles(c.id) AS cupos_disponibles,
       c.validez_minutos,
       c.fin,
       CASE
         WHEN $1::boolean THEN ROUND(
           ST_Distance(
             co.ubicacion,
             ST_SetSRID(ST_MakePoint($3, $2), 4326)::geography
           )
         )::int
         ELSE NULL
       END AS distancia_metros
     FROM cupones c
     JOIN comercios co ON co.id = c.comercio_id
     JOIN rubros r ON r.id = c.rubro_id
     WHERE c.estado = 'activo'
       AND co.estado = 'activo'
       AND NOW() >= c.inicio
       AND NOW() < c.fin
     ORDER BY distancia_metros ASC NULLS LAST, c.id DESC`,
    [tieneCoords, tieneCoords ? lat : 0, tieneCoords ? lng : 0]
  );

  return NextResponse.json({ cupones: rows });
}