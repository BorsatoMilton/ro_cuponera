CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. CATÁLOGOS (Rubros y Tipos de Beneficio extensibles)
-- ----------------------------------------------------------------------------

CREATE TABLE rubros (
  id SERIAL PRIMARY KEY,
  nombre VARCHAR(50) NOT NULL UNIQUE,
  icono VARCHAR(50) NOT NULL,
  color VARCHAR(20) NOT NULL
);

CREATE TABLE tipos_beneficio (
  codigo VARCHAR(30) PRIMARY KEY, -- ej: '2x1', 'precio_cerrado', 'porcentaje'
  nombre VARCHAR(60) NOT NULL,
  requiere_valor BOOLEAN NOT NULL DEFAULT FALSE,
  activo BOOLEAN NOT NULL DEFAULT TRUE
);

-- ----------------------------------------------------------------------------
-- 2. ACTORES (Vecinos por Email y Comercios)
-- ----------------------------------------------------------------------------


CREATE TABLE comercios (
  id SERIAL PRIMARY KEY,
  nombre VARCHAR(120) NOT NULL,
  direccion VARCHAR(200) NOT NULL,
  rubro_id INT NOT NULL REFERENCES rubros(id),
  latitud DOUBLE PRECISION NOT NULL,
  longitud DOUBLE PRECISION NOT NULL,
  ubicacion GEOGRAPHY(Point, 4326) GENERATED ALWAYS AS (
    ST_SetSRID(ST_MakePoint(longitud, latitud), 4326)::geography
  ) STORED,
  email VARCHAR(150) NOT NULL UNIQUE,
  clave_hash TEXT NOT NULL,
  estado VARCHAR(20) NOT NULL DEFAULT 'activo'
    CHECK (estado IN ('activo', 'suspendido')),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_comercios_ubicacion ON comercios USING GIST (ubicacion);

-- ----------------------------------------------------------------------------
-- 3. CUPONES Y CANJES
-- ----------------------------------------------------------------------------

CREATE TABLE cupones (
  id SERIAL PRIMARY KEY,
  comercio_id INT NOT NULL REFERENCES comercios(id),
  rubro_id INT NOT NULL REFERENCES rubros(id),
  producto VARCHAR(160) NOT NULL CHECK (char_length(trim(producto)) >= 3),
  tipo_beneficio VARCHAR(30) NOT NULL REFERENCES tipos_beneficio(codigo),
  valor NUMERIC(12, 2),
  detalle_beneficio VARCHAR(120),
  cupo_diario INT NOT NULL CHECK (cupo_diario > 0),
  validez_minutos INT NOT NULL DEFAULT 120 CHECK (validez_minutos > 0),
  inicio TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  fin TIMESTAMPTZ NOT NULL,
  estado VARCHAR(20) NOT NULL DEFAULT 'activo'
    CHECK (estado IN ('activo', 'pausado', 'eliminado')),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_vigencia CHECK (fin > inicio)
);

CREATE INDEX idx_cupones_activos ON cupones (estado, fin) WHERE estado = 'activo';

CREATE TABLE cupones_emitidos (
  id SERIAL PRIMARY KEY,
  cupon_id INT NOT NULL REFERENCES cupones(id),
  email VARCHAR(150) NOT NULL,
  codigo VARCHAR(12) NOT NULL UNIQUE,
  emitido_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  vence_en TIMESTAMPTZ NOT NULL,
  estado VARCHAR(20) NOT NULL DEFAULT 'emitido'
    CHECK (estado IN ('emitido', 'canjeado')),
  canjeado_en TIMESTAMPTZ,
  CONSTRAINT uq_email_por_cupon UNIQUE (cupon_id, email)
);

CREATE INDEX idx_emitidos_cupon_fecha ON cupones_emitidos (cupon_id, emitido_en);

-- ----------------------------------------------------------------------------
-- 4. FUNCIONES DE NEGOCIO (Generación, Cupos, Emisión y Canje en Panel)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION generar_codigo()
RETURNS VARCHAR AS $$
DECLARE
  alfabeto CONSTANT TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  resultado TEXT;
  i INT;
BEGIN
  LOOP
    resultado := 'CL-';
    FOR i IN 1..6 LOOP
      resultado := resultado || substr(alfabeto, 1 + floor(random() * length(alfabeto))::INT, 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM cupones_emitidos WHERE codigo = resultado);
  END LOOP;
  RETURN resultado;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION cupos_disponibles(p_cupon_id INT)
RETURNS INT AS $$
DECLARE
  v_cupo_diario INT;
  v_emitidos_hoy INT;
BEGIN
  SELECT cupo_diario INTO v_cupo_diario
  FROM cupones
  WHERE id = p_cupon_id AND estado = 'activo' AND NOW() < fin;

  IF v_cupo_diario IS NULL THEN
    RETURN 0;
  END IF;

  SELECT COUNT(*) INTO v_emitidos_hoy
  FROM cupones_emitidos
  WHERE cupon_id = p_cupon_id
    AND (emitido_en AT TIME ZONE 'America/Argentina/Buenos_Aires')::DATE =
        (NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires')::DATE;

  RETURN GREATEST(0, v_cupo_diario - v_emitidos_hoy);
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION emitir_cupon(p_cupon_id INT, p_email VARCHAR)
RETURNS TABLE (
  cupon_emitido_id INT,
  codigo VARCHAR,
  emitido_en TIMESTAMPTZ,
  vence_en TIMESTAMPTZ,
  ya_existia BOOLEAN
) AS $$
DECLARE
  v_email VARCHAR := LOWER(TRIM(p_email));
  v_cupon RECORD;
  v_existente RECORD;
  v_disponibles INT;
  v_nuevo_codigo VARCHAR;
  v_vence TIMESTAMPTZ;
  v_nuevo_id INT;
  v_emitido TIMESTAMPTZ;
BEGIN
  IF v_email IS NULL OR v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' THEN
    RAISE EXCEPTION 'Ingresá un correo electrónico válido';
  END IF;

  SELECT c.*, co.estado AS estado_comercio
  INTO v_cupon
  FROM cupones c
  JOIN comercios co ON co.id = c.comercio_id
  WHERE c.id = p_cupon_id
  FOR UPDATE OF c;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La promoción no existe';
  END IF;

  SELECT * INTO v_existente
  FROM cupones_emitidos
  WHERE cupon_id = p_cupon_id AND email = v_email;

  IF FOUND THEN
    IF v_existente.estado = 'emitido' AND v_existente.vence_en > NOW() THEN
      RETURN QUERY SELECT v_existente.id, v_existente.codigo, v_existente.emitido_en, v_existente.vence_en, TRUE;
      RETURN;
    ELSE
      RAISE EXCEPTION 'Ya usaste o generaste esta promoción anteriormente con este correo';
    END IF;
  END IF;

  IF v_cupon.estado <> 'activo' OR v_cupon.estado_comercio <> 'activo' THEN
    RAISE EXCEPTION 'La promoción no está disponible';
  END IF;

  IF NOW() < v_cupon.inicio OR NOW() >= v_cupon.fin THEN
    RAISE EXCEPTION 'La promoción está vencida';
  END IF;

  v_disponibles := cupos_disponibles(p_cupon_id);
  IF v_disponibles <= 0 THEN
    RAISE EXCEPTION 'Se agotó el cupo disponible por hoy';
  END IF;

  v_nuevo_codigo := generar_codigo();
  v_vence := LEAST(
      NOW() + make_interval(mins => v_cupon.validez_minutos),
      v_cupon.fin
  );

  INSERT INTO cupones_emitidos (cupon_id, email, codigo, vence_en)
  VALUES (p_cupon_id, v_email, v_nuevo_codigo, v_vence)
  RETURNING id, cupones_emitidos.emitido_en INTO v_nuevo_id, v_emitido;

  RETURN QUERY SELECT v_nuevo_id, v_nuevo_codigo, v_emitido, v_vence, FALSE;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION canjear_cupon(
  p_codigo VARCHAR,
  p_comercio_id INT
)
RETURNS TABLE (
  ok BOOLEAN,
  mensaje TEXT,
  cupon_emitido_id INT,
  producto VARCHAR
) AS $$
DECLARE
  v_reg RECORD;
BEGIN
  SELECT ce.id, ce.estado, ce.vence_en, c.comercio_id, c.producto
  INTO v_reg
  FROM cupones_emitidos ce
  JOIN cupones c ON c.id = ce.cupon_id
  WHERE ce.codigo = UPPER(TRIM(p_codigo))
  FOR UPDATE OF ce;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, 'Código inexistente'::TEXT, NULL::INT, NULL::VARCHAR;
    RETURN;
  END IF;

  IF v_reg.comercio_id <> p_comercio_id THEN
    RETURN QUERY SELECT FALSE, 'Este código pertenece a otro comercio'::TEXT, NULL::INT, NULL::VARCHAR;
    RETURN;
  END IF;

  IF v_reg.estado = 'canjeado' THEN
    RETURN QUERY SELECT FALSE, 'Este cupón ya fue canjeado'::TEXT, v_reg.id, v_reg.producto;
    RETURN;
  END IF;

  IF v_reg.vence_en <= NOW() THEN
    RETURN QUERY SELECT FALSE, 'El cupón está vencido'::TEXT, v_reg.id, v_reg.producto;
    RETURN;
  END IF;

  UPDATE cupones_emitidos
  SET estado = 'canjeado',
      canjeado_en = NOW()
  WHERE id = v_reg.id;

  RETURN QUERY SELECT TRUE, 'Cupón canjeado con éxito'::TEXT, v_reg.id, v_reg.producto;
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
-- 5. DATOS INICIALES (Rubros, Tipos de Beneficio y Comercios de Prueba)
-- ----------------------------------------------------------------------------

INSERT INTO rubros (nombre, icono, color) VALUES
  ('Gastronomía', 'utensils', '#E65100'),
  ('Indumentaria', 'shirt', '#6A1B9A'),
  ('Tecnología', 'laptop', '#0277BD'),
  ('Estética', 'sparkles', '#C2185B'),
  ('Servicios', 'wrench', '#2E7D32');

INSERT INTO tipos_beneficio (codigo, nombre, requiere_valor) VALUES
  ('2x1', '2x1', FALSE),
  ('precio_cerrado', 'Precio cerrado', TRUE),
  ('porcentaje', 'Porcentaje de descuento', TRUE);

-- Clave de acceso para ambos comercios demo: "demo1234"
INSERT INTO comercios (nombre, direccion, rubro_id, latitud, longitud, email, clave_hash) VALUES
  ('La Brasa Burger', 'Av. Pellegrini 1420, Rosario', 1, -32.9562, -60.6448, 'brasa@demo.com', crypt('demo1234', gen_salt('bf'))),
  ('Café del Pasaje', 'Córdoba 1154, Rosario', 1, -32.9465, -60.6382, 'cafe@demo.com', crypt('demo1234', gen_salt('bf'))),
  ('Indumentaria Sur', 'San Luis 1640, Rosario', 2, -32.9489, -60.6461, 'sur@demo.com', crypt('demo1234', gen_salt('bf')));

INSERT INTO cupones (comercio_id, rubro_id, producto, tipo_beneficio, valor, cupo_diario, validez_minutos, inicio, fin) VALUES
  (1, 1, 'Hamburguesa Doble Cheddar con Papas', '2x1', NULL, 25, 120, NOW() - INTERVAL '1 day', NOW() + INTERVAL '10 days'),
  (2, 1, 'Café de Especialidad + 2 Medialunas', 'precio_cerrado', 5800.00, 15, 60, NOW() - INTERVAL '1 day', NOW() + INTERVAL '10 days'),
  (3, 2, 'Camperas Puffer de Invierno', 'porcentaje', 20, 10, 1440, NOW() - INTERVAL '1 day', NOW() + INTERVAL '10 days');