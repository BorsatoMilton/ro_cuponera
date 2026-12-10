import crypto from "crypto";
import { cookies } from "next/headers";

export const COOKIE_COMERCIO = "ro_comercio";

const SECRET = process.env.AUTH_SECRET || "clave_desarrollo_cambiar_en_prod";

export interface SesionComercio {
  comercio_id: number;
  email: string;
  exp: number;
}

export function firmar<T extends object>(payload: T): string {
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", SECRET).update(data).digest("base64url");
  return `${data}.${sig}`;
}

export function verificar<T extends { exp: number }>(token: string | undefined): T | null {
  if (!token) return null;
  const partes = token.split(".");
  if (partes.length !== 2) return null;

  const [data, sig] = partes;
  const esperada = crypto.createHmac("sha256", SECRET).update(data).digest("base64url");

  if (sig.length !== esperada.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(esperada))) return null;

  try {
    const parsed = JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as T;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function obtenerSesionComercio(): Promise<SesionComercio | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_COMERCIO)?.value;
  return verificar<SesionComercio>(token);
}

export function opcionesCookie(maxAgeSegundos: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSegundos,
  };
}