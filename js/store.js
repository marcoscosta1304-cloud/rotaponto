/**
 * RotaPonto v2 — Estado, Persistência Local (localStorage) e Regras de Jornada (Lei 13.103)
 */

import { cleanCPF, computeRecordHash, generateUUID } from './crypto.js';
import { compareFaceDescriptors, DEFAULT_MATCH_THRESHOLD, generateSyntheticPortrait } from './biometrics.js';
import { normalizePlate } from './mercosul.js';
import { calculateDriverDayANTT, DEFAULT_ANTT_CONFIG, normalizeAnttConfig } from './antt.js';

const STORAGE_KEY = 'rotaponto_v2_db_v1';
const SESSION_KEY = 'rotaponto_v2_session_v1';
const THEME_KEY = 'rotaponto_v2_theme_v1';

export const EVENT_TYPES = {
  inicio_jornada: {
    id: 'inicio_jornada',
    label: 'Início de Jornada',
    short: 'Entrada',
    category: 'jornada',
    color: '#059669',
    badgeClass: 'badge-emerald',
    resultingState: 'em_direcao',
    requiresOdometer: true,
    icon: 'play',
  },
  refeicao_inicio: {
    id: 'refeicao_inicio',
    label: 'Início de Refeição',
    short: 'Refeição (Início)',
    category: 'refeicao',
    color: '#D97706',
    badgeClass: 'badge-amber',
    resultingState: 'em_refeicao',
    requiresOdometer: false,
    icon: 'utensils',
  },
  refeicao_fim: {
    id: 'refeicao_fim',
    label: 'Retorno da Refeição',
    short: 'Refeição (Fim)',
    category: 'refeicao',
    color: '#059669',
    badgeClass: 'badge-emerald',
    resultingState: 'em_direcao',
    requiresOdometer: false,
    icon: 'utensils-done',
  },
  descanso_inicio: {
    id: 'descanso_inicio',
    label: 'Início de Descanso',
    short: 'Descanso (Início)',
    category: 'descanso',
    color: '#0284C7',
    badgeClass: 'badge-sky',
    resultingState: 'em_descanso',
    requiresOdometer: false,
    icon: 'coffee',
  },
  descanso_fim: {
    id: 'descanso_fim',
    label: 'Fim de Descanso',
    short: 'Descanso (Fim)',
    category: 'descanso',
    color: '#059669',
    badgeClass: 'badge-emerald',
    resultingState: 'em_direcao',
    requiresOdometer: false,
    icon: 'coffee-done',
  },
  chegada_cliente: {
    id: 'chegada_cliente',
    label: 'Chegada no Cliente',
    short: 'Chegada Cliente',
    category: 'cliente',
    color: '#0D9488',
    badgeClass: 'badge-teal',
    resultingState: 'no_cliente',
    requiresOdometer: true,
    icon: 'pin',
  },
  saida_cliente: {
    id: 'saida_cliente',
    label: 'Saída do Cliente',
    short: 'Saída Cliente',
    category: 'cliente',
    color: '#059669',
    badgeClass: 'badge-emerald',
    resultingState: 'em_direcao',
    requiresOdometer: false,
    icon: 'pin-out',
  },
  carregamento_inicio: {
    id: 'carregamento_inicio',
    label: 'Início de Carregamento',
    short: 'Carregamento (Início)',
    category: 'carregamento',
    color: '#EA580C',
    badgeClass: 'badge-orange',
    resultingState: 'em_carregamento',
    requiresOdometer: false,
    icon: 'truck-load',
  },
  carregamento_fim: {
    id: 'carregamento_fim',
    label: 'Fim de Carregamento',
    short: 'Carregamento (Fim)',
    category: 'carregamento',
    color: '#059669',
    badgeClass: 'badge-emerald',
    resultingState: 'em_direcao',
    requiresOdometer: false,
    icon: 'truck-done',
  },
  fim_jornada: {
    id: 'fim_jornada',
    label: 'Fim de Jornada',
    short: 'Saída',
    category: 'jornada',
    color: '#DC2626',
    badgeClass: 'badge-crimson',
    resultingState: 'fora_jornada',
    requiresOdometer: true,
    icon: 'stop',
  },
};

export const DRIVER_STATES = {
  fora_jornada: { id: 'fora_jornada', label: 'Fora de Jornada', badgeClass: 'status-offline', color: '#64748B' },
  em_direcao: { id: 'em_direcao', label: 'Em Direção', badgeClass: 'status-driving', color: '#059669' },
  em_refeicao: { id: 'em_refeicao', label: 'Em Refeição', badgeClass: 'status-meal', color: '#D97706' },
  em_descanso: { id: 'em_descanso', label: 'Em Descanso', badgeClass: 'status-rest', color: '#0284C7' },
  no_cliente: { id: 'no_cliente', label: 'No Cliente', badgeClass: 'status-client', color: '#0D9488' },
  em_carregamento: { id: 'em_carregamento', label: 'Em Carregamento', badgeClass: 'status-loading', color: '#EA580C' },
};

