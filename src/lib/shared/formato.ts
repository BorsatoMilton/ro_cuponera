import { CodigoBeneficio } from "./tipos";

export const ROSARIO_CENTRO = { lat: -32.9468, lng: -60.6393 };

export function formatearDistancia(metros: number | null): string {
  if (metros === null || !Number.isFinite(metros)) return "Rosario";
  if (metros < 1000) return `${metros} m`;
  return `${(metros / 1000).toFixed(1).replace(".", ",")} km`;
}

export function partesBeneficio(
  tipo: CodigoBeneficio,
  valor: number | null,
  detalle?: string | null
): { grande: string; etiqueta: string } {
  if (tipo === "2x1") {
    return { grande: "2x1", etiqueta: "en el local" };
  }
  if (tipo === "precio_cerrado" && valor !== null) {
    return {
      grande: `$${valor.toLocaleString("es-AR")}`,
      etiqueta: "precio final",
    };
  }
  if (tipo === "porcentaje" && valor !== null) {
    return { grande: `${valor}%`, etiqueta: "OFF" };
  }
  return {
    grande: detalle || "PROMO",
    etiqueta: "especial",
  };
}