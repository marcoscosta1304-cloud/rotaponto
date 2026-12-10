/**
 * Mahnic RotaPonto v2 — Cliente de Sincronização em Nuvem (Supabase REST / Offline-First)
 */

import { STATIC_CLOUD_CONFIG } from './cloud-config.js';
import { cleanCPF } from './crypto.js';

const CLOUD_CONFIG_KEY = 'rotaponto_v2_cloud_cfg_v1';

export const SUPABASE_SCHEMA_SQL = `CREATE TABLE IF NOT EXISTS public.rp_settings (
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

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON TABLE public.rp_settings, public.rp_users, public.rp_vehicles, public.rp_punches TO anon, authenticated;

INSERT INTO public.rp_settings (id, company_name, cnpj, match_threshold, last_nsr)
VALUES ('main', 'Mahnic Soluções Logísticas Ltda.', '01.657.287/0001-90', 72, 100)
ON CONFLICT (id) DO NOTHING;`;

function normalizeBaseUrl(raw) {
  return String(raw || '').trim().replace(/\/+$/, '');
}

/**
 * Lê parâmetros de provisionamento automático na URL (?sb_url=...&sb_key=...)
 * para configurar celulares de motoristas com 1 clique via WhatsApp.
 */
export function absorbCloudConfigFromUrl() {
  if (typeof window === 'undefined' || !window.location) return false;
  const params = new URLSearchParams(window.location.search);
  const url = normalizeBaseUrl(params.get('sb_url'));
  const anonKey = String(params.get('sb_key') || '').trim();
  if (url && anonKey) {
    saveCloudConfig({ url, anonKey });
    // Limpa a URL para não deixar a chave visível na barra de endereço
    const cleanUrl = window.location.origin + window.location.pathname;
    window.history.replaceState({}, document.title, cleanUrl);
    return true;
  }
  return false;
}

export function getCloudConfig() {
  if (typeof localStorage !== 'undefined') {
    const raw = localStorage.getItem(CLOUD_CONFIG_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed?.url && parsed?.anonKey) {
          return {
            url: normalizeBaseUrl(parsed.url),
            anonKey: parsed.anonKey.trim(),
            source: 'local',
          };
        }
      } catch {
        // ignore
      }
    }
  }
  if (STATIC_CLOUD_CONFIG.url && STATIC_CLOUD_CONFIG.anonKey) {
    return {
      url: normalizeBaseUrl(STATIC_CLOUD_CONFIG.url),
      anonKey: STATIC_CLOUD_CONFIG.anonKey.trim(),
      source: 'static',
    };
  }
  return null;
}

export function saveCloudConfig({ url, anonKey }) {
  const clean = {
    url: normalizeBaseUrl(url),
    anonKey: String(anonKey || '').trim(),
  };
  if (!clean.url || !clean.anonKey) {
    localStorage.removeItem(CLOUD_CONFIG_KEY);
    return null;
  }
  localStorage.setItem(CLOUD_CONFIG_KEY, JSON.stringify(clean));
  return clean;
}

export function clearCloudConfig() {
  localStorage.removeItem(CLOUD_CONFIG_KEY);
}

export function isCloudConfigured() {
  return Boolean(getCloudConfig());
}

export function generateFleetShareLink() {
  const cfg = getCloudConfig();
  if (!cfg || typeof window === 'undefined') return null;
  const base = window.location.origin + window.location.pathname;
  const qs = new URLSearchParams({ sb_url: cfg.url, sb_key: cfg.anonKey });
  return `${base}?${qs.toString()}`;
}