let dbCache = null;

function createSeedUsers() {
  const specs = [
    {
      id: 'usr-admin-marcos',
      name: 'Marcos Oliveira',
      cpf: '07385538169',
      pin: '1304',
      role: 'gestor',
      matricula: 'ADM-001',
      cnh: 'AE',
      unit: 'Matriz Mahnic — Aparecida de Goiânia/GO',
      phone: '',
      isDemoAccount: false,
      active: true,
    },
    {
      id: 'usr-gestor-1',
      name: 'Gestor Frota (Demo)',
      cpf: '52998224725',
      pin: '0000',
      role: 'gestor',
      matricula: 'GES-001',
      cnh: 'AE',
      unit: 'Matriz Mahnic — Aparecida de Goiânia/GO',
      phone: '(62) 3269-1300',
      isDemoAccount: true,
      active: true,
    },
    {
      id: 'usr-mot-1',
      name: 'Carlos Eduardo Silva',
      cpf: '12345678909',
      pin: '1234',
      role: 'motorista',
      matricula: 'MOT-104',
      cnh: 'E',
      unit: 'Matriz Mahnic — Aparecida de Goiânia/GO',
      phone: '(62) 99142-3310',
      hourlyRate: 21.50,
      defaultVehicleId: 'veh-1',
      isDemoAccount: true,
      active: true,
    },
    {
      id: 'usr-mot-2',
      name: 'Fernanda Rocha Lima',
      cpf: '24681357928',
      pin: '2345',
      role: 'motorista',
      matricula: 'MOT-108',
      cnh: 'D',
      unit: 'Filial Mahnic — Pirassununga/SP',
      phone: '(19) 99408-7721',
      hourlyRate: 18.50,
      defaultVehicleId: 'veh-3',
      isDemoAccount: true,
      active: true,
    },
    {
      id: 'usr-mot-3',
      name: 'João Batista Santos',
      cpf: '36925814755',
      pin: '3456',
      role: 'motorista',
      matricula: 'MOT-112',
      cnh: 'E',
      unit: 'Filial Mahnic — Anápolis/GO',
      phone: '(62) 98220-5590',
      hourlyRate: 22.00,
      defaultVehicleId: 'veh-2',
      isDemoAccount: true,
      active: true,
    },
  ];

  return specs.map((u) => {
    const face = generateSyntheticPortrait(u.cpf + u.name, u.name, { isLiveCapture: false });
    return {
      ...u,
      faceBasePhoto: face.dataUrl,
      faceDescriptor: face.descriptor,
      faceEnrolledAt: new Date(Date.now() - 86400000 * 14).toISOString(),
      faceIsDemo: true,
    };
  });
}

function createSeedVehicles() {
  return [
    {
      id: 'veh-1',
      plate: 'RTA4D82',
      model: 'Volvo FH 540 6x4',
      type: 'Carreta Pesada',
      year: 2024,
      odometer: 248795,
      status: 'ativo',
    },
    {
      id: 'veh-2',
      plate: 'FRL7C15',
      model: 'Scania R450 Highline',
      type: 'Bitrem',
      year: 2023,
      odometer: 184610,
      status: 'ativo',
    },
    {
      id: 'veh-3',
      plate: 'BRA2E19',
      model: 'Mercedes-Benz Accelo 1016',
      type: 'Baú 3/4',
      year: 2024,
      odometer: 96582,
      status: 'ativo',
    },
    {
      id: 'veh-4',
      plate: 'LOG9A34',
      model: 'VW Delivery 11.180',
      type: 'Frigorífico',
      year: 2023,
      odometer: 73120,
      status: 'ativo',
    },
    {
      id: 'veh-5',
      plate: 'VLC5H61',
      model: 'Fiat Ducato Cargo 2.2',
      type: 'Furgão Urbano',
      year: 2025,
      odometer: 41890,
      status: 'ativo',
    },
  ];
}

function isoTodayAt(hours, minutes, daysOffset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  d.setHours(hours, minutes, Math.floor(Math.random() * 45), 0);
  // Evita carimbar no futuro se for hoje
  if (daysOffset === 0 && d.getTime() > Date.now() - 120000) {
    return new Date(Date.now() - 120000 - Math.abs(minutes) * 1000).toISOString();
  }
  return d.toISOString();
}

