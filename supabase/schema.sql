-- ============================================================================
-- Mahnic RotaPonto v2 — Schema PostgreSQL para Supabase (Nuvem em Tempo Real)
-- Como usar:
-- 1. Acesse https://supabase.com e crie um projeto gratuito.
-- 2. No menu lateral, clique em "SQL Editor" -> "New query".
-- 3. Cole este script inteiro e clique em "Run".
-- 4. Em "Project Settings" -> "API", copie a "Project URL" e a "anon public key"
--    e cole no Painel Gestor do Mahnic RotaPonto v2 (botão "Nuvem / Banco").
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.rp_settings (
  id TEXT PRIMARY KEY DEFAULT 'main',
  company_name TEXT NOT NULL DEFAULT 'Mahnic Soluções Logísticas Ltda.',
  cnpj TEXT NOT NULL DEFAULT '01.657.287/0001-90',
  match_threshold NUMERIC NOT NULL DEFAULT 72,
  antt_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_nsr BIGINT NOT NULL DEFAULT 100,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.rp_users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  cpf TEXT NOT NULL UNIQUE,
  pin TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'motorista',
  matricula TEXT NOT NULL DEFAULT '',
  cnh TEXT NOT NULL DEFAULT '',
  unit TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  hourly_rate NUMERIC NOT NULL DEFAULT 18.50,
  default_vehicle_id TEXT,
  face_base_photo TEXT,
  face_descriptor JSONB,
  face_enrolled_at TIMESTAMPTZ,
  face_is_demo BOOLEAN NOT NULL DEFAULT TRUE,
  is_demo_account BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.rp_vehicles (
  id TEXT PRIMARY KEY,
  plate TEXT NOT NULL UNIQUE,
  model TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'Carreta Pesada',
  year INTEGER NOT NULL DEFAULT 2025,
  odometer BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ativo',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.rp_punches (
  id TEXT PRIMARY KEY,
  nsr BIGINT NOT NULL,
  driver_id TEXT NOT NULL,
  driver_name TEXT NOT NULL,
  driver_cpf TEXT NOT NULL,
  driver_matricula TEXT NOT NULL DEFAULT '',
  event_type TEXT NOT NULL,
  "timestamp" TIMESTAMPTZ NOT NULL,
  vehicle_id TEXT,
  plate TEXT NOT NULL DEFAULT '',
  vehicle_model TEXT NOT NULL DEFAULT '',
  odometer BIGINT NOT NULL DEFAULT 0,
  km_delta BIGINT NOT NULL DEFAULT 0,
  gps JSONB,
  note TEXT NOT NULL DEFAULT '',
  base_photo TEXT,
  live_photo TEXT,
  biometrics JSONB,
  prev_hash TEXT NOT NULL DEFAULT 'GENESIS',
  sha256 TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rp_punches_driver_ts ON public.rp_punches (driver_id, "timestamp" DESC);
CREATE INDEX IF NOT EXISTS idx_rp_punches_ts ON public.rp_punches ("timestamp" DESC);
CREATE INDEX IF NOT EXISTS idx_rp_users_cpf ON public.rp_users (cpf);
CREATE INDEX IF NOT EXISTS idx_rp_vehicles_plate ON public.rp_vehicles (plate);

-- Habilita Row Level Security (RLS) com políticas para acesso do PWA via anon key
ALTER TABLE public.rp_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rp_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rp_vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rp_punches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "rp_settings_all" ON public.rp_settings;
CREATE POLICY "rp_settings_all" ON public.rp_settings FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rp_users_all" ON public.rp_users;
CREATE POLICY "rp_users_all" ON public.rp_users FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rp_vehicles_all" ON public.rp_vehicles;
CREATE POLICY "rp_vehicles_all" ON public.rp_vehicles FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rp_punches_all" ON public.rp_punches;
CREATE POLICY "rp_punches_all" ON public.rp_punches FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- Garante registro inicial de configurações da Mahnic
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON TABLE public.rp_settings, public.rp_users, public.rp_vehicles, public.rp_punches TO anon, authenticated;

INSERT INTO public.rp_settings (id, company_name, cnpj, match_threshold, last_nsr)
VALUES ('main', 'Mahnic Soluções Logísticas Ltda.', '01.657.287/0001-90', 72, 100)
ON CONFLICT (id) DO NOTHING;
