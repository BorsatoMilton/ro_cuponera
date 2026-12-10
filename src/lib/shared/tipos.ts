export type CodigoBeneficio =
  | "2x1"
  | "precio_cerrado"
  | "porcentaje"
  | (string & {});

export interface Rubro {
  id: number;
  nombre: string;
  icono: string;
  color: string;
}

export interface TipoBeneficio {
  codigo: CodigoBeneficio;
  nombre: string;
  requiere_valor: boolean;
}

export interface CuponPublico {
  id: number;
  comercio_id: number;
  comercio_nombre: string;
  comercio_direccion: string;
  latitud: number;
  longitud: number;
  rubro_id: number;
  rubro_nombre: string;
  rubro_icono: string;
  rubro_color: string;
  producto: string;
  tipo_beneficio: CodigoBeneficio;
  valor: number | null;
  detalle_beneficio: string | null;
  cupo_diario: number;
  cupos_disponibles: number;
  validez_minutos: number;
  fin: string;
  distancia_metros: number | null;
}

export interface CuponEmitido {
  id: number;
  cupon_id: number;
  codigo: string;
  emitido_en: string;
  vence_en: string;
  estado: "emitido" | "canjeado";
  comercio_nombre: string;
  producto: string;
}

export interface DatosCuponEmitido {
  codigo: string;
  vence_en: string;
  comercio_nombre: string;
  producto: string;
}