async function createSeedPunches(users, vehicles) {
  const mot1 = users.find((u) => u.id === 'usr-mot-1');
  const mot2 = users.find((u) => u.id === 'usr-mot-2');
  const mot3 = users.find((u) => u.id === 'usr-mot-3');
  const v1 = vehicles.find((v) => v.id === 'veh-1');
  const v2 = vehicles.find((v) => v.id === 'veh-2');
  const v3 = vehicles.find((v) => v.id === 'veh-3');

  const rawEvents = [
    // Ontem — Carlos Eduardo (jornada estendida: 8h normais + ~1h15 HE 50% + 1h13 Espera 30%)
    {
      user: mot1, vehicle: v1, eventType: 'inicio_jornada',
      timestamp: isoTodayAt(6, 55, -1), odometer: 248310,
      gps: { lat: -23.51042, lng: -46.74211, accuracy: 9, source: 'gps', label: 'GPS Ativo (±9m)' },
      note: 'Saída CD Anhanguera — Carga Paletizada',
    },
    {
      user: mot1, vehicle: v1, eventType: 'chegada_cliente',
      timestamp: isoTodayAt(9, 18, -1), odometer: 248448,
      gps: { lat: -22.90994, lng: -47.06263, accuracy: 11, source: 'gps', label: 'GPS Ativo (±11m)' },
      note: 'Cliente Atacadão Campinas — Doca 04',
    },
    {
      user: mot1, vehicle: v1, eventType: 'carregamento_inicio',
      timestamp: isoTodayAt(9, 32, -1), odometer: 248448,
      gps: { lat: -22.90991, lng: -47.06258, accuracy: 12, source: 'gps', label: 'GPS Ativo (±12m)' },
      note: 'Descarga NF 88412 (Tempo de Espera)',
    },
    {
      user: mot1, vehicle: v1, eventType: 'carregamento_fim',
      timestamp: isoTodayAt(10, 45, -1), odometer: 248448,
      gps: { lat: -22.90988, lng: -47.06260, accuracy: 10, source: 'gps', label: 'GPS Ativo (±10m)' },
      note: 'Canhoto assinado',
    },
    {
      user: mot1, vehicle: v1, eventType: 'refeicao_inicio',
      timestamp: isoTodayAt(12, 5, -1), odometer: 248490,
      gps: { lat: -23.08120, lng: -47.00145, accuracy: 14, source: 'gps', label: 'GPS Ativo (±14m)' },
      note: 'Posto Graal Km 67',
    },
    {
      user: mot1, vehicle: v1, eventType: 'refeicao_fim',
      timestamp: isoTodayAt(13, 10, -1), odometer: 248490,
      gps: { lat: -23.08125, lng: -47.00140, accuracy: 10, source: 'gps', label: 'GPS Ativo (±10m)' },
      note: 'Retorno à rodovia',
    },
    {
      user: mot1, vehicle: v1, eventType: 'fim_jornada',
      timestamp: isoTodayAt(18, 25, -1), odometer: 248610,
      gps: { lat: -23.51050, lng: -46.74205, accuracy: 8, source: 'gps', label: 'GPS Ativo (±8m)' },
      note: 'Encerramento pátio matriz',
    },
    // Ontem — Fernanda Rocha (jornada acima de 10h efetivas -> 2h HE 50% + HE 100% excedente ANTT)
    {
      user: mot2, vehicle: v3, eventType: 'inicio_jornada',
      timestamp: isoTodayAt(6, 20, -1), odometer: 96210,
      gps: { lat: -23.53210, lng: -46.65120, accuracy: 10, source: 'gps', label: 'GPS Ativo (±10m)' },
      note: 'Rota Grande SP + Baixada',
    },
    {
      user: mot2, vehicle: v3, eventType: 'refeicao_inicio',
      timestamp: isoTodayAt(12, 0, -1), odometer: 96335,
      gps: { lat: -23.69140, lng: -46.55110, accuracy: 11, source: 'gps', label: 'GPS Ativo (±11m)' },
      note: 'Almoço SBC',
    },
    {
      user: mot2, vehicle: v3, eventType: 'refeicao_fim',
      timestamp: isoTodayAt(13, 5, -1), odometer: 96335,
      gps: { lat: -23.69145, lng: -46.55105, accuracy: 9, source: 'gps', label: 'GPS Ativo (±9m)' },
      note: 'Retorno entregas',
    },
    {
      user: mot2, vehicle: v3, eventType: 'fim_jornada',
      timestamp: isoTodayAt(18, 15, -1), odometer: 96450,
      gps: { lat: -23.53215, lng: -46.65115, accuracy: 8, source: 'gps', label: 'GPS Ativo (±8m)' },
      note: 'Retorno garagem após congestionamento Imigrantes',
    },
    // Hoje — Carlos Eduardo (ativo em direção)
    {
      user: mot1, vehicle: v1, eventType: 'inicio_jornada',
      timestamp: isoTodayAt(6, 45, 0), odometer: 248610,
      gps: { lat: -23.51048, lng: -46.74210, accuracy: 7, source: 'gps', label: 'GPS Ativo (±7m)' },
      note: 'Rota Jundiaí / Sorocaba',
    },
    {
      user: mot1, vehicle: v1, eventType: 'chegada_cliente',
      timestamp: isoTodayAt(8, 22, 0), odometer: 248725,
      gps: { lat: -23.18571, lng: -46.89781, accuracy: 10, source: 'gps', label: 'GPS Ativo (±10m)' },
      note: 'CD Logístico Jundiaí',
    },
    {
      user: mot1, vehicle: v1, eventType: 'saida_cliente',
      timestamp: isoTodayAt(9, 10, 0), odometer: 248795,
      gps: { lat: -23.18602, lng: -46.89810, accuracy: 9, source: 'gps', label: 'GPS Ativo (±9m)' },
      note: 'Seguindo para Sorocaba',
    },
    // Hoje — Fernanda Rocha (em carregamento no cliente)
    {
      user: mot2, vehicle: v3, eventType: 'inicio_jornada',
      timestamp: isoTodayAt(7, 10, 0), odometer: 96450,
      gps: { lat: -23.53210, lng: -46.65120, accuracy: 12, source: 'gps', label: 'GPS Ativo (±12m)' },
      note: 'Rota Zona Sul / ABC',
    },
    {
      user: mot2, vehicle: v3, eventType: 'chegada_cliente',
      timestamp: isoTodayAt(8, 40, 0), odometer: 96582,
      gps: { lat: -23.68153, lng: -46.56482, accuracy: 8, source: 'gps', label: 'GPS Ativo (±8m)' },
      note: 'Supermercado Central SBC',
    },
    {
      user: mot2, vehicle: v3, eventType: 'carregamento_inicio',
      timestamp: isoTodayAt(8, 52, 0), odometer: 96582,
      gps: { lat: -23.68155, lng: -46.56485, accuracy: 9, source: 'gps', label: 'GPS Ativo (±9m)' },
      note: 'Doca 02 — Conferência paletes',
    },
    // Hoje — João Batista (em descanso regulamentar)
    {
      user: mot3, vehicle: v2, eventType: 'inicio_jornada',
      timestamp: isoTodayAt(5, 30, 0), odometer: 184320,
      gps: { lat: -23.62140, lng: -46.79820, accuracy: 11, source: 'gps', label: 'GPS Ativo (±11m)' },
      note: 'Saída Taboão da Serra — Sentido Curitiba',
    },
    {
      user: mot3, vehicle: v2, eventType: 'descanso_inicio',
      timestamp: isoTodayAt(8, 55, 0), odometer: 184610,
      gps: { lat: -24.49710, lng: -47.84320, accuracy: 13, source: 'gps', label: 'GPS Ativo (±13m)' },
      note: 'Pausa 30min Lei 13.103 — Posto Registro/SP',
    },
  ];

  // Ordena cronologicamente para montar cadeia SHA-256 válida
  rawEvents.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

  const punches = [];
  let prevHash = 'GENESIS';
  let nsr = 100;

  for (let i = 0; i < rawEvents.length; i++) {
    const ev = rawEvents[i];
    nsr += 1;
    const live = generateSyntheticPortrait(ev.user.cpf + ev.user.name, ev.user.name, {
      isLiveCapture: true,
      variant: i + 1,
    });
    const match = compareFaceDescriptors(ev.user.faceDescriptor, live.descriptor, DEFAULT_MATCH_THRESHOLD);

    const record = {
      id: generateUUID(),
      nsr,
      driverId: ev.user.id,
      driverName: ev.user.name,
      driverCpf: ev.user.cpf,
      driverMatricula: ev.user.matricula,
      eventType: ev.eventType,
      timestamp: ev.timestamp,
      vehicleId: ev.vehicle.id,
      plate: ev.vehicle.plate,
      vehicleModel: ev.vehicle.model,
      odometer: ev.odometer,
      kmDelta: 0,
      gps: ev.gps,
      note: ev.note || '',
      basePhoto: ev.user.faceBasePhoto,
      livePhoto: live.dataUrl,
      biometrics: {
        score: match.score,
        threshold: match.threshold,
        status: match.status,
        approved: match.approved,
        source: 'simulated',
        metrics: match.metrics,
      },
      prevHash,
      sha256: '',
    };

    // Calcula kmDelta em relação ao último ponto do mesmo motorista no mesmo dia/veículo
    const prevDriverPunch = [...punches]
      .reverse()
      .find((p) => p.driverId === record.driverId && p.vehicleId === record.vehicleId);
    if (prevDriverPunch && record.odometer >= prevDriverPunch.odometer) {
      record.kmDelta = record.odometer - prevDriverPunch.odometer;
    }

    record.sha256 = await computeRecordHash(record);
    prevHash = record.sha256;
    punches.push(record);
  }

  return { punches, lastNsr: nsr };
}

