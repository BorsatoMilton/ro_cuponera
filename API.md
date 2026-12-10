# Contrato de API — compreLocal (Backend)

Base URL local: `http://localhost:3000/api`  
Formato de intercambio: `application/json`

---

## Notas importantes para el equipo de Frontend

1. **Autenticación de Vecinos:** No existe login ni registro para usuarios finales. El vecino navega libremente y solo ingresa su `email` en el momento de generar un cupón (`POST /api/cupones/emitir`). Conviene persistir ese email en `localStorage` para autocompletar futuros canjes y consultar `GET /api/cupones/mis-cupones`.
2. **Autenticación de Comercios:** Funciona mediante cookie `HttpOnly` (`ro_comercio`). Si el frontend corre en el mismo proyecto Next.js, el navegador envía la cookie automáticamente. Si corre en otro origen/puerto, incluir `credentials: "include"` en `fetch`.
3. **Catálogos dinámicos:** Tanto los rubros (`GET /api/rubros`) como los tipos de descuento (`GET /api/tipos-beneficio`) se obtienen de la API para permitir agregar nuevos sin modificar el frontend.
4. **Cuentas demo de Comercio:**
   * `brasa@demo.com` / `demo1234` (La Brasa Burger)
   * `cafe@demo.com` / `demo1234` (Café del Pasaje)
   * `sur@demo.com` / `demo1234` (Indumentaria Sur)

---

## 1. Endpoints Públicos (Vista Vecino)

### `GET /api/rubros`
Lista todas las categorías disponibles.

* **Respuesta `200`:**
```json
{
  "rubros": [
    { "id": 1, "nombre": "Gastronomía", "icono": "utensils", "color": "#E65100" }
  ]
}
```

---

### `GET /api/tipos-beneficio`
Lista los tipos de descuento activos en la plataforma.

* **Respuesta `200`:**
```json
{
  "tipos": [
    { "codigo": "2x1", "nombre": "2x1", "requiere_valor": false },
    { "codigo": "precio_cerrado", "nombre": "Precio cerrado", "requiere_valor": true },
    { "codigo": "porcentaje", "nombre": "Porcentaje de descuento", "requiere_valor": true }
  ]
}
```

---

### `GET /api/cupones`
Lista todas las promociones activas y vigentes. Si se envían coordenadas GPS, calcula `distancia_metros` mediante PostGIS y ordena de más cercano a más lejano.

* **Query Params (opcionales):**
  * `lat` (number): Latitud del usuario (ej. `-32.9468`)
  * `lng` (number): Longitud del usuario (ej. `-60.6393`)
* **Respuesta `200`:**
```json
{
  "cupones": [
    {
      "id": 1,
      "comercio_id": 1,
      "comercio_nombre": "La Brasa Burger",
      "comercio_direccion": "Av. Pellegrini 1420, Rosario",
      "latitud": -32.9562,
      "longitud": -60.6448,
      "rubro_id": 1,
      "rubro_nombre": "Gastronomía",
      "rubro_icono": "utensils",
      "rubro_color": "#E65100",
      "producto": "Hamburguesa Doble Cheddar con Papas",
      "tipo_beneficio": "2x1",
      "valor": null,
      "detalle_beneficio": null,
      "cupo_diario": 25,
      "cupos_disponibles": 24,
      "fin": "2026-12-20T20:00:00.000Z",
      "distancia_metros": 1165
    }
  ]
}
```

---

### `POST /api/cupones/emitir`
Genera un código único (`CL-XXXXXX`) válido por 2 horas (o hasta el fin de la promoción) y descuenta 1 cupo diario. Si el usuario ya generó ese cupón y sigue vigente sin canjear, devuelve el mismo código existente (`ya_existia: true`).

* **Body JSON:**
```json
{
  "cupon_id": 1,
  "email": "vecino@gmail.com"
}
```
* **Respuesta `200`:**
```json
{
  "ok": true,
  "emitido": {
    "cupon_emitido_id": 10,
    "codigo": "CL-9A4K2M",
    "emitido_en": "2026-12-10T20:45:00.000Z",
    "vence_en": "2026-12-10T22:45:00.000Z",
    "ya_existia": false
  }
}
```
* **Errores `400`:** `{ "error": "Se agotó el cupo disponible por hoy" }` / `"Ya usaste o generaste esta promoción anteriormente con este correo"` / `"Ingresá un correo electrónico válido"`.

---

### `GET /api/cupones/mis-cupones`
Devuelve el historial de cupones asociados a un correo electrónico.

* **Query Params:**
  * `email` (string, requerido)
* **Respuesta `200`:**
```json
{
  "cupones": [
    {
      "id": 10,
      "cupon_id": 1,
      "codigo": "CL-9A4K2M",
      "emitido_en": "2026-12-10T20:45:00.000Z",
      "vence_en": "2026-12-10T22:45:00.000Z",
      "estado": "emitido",
      "comercio_nombre": "La Brasa Burger",
      "producto": "Hamburguesa Doble Cheddar con Papas"
    }
  ]
}
```

---

## 2. Autenticación de Comercios