async function sbFetch(path, { method = 'GET', body = null, prefer = '', config = null } = {}) {
  const cfg = config || getCloudConfig();
  if (!cfg) throw new Error('Banco na nuvem não configurado.');

  const headers = {
    apikey: cfg.anonKey,
    'Content-Type': 'application/json',
  };
  // Chaves JWT legadas (eyJ...) usam Authorization Bearer; novas chaves sb_publishable_ usam apenas apikey
  if (cfg.anonKey.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${cfg.anonKey}`;
  }
  if (prefer) headers.Prefer = prefer;

  const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    let errText = '';
    try {
      const j = await res.json();
      errText = j.message || j.hint || j.details || JSON.stringify(j);
    } catch {
      errText = await res.text().catch(() => '');
    }
    throw new Error(`Supabase (${res.status}): ${errText || res.statusText}`);
  }

  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

// ===== Mapeadores App <-> PostgreSQL =====

export function userToRow(u) {
  return {
    id: u.id,
    name: u.name,
    cpf: cleanCPF(u.cpf),
    pin: String(u.pin),
    role: u.role || 'motorista',
    matricula: u.matricula || '',
    cnh: u.cnh || '',
    unit: u.unit || '',
    phone: u.phone || '',
    hourly_rate: Number(u.hourlyRate) || 18.5,
    default_vehicle_id: u.defaultVehicleId || null,
    face_base_photo: u.faceBasePhoto || null,
    face_descriptor: u.faceDescriptor || null,
    face_enrolled_at: u.faceEnrolledAt || new Date().toISOString(),
    face_is_demo: Boolean(u.faceIsDemo),
    is_demo_account: Boolean(u.isDemoAccount),
    active: u.active !== false,
    updated_at: new Date().toISOString(),
  };
}

export function rowToUser(r) {
  return {
    id: r.id,
    name: r.name,
    cpf: cleanCPF(r.cpf),
    pin: String(r.pin),
    role: r.role || 'motorista',
    matricula: r.matricula || '',
    cnh: r.cnh || '',
    unit: r.unit || '',
    phone: r.phone || '',
    hourlyRate: Number(r.hourly_rate) || 18.5,
    defaultVehicleId: r.default_vehicle_id || null,
    faceBasePhoto: r.face_base_photo || '',
    faceDescriptor: r.face_descriptor || null,
    faceEnrolledAt: r.face_enrolled_at || new Date().toISOString(),
    faceIsDemo: Boolean(r.face_is_demo),
    isDemoAccount: Boolean(r.is_demo_account),
    active: r.active !== false,
  };
}

export function vehicleToRow(v) {
  return {
    id: v.id,
    plate: v.plate,
    model: v.model,
    type: v.type || 'Carreta Pesada',
    year: Number(v.year) || 2025,
    odometer: Number(v.odometer) || 0,
    status: v.status || 'ativo',
    updated_at: new Date().toISOString(),
  };
}

export function rowToVehicle(r) {
  return {
    id: r.id,
    plate: r.plate,
    model: r.model,
    type: r.type || 'Carreta Pesada',
    year: Number(r.year) || 2025,
    odometer: Number(r.odometer) || 0,
    status: r.status || 'ativo',
  };
}

export function punchToRow(p) {
  return {
    id: p.id,
    nsr: Number(p.nsr) || 0,
    driver_id: p.driverId,
    driver_name: p.driverName,
    driver_cpf: cleanCPF(p.driverCpf),
    driver_matricula: p.driverMatricula || '',
    event_type: p.eventType,
    timestamp: p.timestamp,
    vehicle_id: p.vehicleId || null,
    plate: p.plate || '',
    vehicle_model: p.vehicleModel || '',
    odometer: Number(p.odometer) || 0,
    km_delta: Number(p.kmDelta) || 0,
    gps: p.gps || null,
    note: p.note || '',
    base_photo: p.basePhoto || null,
    live_photo: p.livePhoto || null,
    biometrics: p.biometrics || null,
    prev_hash: p.prevHash || 'GENESIS',
    sha256: p.sha256 || '',
  };
}

export function rowToPunch(r) {
  return {
    id: r.id,
    nsr: Number(r.nsr) || 0,
    driverId: r.driver_id,
    driverName: r.driver_name,
    driverCpf: cleanCPF(r.driver_cpf),
    driverMatricula: r.driver_matricula || '',
    eventType: r.event_type,
    timestamp: r.timestamp,
    vehicleId: r.vehicle_id || null,
    plate: r.plate || '',
    vehicleModel: r.vehicle_model || '',
    odometer: Number(r.odometer) || 0,
    kmDelta: Number(r.km_delta) || 0,
    gps: r.gps || null,
    note: r.note || '',
    basePhoto: r.base_photo || '',
    livePhoto: r.live_photo || '',
    biometrics: r.biometrics || null,
    prevHash: r.prev_hash || 'GENESIS',
    sha256: r.sha256 || '',
  };
}

// ===== Operações de Nuvem =====

export async function testCloudConnection(url, anonKey) {
  const cfg = { url: normalizeBaseUrl(url), anonKey: String(anonKey || '').trim() };
  if (!cfg.url.startsWith('https://')) {
    return { ok: false, error: 'A Project URL do Supabase deve começar com https://' };
  }
  if (cfg.anonKey.length < 20) {
    return { ok: false, error: 'A Anon Public Key parece incompleta.' };
  }
  try {
    await sbFetch('rp_settings?select=id&limit=1', { config: cfg });
    await sbFetch('rp_users?select=id&limit=1', { config: cfg });
    await sbFetch('rp_vehicles?select=id&limit=1', { config: cfg });
    await sbFetch('rp_punches?select=id&limit=1', { config: cfg });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: `${err.message}. Verifique se você rodou o SQL das tabelas no SQL Editor do Supabase.`,
    };
  }
}

export async function pullFullStateFromCloud() {
  const [settingsRows, userRows, vehicleRows, punchRows] = await Promise.all([
    sbFetch('rp_settings?id=eq.main&limit=1'),
    sbFetch('rp_users?order=name.asc'),
    sbFetch('rp_vehicles?order=plate.asc'),
    sbFetch('rp_punches?order=timestamp.asc&limit=2000'),
  ]);

  return {
    settings: settingsRows && settingsRows[0] ? settingsRows[0] : null,
    users: (userRows || []).map(rowToUser),
    vehicles: (vehicleRows || []).map(rowToVehicle),
    punches: (punchRows || []).map(rowToPunch),
  };
}

export async function pushSettingsToCloud(company, lastNsr) {
  return sbFetch('rp_settings?on_conflict=id', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates',
    body: {
      id: 'main',
      company_name: company.name,
      cnpj: company.cnpj,
      match_threshold: company.matchThreshold,
      antt_config: company.antt || {},
      last_nsr: Number(lastNsr) || 100,
      updated_at: new Date().toISOString(),
    },
  });
}

export async function pushUserToCloud(user) {
  return sbFetch('rp_users?on_conflict=id', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates',
    body: userToRow(user),
  });
}

export async function deleteUserFromCloud(userId) {
  return sbFetch(`rp_users?id=eq.${encodeURIComponent(userId)}`, { method: 'DELETE' });
}

export async function pushVehicleToCloud(vehicle) {
  return sbFetch('rp_vehicles?on_conflict=id', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates',
    body: vehicleToRow(vehicle),
  });
}

export async function deleteVehicleFromCloud(vehicleId) {
  return sbFetch(`rp_vehicles?id=eq.${encodeURIComponent(vehicleId)}`, { method: 'DELETE' });
}

export async function pushPunchToCloud(punch) {
  return sbFetch('rp_punches?on_conflict=id', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates',
    body: punchToRow(punch),
  });
}

export async function deletePunchesByIdsFromCloud(ids) {
  if (!ids || ids.length === 0) return;
  const list = ids.map((id) => `"${id}"`).join(',');
  return sbFetch(`rp_punches?id=in.(${encodeURIComponent(list)})`, { method: 'DELETE' });
}

export async function pushAllLocalToCloud(db) {
  await pushSettingsToCloud(db.company, db.lastNsr);
  if (db.users.length) {
    await sbFetch('rp_users?on_conflict=id', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates',
      body: db.users.map(userToRow),
    });
  }
  if (db.vehicles.length) {
    await sbFetch('rp_vehicles?on_conflict=id', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates',
      body: db.vehicles.map(vehicleToRow),
    });
  }
  if (db.punches.length) {
    await sbFetch('rp_punches?on_conflict=id', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates',
      body: db.punches.map(punchToRow),
    });
  }
}