export async function initStore() {
  if (dbCache) return dbCache;

  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.vehicles) && Array.isArray(parsed.punches)) {
        // Migração transparente: garante configuração ANTT, marca Mahnic e usuário Marcos (073.855.381-69)
        parsed.company = parsed.company || {};
        if (!parsed.company.name || parsed.company.name.startsWith('RotaPonto Transportes')) {
          parsed.company.name = 'Mahnic Soluções Logísticas Ltda.';
          parsed.company.cnpj = '01.657.287/0001-90';
        }
        parsed.company.antt = normalizeAnttConfig(parsed.company.antt);
        parsed.users.forEach((u) => {
          if (u.role === 'motorista' && !u.hourlyRate) {
            u.hourlyRate = parsed.company.antt.valorHoraPadrao;
          }
          if (u.id === 'usr-gestor-1' && cleanCPF(u.cpf) === '52998224725') {
            u.name = 'Gestor Frota (Demo)';
            u.isDemoAccount = true;
          }
        });
        if (!parsed.users.some((u) => cleanCPF(u.cpf) === '07385538169')) {
          const face = generateSyntheticPortrait('07385538169Marcos Oliveira', 'Marcos Oliveira', { isLiveCapture: false });
          parsed.users.unshift({
            id: 'usr-admin-marcos',
            name: 'Marcos Oliveira',
            cpf: '07385538169',
            pin: '1304',
            role: 'gestor',
            matricula: 'ADM-001',
            cnh: 'AE',
            unit: 'Matriz Mahnic — Aparecida de Goiânia/GO',
            phone: '',
            isDemoAccount: false,
            active: true,
            faceBasePhoto: face.dataUrl,
            faceDescriptor: face.descriptor,
            faceEnrolledAt: new Date().toISOString(),
            faceIsDemo: true,
          });
        }
        dbCache = parsed;
        saveStore();
        return dbCache;
      }
    } catch {
      // Recria base se corrompido
    }
  }

  const users = createSeedUsers();
  const vehicles = createSeedVehicles();
  const { punches, lastNsr } = await createSeedPunches(users, vehicles);

  dbCache = {
    version: 4,
    company: {
      name: 'Mahnic Soluções Logísticas Ltda.',
      cnpj: '01.657.287/0001-90',
      matchThreshold: DEFAULT_MATCH_THRESHOLD,
      antt: { ...DEFAULT_ANTT_CONFIG },
    },
    lastNsr,
    users,
    vehicles,
    punches,
  };
  saveStore();
  return dbCache;
}