### `POST /api/auth/comercio/login`
Inicia sesión como comercio y setea la cookie `ro_comercio`.

* **Body JSON:**
```json
{
  "email": "brasa@demo.com",
  "clave": "demo1234"
}
```
* **Respuesta `200`:**
```json
{
  "ok": true,
  "comercio": {
    "id": 1,
    "nombre": "La Brasa Burger",
    "email": "brasa@demo.com"
  }
}
```
* **Errores:** `401` (`"Correo o contraseña incorrectos"`), `403` (`"Este comercio se encuentra suspendido"`).

---

### `GET /api/auth/yo`
Devuelve los datos del comercio autenticado actualmente o `null` si no hay sesión activa.

* **Respuesta `200`:**
```json
{
  "comercio": {
    "id": 1,
    "nombre": "La Brasa Burger",
    "email": "brasa@demo.com",
    "direccion": "Av. Pellegrini 1420, Rosario",
    "rubro_id": 1,
    "latitud": -32.9562,
    "longitud": -60.6448
  }
}
```

---

### `POST /api/auth/salir`
Cierra la sesión del comercio eliminando la cookie `ro_comercio`.

* **Respuesta `200`:** `{ "ok": true }`

---

## 3. Panel del Comercio (Requieren cookie `ro_comercio`)

Todos estos endpoints devuelven `401` (`{ "error": "No autorizado" }`) si no hay sesión de comercio válida.

### `GET /api/comercios/cupones`
Lista todas las promociones creadas por el comercio autenticado (activas y pausadas) junto con métricas de uso.

* **Respuesta `200`:**
```json
{
  "cupones": [
    {
      "id": 1,
      "rubro_id": 1,
      "rubro_nombre": "Gastronomía",
      "producto": "Hamburguesa Doble Cheddar con Papas",
      "tipo_beneficio": "2x1",
      "tipo_beneficio_nombre": "2x1",
      "valor": null,
      "detalle_beneficio": null,
      "cupo_diario": 25,
      "cupos_disponibles": 24,
      "validez_minutos": 120,
      "inicio": "2026-12-09T20:00:00.000Z",
      "fin": "2026-12-20T20:00:00.000Z",
      "estado": "activo",
      "creado_en": "2026-12-09T20:00:00.000Z",
      "emitidos_hoy": 1,
      "total_canjeados": 0
    }
  ]
}
```

---

### `POST /api/comercios/cupones`
Crea una nueva promoción vinculada al comercio logueado.

* **Body JSON:**
```json
{
  "producto": "Pizza Muzzarella Grande",
  "tipo_beneficio": "precio_cerrado",
  "valor": 8500,
  "detalle_beneficio": null,
  "validez_minutos": 120,
  "cupo_diario": 20,
  "fin": "2026-12-31T23:59:59.000Z"
}
```
*(Nota: `valor` es obligatorio cuando el tipo elegido en `/api/tipos-beneficio` tiene `requiere_valor: true`; si es `2x1`, enviar `null` o no enviarlo. `rubro_id` es opcional; si se omite, toma el rubro del comercio).*
* **Respuesta `201`:**
```json
{
  "ok": true,
  "cupon": {
    "id": 4,
    "producto": "Pizza Muzzarella Grande",
    "tipo_beneficio": "precio_cerrado",
    "valor": 8500,
    "detalle_beneficio": null,
    "cupo_diario": 20,
    "inicio": "2026-12-10T20:50:00.000Z",
    "fin": "2026-12-31T23:59:59.000Z",
    "estado": "activo"
  }
}
```

---

### `PATCH /api/comercios/cupones/[id]`
Pausa, reactiva o elimina una promoción propia del comercio.

* **Body JSON:**
```json
{
  "estado": "pausado"
}
```
*(Valores permitidos: `"activo"`, `"pausado"`, `"eliminado"`).*
* **Respuesta `200`:** `{ "ok": true, "cupon": { "id": 4, "estado": "pausado" } }`

---

### `POST /api/comercios/canjear`
Valida y marca como canjeado en caja un código `CL-XXXXXX` presentado por un vecino.

* **Body JSON:**
```json
{
  "codigo": "CL-9A4K2M"
}
```
* **Respuesta `200`:**
```json
{
  "ok": true,
  "mensaje": "Cupón canjeado con éxito",
  "cupon_emitido_id": 10,
  "producto": "Hamburguesa Doble Cheddar con Papas"
}
```
* **Errores `400`:** `{ "ok": false, "error": "Código inexistente" }` / `"Este código pertenece a otro comercio"` / `"Este cupón ya fue canjeado"` / `"El cupón está vencido"`.

---

### `GET /api/comercios/canjes`
Devuelve los últimos 30 cupones canjeados en el local.

* **Respuesta `200`:**
```json
{
  "canjes": [
    {
      "id": 10,
      "codigo": "CL-9A4K2M",
      "email": "vecino@gmail.com",
      "canjeado_en": "2026-12-10T21:05:00.000Z",
      "producto": "Hamburguesa Doble Cheddar con Papas",
      "tipo_beneficio": "2x1",
      "valor": null
    }
  ]
}
```