export function getStore() {
  return dbCache;
}

export function saveStore() {
  if (!dbCache) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(dbCache));
  } catch (err) {
    console.warn('Erro ao salvar no localStorage (cota cheia?):', err);
  }
}

export async function resetDemoData() {
  localStorage.removeItem(STORAGE_KEY);
  dbCache = null;
  return initStore();
}

// ===== Sessão & Tema =====

export function getSessionUser() {
  const userId = localStorage.getItem(SESSION_KEY);
  if (!userId || !dbCache) return null;
  return dbCache.users.find((u) => u.id === userId && u.active !== false) || null;
}

export function setSessionUser(userId) {
  if (userId) localStorage.setItem(SESSION_KEY, userId);
  else localStorage.removeItem(SESSION_KEY);
}

export function getTheme() {
  return localStorage.getItem(THEME_KEY) || 'light';
}

export function setTheme(theme) {
  localStorage.setItem(THEME_KEY, theme);
  document.documentElement.setAttribute('data-theme', theme);
}

// ===== Autenticação CPF + PIN =====

export function authenticate(cpfInput, pinInput) {
  const cpf = cleanCPF(cpfInput);
  const pin = String(pinInput || '').trim();
  const user = dbCache.users.find((u) => cleanCPF(u.cpf) === cpf && u.active !== false);
  if (!user) return { ok: false, error: 'CPF não encontrado na base do RotaPonto.' };
  if (user.pin !== pin) return { ok: false, error: 'PIN incorreto. Verifique sua senha numérica.' };
  setSessionUser(user.id);
  return { ok: true, user };
}

// ===== Registro de Ponto com Cadeia SHA-256 =====

export async function addPunch({
  driver,
  eventType,
  vehicleId,
  customPlate,
  odometer,
  gps,
  note,
  livePhoto,
  biometrics,
}) {
  const db = dbCache;
  let vehicle = db.vehicles.find((v) => v.id === vehicleId) || null;
  const plate = vehicle ? vehicle.plate : normalizePlate(customPlate);
  const vehicleModel = vehicle ? vehicle.model : 'Veículo Avulso';

  const lastPunch = db.punches.length > 0 ? db.punches[db.punches.length - 1] : null;
  const prevHash = lastPunch ? lastPunch.sha256 : 'GENESIS';
  const nsr = (db.lastNsr || 100) + 1;

  const numericOdo = odometer !== '' && odometer !== null && odometer !== undefined ? Number(odometer) : (vehicle ? vehicle.odometer : 0);

  // Calcula kmDelta desde o último registro do motorista com este veículo
  const prevDriverPunch = [...db.punches]
    .reverse()
    .find((p) => p.driverId === driver.id && p.plate === plate);
  const kmDelta =
    prevDriverPunch && numericOdo >= prevDriverPunch.odometer
      ? numericOdo - prevDriverPunch.odometer
      : 0;

  const record = {
    id: generateUUID(),
    nsr,
    driverId: driver.id,
    driverName: driver.name,
    driverCpf: cleanCPF(driver.cpf),
    driverMatricula: driver.matricula,
    eventType,
    timestamp: new Date().toISOString(),
    vehicleId: vehicle ? vehicle.id : null,
    plate,
    vehicleModel,
    odometer: numericOdo,
    kmDelta,
    gps,
    note: String(note || '').trim(),
    basePhoto: driver.faceBasePhoto,
    livePhoto,
    biometrics,
    prevHash,
    sha256: '',
  };

  record.sha256 = await computeRecordHash(record);

  db.lastNsr = nsr;
  db.punches.push(record);

  // Atualiza hodômetro do veículo se avançou
  if (vehicle && numericOdo > vehicle.odometer) {
    vehicle.odometer = numericOdo;
  }
  // Lembra veículo padrão do motorista
  if (vehicle) {
    driver.defaultVehicleId = vehicle.id;
  }

  saveStore();
  return record;
}

// ===== Cadastro / Atualização de Face Base =====

export function updateUserFaceBase(userId, dataUrl, descriptor) {
  const user = dbCache.users.find((u) => u.id === userId);
  if (!user) return null;
  user.faceBasePhoto = dataUrl;
  user.faceDescriptor = descriptor;
  user.faceEnrolledAt = new Date().toISOString();
  user.faceIsDemo = false;
  saveStore();
  return user;
}

// ===== CRUD Gestor: Motoristas e Veículos =====

export function upsertUser(payload) {
  const db = dbCache;
  const cpf = cleanCPF(payload.cpf);
  if (payload.id) {
    const existing = db.users.find((u) => u.id === payload.id);
    if (!existing) return { ok: false, error: 'Colaborador não encontrado.' };
    existing.name = payload.name.trim();
    existing.cpf = cpf;
    if (payload.pin) existing.pin = payload.pin.trim();
    existing.role = payload.role;
    existing.matricula = payload.matricula.trim();
    existing.cnh = payload.cnh.trim().toUpperCase();
    existing.unit = payload.unit.trim();
    existing.phone = payload.phone.trim();
    if (payload.hourlyRate !== undefined) existing.hourlyRate = Number(payload.hourlyRate) || db.company.antt.valorHoraPadrao;
    saveStore();
    return { ok: true, user: existing };
  }

  if (db.users.some((u) => cleanCPF(u.cpf) === cpf)) {
    return { ok: false, error: 'Já existe um colaborador cadastrado com este CPF.' };
  }

  const face = payload.faceBasePhoto && payload.faceDescriptor
    ? { dataUrl: payload.faceBasePhoto, descriptor: payload.faceDescriptor, isDemo: false }
    : { ...generateSyntheticPortrait(cpf + payload.name, payload.name, { isLiveCapture: false }), isDemo: true };

  const newUser = {
    id: 'usr-' + Date.now(),
    name: payload.name.trim(),
    cpf,
    pin: payload.pin.trim(),
    role: payload.role || 'motorista',
    matricula: payload.matricula.trim() || `MOT-${Math.floor(200 + Math.random() * 700)}`,
    cnh: (payload.cnh || 'D').trim().toUpperCase(),
    unit: payload.unit.trim() || 'Base Operacional',
    phone: payload.phone.trim() || '',
    hourlyRate: Number(payload.hourlyRate) || db.company.antt?.valorHoraPadrao || 18.5,
    defaultVehicleId: db.vehicles[0]?.id || null,
    active: true,
    faceBasePhoto: face.dataUrl,
    faceDescriptor: face.descriptor,
    faceEnrolledAt: new Date().toISOString(),
    faceIsDemo: face.isDemo,
  };
  db.users.push(newUser);
  saveStore();
  return { ok: true, user: newUser };
}

export function upsertVehicle(payload) {
  const db = dbCache;
  const plate = normalizePlate(payload.plate);
  if (payload.id) {
    const v = db.vehicles.find((item) => item.id === payload.id);
    if (!v) return { ok: false, error: 'Veículo não encontrado.' };
    v.plate = plate;
    v.model = payload.model.trim();
    v.type = payload.type.trim();
    v.year = Number(payload.year) || 2024;
    v.odometer = Number(payload.odometer) || 0;
    v.status = payload.status || 'ativo';
    saveStore();
    return { ok: true, vehicle: v };
  }

  if (db.vehicles.some((v) => v.plate === plate)) {
    return { ok: false, error: 'Já existe um veículo com esta placa cadastrada.' };
  }

  const newVehicle = {
    id: 'veh-' + Date.now(),
    plate,
    model: payload.model.trim(),
    type: payload.type.trim() || 'Caminhão',
    year: Number(payload.year) || 2025,
    odometer: Number(payload.odometer) || 0,
    status: 'ativo',
  };
  db.vehicles.push(newVehicle);
  saveStore();
  return { ok: true, vehicle: newVehicle };
}

// ===== Cálculos de Estado e Jornada (Motorista / Frota) =====

export function getDriverPunches(driverId) {
  return dbCache.punches
    .filter((p) => p.driverId === driverId)
    .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
}

export function getDateKey(isoString) {
  const d = new Date(isoString);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getDriverLiveSummary(driverId) {
  const all = getDriverPunches(driverId);
  const driverObj = dbCache.users.find((u) => u.id === driverId);
  const last = all.length > 0 ? all[all.length - 1] : null;
  const todayKey = getDateKey(new Date().toISOString());
  const todayPunches = all.filter((p) => getDateKey(p.timestamp) === todayKey);

  let stateId = 'fora_jornada';
  if (last) {
    const def = EVENT_TYPES[last.eventType];
    stateId = def ? def.resultingState : 'fora_jornada';
  }

  // Encontra início da jornada atual (último inicio_jornada sem fim_jornada posterior)
  let currentShiftStart = null;
  for (let i = all.length - 1; i >= 0; i--) {
    if (all[i].eventType === 'fim_jornada') break;
    if (all[i].eventType === 'inicio_jornada') {
      currentShiftStart = all[i];
      break;
    }
  }

  const shiftPunches = currentShiftStart
    ? all.filter((p) => new Date(p.timestamp) >= new Date(currentShiftStart.timestamp))
    : [];

  const totals = computeDurations(shiftPunches.length ? shiftPunches : todayPunches, stateId !== 'fora_jornada');

  // Cálculo automático ANTT do dia atual (com interjornada em relação à última saída anterior)
  const prevExitBeforeToday = [...all]
    .reverse()
    .find((p) => getDateKey(p.timestamp) < todayKey && p.eventType === 'fim_jornada');
  const todayAntt = todayPunches.length
    ? calculateDriverDayANTT({
        dateKey: todayKey,
        dayPunches: todayPunches,
        prevDayLastExitIso: prevExitBeforeToday ? prevExitBeforeToday.timestamp : null,
        hourlyRate: driverObj?.hourlyRate || dbCache.company.antt?.valorHoraPadrao,
        config: dbCache.company.antt,
      })
    : null;

  // Alertas de Conformidade ANTT / Lei 13.103 + Biometria
  const alerts = [];
  if (todayAntt && todayAntt.violations.length > 0) {
    alerts.push(...todayAntt.violations);
  }
  if (last && last.biometrics && !last.biometrics.approved) {
    alerts.push(`Último ponto com divergência facial (${last.biometrics.score}%)`);
  }

  return {
    stateId,
    state: DRIVER_STATES[stateId],
    lastPunch: last,
    currentShiftStart,
    todayPunches,
    shiftPunches,
    totals,
    todayAntt,
    alerts,
    activeVehicle: last ? dbCache.vehicles.find((v) => v.plate === last.plate) || null : null,
  };
}

/**
 * Calcula durações de direção, refeição, descanso, cliente, carregamento e km percorridos
 */
export function computeDurations(punches, isOpen = false) {
  let drivingMs = 0;
  let mealMs = 0;
  let restMs = 0;
  let clientMs = 0;
  let loadingMs = 0;
  let kmTotal = 0;

  if (!punches || punches.length === 0) {
    return { drivingMs, mealMs, restMs, clientMs, loadingMs, workedMs: 0, kmTotal };
  }

  const sorted = [...punches].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

  for (let i = 0; i < sorted.length; i++) {
    const curr = sorted[i];
    const next = sorted[i + 1];
    const def = EVENT_TYPES[curr.eventType];
    if (!def) continue;

    if (curr.kmDelta && curr.kmDelta > 0) kmTotal += curr.kmDelta;

    const endMs = next
      ? new Date(next.timestamp).getTime()
      : isOpen && def.resultingState !== 'fora_jornada'
        ? Date.now()
        : null;

    if (!endMs) continue;
    const delta = Math.max(0, endMs - new Date(curr.timestamp).getTime());

    switch (def.resultingState) {
      case 'em_direcao':
        drivingMs += delta;
        break;
      case 'em_refeicao':
        mealMs += delta;
        break;
      case 'em_descanso':
        restMs += delta;
        break;
      case 'no_cliente':
        clientMs += delta;
        break;
      case 'em_carregamento':
        loadingMs += delta;
        break;
      default:
        break;
    }
  }

  // Tempo de trabalho efetivo (direção + cliente + carregamento; exclui refeição e descanso)
  const workedMs = drivingMs + clientMs + loadingMs;
  return { drivingMs, mealMs, restMs, clientMs, loadingMs, workedMs, kmTotal };
}

export function formatDuration(ms) {
  const totalMin = Math.max(0, Math.floor(ms / 60000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, '0')}h${String(m).padStart(2, '0')}`;
}

export function formatDurationClock(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Agrupa batidas por dia para Espelho de Ponto (PDF / Tabela)
 */
export function buildTimesheetRows(punches) {
  const byDay = new Map();
  const sorted = [...punches].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

  for (const p of sorted) {
    const key = getDateKey(p.timestamp);
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(p);
  }

  const rows = [];
  for (const [dateKey, list] of byDay.entries()) {
    const fmtTime = (ev) => {
      const found = list.find((p) => p.eventType === ev);
      return found ? new Date(found.timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '--:--';
    };
    const fmtLastTime = (ev) => {
      const found = [...list].reverse().find((p) => p.eventType === ev);
      return found ? new Date(found.timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '--:--';
    };

    const lastInDay = list[list.length - 1];
    const isTodayOpen = dateKey === getDateKey(new Date().toISOString()) && EVENT_TYPES[lastInDay.eventType]?.resultingState !== 'fora_jornada';
    const totals = computeDurations(list, isTodayOpen);
    const plates = [...new Set(list.map((p) => p.plate).filter(Boolean))].join(', ');
    const minOdo = Math.min(...list.map((p) => Number(p.odometer) || Infinity));
    const maxOdo = Math.max(...list.map((p) => Number(p.odometer) || 0));
    const kmDay = Number.isFinite(minOdo) && maxOdo >= minOdo ? maxOdo - minOdo : totals.kmTotal;

    const stopsSummary = [];
    if (list.some((p) => p.eventType === 'refeicao_inicio')) stopsSummary.push(`Ref ${formatDuration(totals.mealMs)}`);
    if (list.some((p) => p.eventType === 'descanso_inicio')) stopsSummary.push(`Desc ${formatDuration(totals.restMs)}`);
    if (list.some((p) => p.eventType === 'chegada_cliente')) stopsSummary.push(`Cli ${formatDuration(totals.clientMs)}`);
    if (list.some((p) => p.eventType === 'carregamento_inicio')) stopsSummary.push(`Carr ${formatDuration(totals.loadingMs)}`);

    rows.push({
      dateKey,
      dateBR: dateKey.split('-').reverse().join('/'),
      entrada: fmtTime('inicio_jornada'),
      refeicaoIni: fmtTime('refeicao_inicio'),
      refeicaoFim: fmtLastTime('refeicao_fim'),
      saida: fmtLastTime('fim_jornada'),
      plates: plates || '---',
      kmDay,
      workedMs: totals.workedMs,
      workedStr: formatDuration(totals.workedMs),
      mealMs: totals.mealMs,
      restMs: totals.restMs,
      clientMs: totals.clientMs,
      loadingMs: totals.loadingMs,
      stopsText: stopsSummary.join(' | ') || 'Sem paradas',
      count: list.length,
      punches: list,
    });
  }

  return rows.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}
