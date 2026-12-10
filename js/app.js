/**
 * RotaPonto v2 — Aplicação PWA Principal (Modo Motorista + Painel Gestor)
 */

import {
  cleanCPF,
  formatCPF,
  isValidCPF,
  maskCPF,
  verifyRecordIntegrity,
} from './crypto.js';
import {
  normalizePlate,
  renderMercosulPlateHTML,
  validatePlate,
} from './mercosul.js';
import { acquireGPS, formatCoords, getGoogleMapsUrl } from './gps.js';
import {
  compareFaceDescriptors,
  FrontCameraController,
  generateSyntheticPortrait,
} from './biometrics.js';
import {
  addPunch,
  authenticate,
  buildTimesheetRows,
  clearDemoDataKeepReal,
  deleteUser,
  deleteVehicle,
  DRIVER_STATES,
  EVENT_TYPES,
  flushPendingSyncQueue,
  formatDuration,
  formatDurationClock,
  getCloudSyncStatus,
  getDateKey,
  getDriverLiveSummary,
  getDriverPunches,
  getSessionUser,
  getStore,
  getTheme,
  initStore,
  resetDemoData,
  saveStore,
  setSessionUser,
  setTheme,
  syncCompanySettings,
  syncWithCloud,
  updateUserFaceBase,
  uploadLocalDatabaseToCloud,
  upsertUser,
  upsertVehicle,
} from './store.js';
import {
  clearCloudConfig,
  generateFleetShareLink,
  getCloudConfig,
  isCloudConfigured,
  saveCloudConfig,
  SUPABASE_SCHEMA_SQL,
  testCloudConnection,
} from './cloud.js';
import { downloadCSV, downloadOvertimeCSV, triggerBlobDownload } from './export-csv.js';
import { generateTimesheetPDF } from './export-pdf.js';
import { calculateFleetOvertimeANTT, formatBRL, normalizeAnttConfig } from './antt.js';

// ===== Estado de UI Global =====
const ui = {
  user: null,
  tab: 'ponto', // Motorista: ponto | historico | comprovantes | perfil; Gestor: frota | horas_extras | registros | cadastros | relatorios
  loginRoleHint: 'motorista',
  gps: null,
  gpsLoading: false,
  selectedVehicleId: '',
  customPlate: '',
  odometerInput: '',
  noteInput: '',
  // Filtros Gestor
  fleetStatusFilter: 'todos',
  overtimeDriverId: 'todos',
  auditDriverFilter: 'todos',
  auditEventFilter: 'todos',
  auditBioFilter: 'todos',
  auditSearch: '',
  reportDriverId: 'todos',
  reportStartDate: '',
  reportEndDate: '',
  // PWA Install Prompt
  deferredInstallPrompt: null,
  // Active Camera instance for cleanup
  activeCamera: null,
  qualityTimer: null,
  clockTimer: null,
};

// ===== Ícones SVG Inline (zero dependência externa) =====
const ICONS = {
  clock: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
  camera: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>`,
  gps: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>`,
  truck: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>`,
  utensils: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2v0a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>`,
  coffee: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/><line x1="6" y1="1" x2="6" y2="4"/><line x1="10" y1="1" x2="10" y2="4"/><line x1="14" y1="1" x2="14" y2="4"/></svg>`,
  box: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>`,
  shield: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/></svg>`,
  fileText: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`,
  users: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
  user: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
  moon: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`,
  sun: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>`,
  logout: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`,
  download: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
  refresh: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>`,
  radar: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>`,
  list: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>`,
  alert: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
};

// ===== Helpers =====
function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(message, type = 'info') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s';
    setTimeout(() => el.remove(), 260);
  }, 3400);
}

function fmtDateTime(iso) {
  const d = new Date(iso);
  return `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}

function fmtTime(iso) {
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function initDefaultReportRange() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  ui.reportStartDate = getDateKey(start.toISOString());
  ui.reportEndDate = getDateKey(now.toISOString());
}

// ===== Inicialização PWA & Boot =====
async function bootstrap() {
  setTheme(getTheme());
  initDefaultReportRange();

  if ('serviceWorker' in navigator) {
    let swReloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (swReloading) return;
      swReloading = true;
      window.location.reload();
    });
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {});
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    ui.deferredInstallPrompt = e;
    render();
  });

  await initStore();
  ui.user = getSessionUser();

  if (ui.user) {
    setupSessionDefaults(ui.user);
  }

  window.addEventListener('online', async () => {
    if (!isCloudConfigured()) return;
    const res = await flushPendingSyncQueue();
    if (res.flushed > 0) {
      showToast(`${res.flushed} registro(s) sincronizado(s) com a nuvem!`, 'success');
      await syncWithCloud();
      render();
    }
  });

  render();
  startLiveClock();
  startCloudAutoSync();
}

function startCloudAutoSync() {
  setInterval(async () => {
    if (!isCloudConfigured() || !ui.user || !navigator.onLine) return;
    // Evita re-renderizar enquanto um modal (câmera/formulário) estiver aberto
    const modalOpen = !document.getElementById('modal-root')?.classList.contains('hidden');
    if (modalOpen) return;
    const res = await syncWithCloud();
    if (res.ok && ui.user.role === 'gestor') {
      render();
    }
  }, 20000);
}

function setupSessionDefaults(user) {
  const db = getStore();
  ui.tab = user.role === 'gestor' ? 'frota' : 'ponto';
  if (user.role === 'motorista') {
    const summary = getDriverLiveSummary(user.id);
    const preferredVehicle =
      summary.activeVehicle ||
      db.vehicles.find((v) => v.id === user.defaultVehicleId) ||
      db.vehicles[0];
    ui.selectedVehicleId = preferredVehicle ? preferredVehicle.id : 'custom';
    ui.odometerInput = preferredVehicle ? String(preferredVehicle.odometer) : '';
    ui.noteInput = '';
    refreshGPS(false);
  }
}

async function refreshGPS(notify = false) {
  ui.gpsLoading = true;
  renderGpsStripOnly();
  ui.gps = await acquireGPS({ timeout: 8000 });
  ui.gpsLoading = false;
  renderGpsStripOnly();
  if (notify) {
    showToast(ui.gps.source === 'gps' ? `GPS atualizado (±${ui.gps.accuracy}m)` : ui.gps.label, 'info');
  }
}

function renderGpsStripOnly() {
  const el = document.getElementById('gps-strip-mount');
  if (el) el.innerHTML = renderGpsStripContent();
}

function startLiveClock() {
  if (ui.clockTimer) clearInterval(ui.clockTimer);
  ui.clockTimer = setInterval(() => {
    const clockEl = document.getElementById('live-clock-time');
    if (clockEl) {
      clockEl.textContent = new Date().toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    }
    const stateTimerEl = document.getElementById('live-state-timer');
    if (stateTimerEl && ui.user && ui.user.role === 'motorista') {
      const summary = getDriverLiveSummary(ui.user.id);
      if (summary.stateId !== 'fora_jornada' && summary.lastPunch) {
        const diff = Date.now() - new Date(summary.lastPunch.timestamp).getTime();
        stateTimerEl.textContent = formatDurationClock(diff);
      }
    }
  }, 1000);
}

// ===== Render Principal =====
function render() {
  const root = document.getElementById('app');
  if (!ui.user) {
    root.innerHTML = renderLoginScreen();
    bindLoginEvents();
    return;
  }

  const isManager = ui.user.role === 'gestor';
  const cloud = getCloudSyncStatus();
  const navItems = isManager
    ? [
        { id: 'frota', label: 'Monitor Frota', icon: ICONS.radar },
        { id: 'horas_extras', label: 'Horas Extras', icon: ICONS.clock },
        { id: 'registros', label: 'Registros 1:1', icon: ICONS.shield },
        { id: 'cadastros', label: 'Frota & Equipe', icon: ICONS.users },
        { id: 'relatorios', label: 'Relatórios', icon: ICONS.fileText },
      ]
    : [
        { id: 'ponto', label: 'Ponto', icon: ICONS.camera },
        { id: 'historico', label: 'Histórico', icon: ICONS.list },
        { id: 'comprovantes', label: 'Comprovantes', icon: ICONS.shield },
        { id: 'perfil', label: 'Perfil', icon: ICONS.user },
      ];

  const theme = getTheme();

  root.innerHTML = `
    <div class="shell-layout">
      <header class="topbar">
        <div class="topbar-left">
          <img src="./assets/mahnic-logo.png" alt="Mahnic" class="topbar-brand-icon" />
          <div class="topbar-title-wrap">
            <h1 class="topbar-title">Mahnic • RotaPonto v2</h1>
            <div class="topbar-sub">${esc(ui.user.name)} • ${esc(ui.user.matricula)}</div>
          </div>
        </div>
        <div class="topbar-actions">
          ${
            isManager
              ? `<button id="btn-cloud-status" type="button" class="role-chip ${cloud.configured ? 'driver' : 'manager'}" style="cursor:pointer" title="Configurar banco de dados na nuvem (Supabase)">
                  ${cloud.configured ? (cloud.pendingCount > 0 ? `Nuvem (${cloud.pendingCount})` : '● Nuvem') : 'Banco Local'}
                </button>`
              : `<span class="role-chip driver">Motorista</span>`
          }
          ${
            cloud.configured
              ? `<button id="btn-sync-now" class="icon-btn" title="Sincronizar agora com a nuvem" aria-label="Sincronizar">
                  ${ICONS.refresh}
                </button>`
              : ''
          }
          <button id="btn-theme-toggle" class="icon-btn" title="${theme === 'dark' ? 'Modo Diurno' : 'Modo Cabine Noturna'}" aria-label="Alternar tema">
            ${theme === 'dark' ? ICONS.sun : ICONS.moon}
          </button>
          <button id="btn-logout" class="icon-btn" title="Sair da conta" aria-label="Sair">
            ${ICONS.logout}
          </button>
        </div>
      </header>

      ${
        ui.deferredInstallPrompt
          ? `
            <div class="install-banner">
              <span><strong>Instale o Mahnic RotaPonto v2</strong> na tela inicial do celular para acesso rápido offline.</span>
              <button id="btn-install-pwa" class="btn btn-sm btn-accent">Instalar App</button>
            </div>
          `
          : ''
      }

      <nav class="desktop-nav" aria-label="Navegação principal">
        <div class="desktop-nav-inner">
          ${navItems
            .map(
              (n) => `
              <button class="desktop-nav-btn ${ui.tab === n.id ? 'active' : ''}" data-nav="${n.id}">
                ${n.icon}
                <span>${n.label}</span>
              </button>
            `
            )
            .join('')}
        </div>
      </nav>

      <main class="main-content">
        ${isManager ? renderManagerTab() : `<div class="driver-container">${renderDriverTab()}</div>`}
      </main>

      <nav class="bottom-nav" aria-label="Navegação inferior">
        ${navItems
          .map(
            (n) => `
            <button class="bottom-nav-btn ${ui.tab === n.id ? 'active' : ''}" data-nav="${n.id}">
              ${n.icon}
              <span>${n.label}</span>
            </button>
          `
          )
          .join('')}
      </nav>
    </div>
  `;

  bindShellEvents();
  if (isManager) bindManagerEvents();
  else bindDriverEvents();
}

// ===== Tela de Login (CPF + PIN separando Modo Motorista e Painel Gestor) =====
function renderLoginScreen() {
  const db = getStore();
  const demoDrivers = db.users.filter((u) => u.role === 'motorista' && u.isDemoAccount !== false);
  const demoManagers = db.users.filter((u) => u.role === 'gestor' && u.isDemoAccount !== false);

  return `
    <div class="login-page">
      <div class="login-card">
        <div class="login-header">
          <img src="./assets/mahnic-wide.png" alt="Mahnic Soluções Logísticas" class="login-header-logo" />
          <h1>RotaPonto v2 • Mahnic</h1>
          <p>Ponto Facial 1:1, GPS &amp; Jornada Padrão ANTT</p>
        </div>

        <div class="login-body">
          <div class="role-hint-bar" role="tablist" aria-label="Perfil de acesso">
            <button type="button" class="role-hint-pill ${ui.loginRoleHint === 'motorista' ? 'active' : ''}" data-login-hint="motorista">
              Modo Motorista
            </button>
            <button type="button" class="role-hint-pill ${ui.loginRoleHint === 'gestor' ? 'active' : ''}" data-login-hint="gestor">
              Painel Gestor
            </button>
          </div>

          <form id="login-form" novalidate>
            <div id="login-error" class="form-error hidden" role="alert"></div>

            <div class="form-group">
              <label class="form-label" for="login-cpf">
                <span>CPF</span>
                <span class="mono" style="font-weight:500;font-size:0.74rem;color:var(--ink-muted)">000.000.000-00</span>
              </label>
              <input
                id="login-cpf"
                type="text"
                inputmode="numeric"
                autocomplete="username"
                class="form-control mono"
                placeholder="Digite seu CPF"
                maxlength="14"
                required
              />
            </div>

            <div class="form-group">
              <label class="form-label" for="login-pin">
                <span>PIN de Acesso</span>
                <span style="font-weight:500;font-size:0.74rem;color:var(--ink-muted)">4 a 6 dígitos</span>
              </label>
              <input
                id="login-pin"
                type="password"
                inputmode="numeric"
                autocomplete="current-password"
                class="form-control mono"
                placeholder="••••"
                maxlength="6"
                required
              />
            </div>

            <button type="submit" id="btn-login-submit" class="btn btn-primary btn-block">
              Entrar no RotaPonto v2
            </button>
          </form>

          <div class="demo-quick-box">
            <p class="demo-quick-title">Acesso Rápido de Demonstração (1 toque)</p>
            <div class="demo-grid">
              ${(ui.loginRoleHint === 'gestor' ? [...demoManagers, demoDrivers[0]] : [...demoDrivers.slice(0, 3), demoManagers[0]])
                .filter(Boolean)
                .map(
                  (u) => `
                  <button type="button" class="demo-btn" data-demo-cpf="${u.cpf}" data-demo-pin="${u.pin}">
                    <span class="demo-tag ${u.role === 'gestor' ? 'ges' : 'mot'}">
                      ${u.role === 'gestor' ? 'Gestor' : 'Motorista'}
                    </span>
                    <strong>${esc(u.name.split(' ').slice(0, 2).join(' '))}</strong>
                    <span>${formatCPF(u.cpf)}</span>
                    <span>PIN: ${u.pin}</span>
                  </button>
                `
                )
                .join('')}
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function bindLoginEvents() {
  const cpfInput = document.getElementById('login-cpf');
  const pinInput = document.getElementById('login-pin');
  const errBox = document.getElementById('login-error');

  cpfInput?.addEventListener('input', (e) => {
    e.target.value = formatCPF(e.target.value);
  });

  document.querySelectorAll('[data-login-hint]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.loginRoleHint = btn.dataset.loginHint;
      render();
    });
  });

  document.querySelectorAll('[data-demo-cpf]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cpf = btn.dataset.demoCpf;
      const pin = btn.dataset.demoPin;
      const res = authenticate(cpf, pin);
      if (res.ok) {
        ui.user = res.user;
        setupSessionDefaults(ui.user);
        showToast(`Bem-vindo(a), ${ui.user.name}!`, 'success');
        render();
      }
    });
  });

  document.getElementById('login-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const cpf = cleanCPF(cpfInput.value);
    const pin = pinInput.value.trim();

    if (!isValidCPF(cpf)) {
      errBox.textContent = 'CPF inválido. Verifique os 11 dígitos informados.';
      errBox.classList.remove('hidden');
      return;
    }
    if (pin.length < 4) {
      errBox.textContent = 'Informe seu PIN numérico (mínimo 4 dígitos).';
      errBox.classList.remove('hidden');
      return;
    }

    let res = authenticate(cpf, pin);
    if (!res.ok && isCloudConfigured()) {
      const submitBtn = document.getElementById('btn-login-submit');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Consultando base na nuvem...';
      }
      await syncWithCloud();
      res = authenticate(cpf, pin);
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Entrar no RotaPonto v2';
      }
    }

    if (!res.ok) {
      errBox.textContent = res.error;
      errBox.classList.remove('hidden');
      return;
    }

    ui.user = res.user;
    setupSessionDefaults(ui.user);
    showToast(`Login confirmado — ${ui.user.role === 'gestor' ? 'Painel Gestor' : 'Modo Motorista'}`, 'success');
    render();
  });
}

function bindShellEvents() {
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.tab = btn.dataset.nav;
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  document.getElementById('btn-cloud-status')?.addEventListener('click', () => {
    openCloudConfigModal();
  });

  document.getElementById('btn-sync-now')?.addEventListener('click', async () => {
    showToast('Sincronizando com a nuvem...');
    const res = await syncWithCloud();
    if (res.ok) {
      ui.user = getSessionUser() || ui.user;
      showToast('Base sincronizada com sucesso!', 'success');
      render();
    } else {
      showToast(`Falha na sincronização: ${res.error}`, 'error');
    }
  });

  document.getElementById('btn-theme-toggle')?.addEventListener('click', () => {
    const next = getTheme() === 'dark' ? 'light' : 'dark';
    setTheme(next);
    render();
  });

  document.getElementById('btn-logout')?.addEventListener('click', () => {
    setSessionUser(null);
    ui.user = null;
    showToast('Sessão encerrada com segurança.');
    render();
  });

  document.getElementById('btn-install-pwa')?.addEventListener('click', async () => {
    if (!ui.deferredInstallPrompt) return;
    ui.deferredInstallPrompt.prompt();
    await ui.deferredInstallPrompt.userChoice;
    ui.deferredInstallPrompt = null;
    render();
  });
}

// ==========================================================================
// MODO MOTORISTA
// ==========================================================================

function renderDriverTab() {
  switch (ui.tab) {
    case 'ponto':
      return renderDriverCockpit();
    case 'historico':
      return renderDriverHistory();
    case 'comprovantes':
      return renderDriverReceipts();
    case 'perfil':
      return renderDriverProfile();
    default:
      return renderDriverCockpit();
  }
}

function renderGpsStripContent() {
  if (ui.gpsLoading && !ui.gps) {
    return `
      <div class="gps-strip-left">
        <span style="color:var(--amber)">${ICONS.gps}</span>
        <div>
          <strong>Buscando sinal GPS...</strong>
          <div class="gps-coords">Alta precisão ativada</div>
        </div>
      </div>
      <button type="button" id="btn-refresh-gps" class="btn btn-sm btn-outline" disabled>...</button>
    `;
  }
  const gps = ui.gps;
  const mapsUrl = gps ? getGoogleMapsUrl(gps.lat, gps.lng) : null;
  const okColor = gps?.source === 'gps' ? 'var(--emerald)' : 'var(--amber)';

  return `
    <div class="gps-strip-left">
      <span style="color:${okColor}">${ICONS.gps}</span>
      <div>
        <strong style="font-size:0.82rem">${esc(gps ? gps.label : 'GPS não capturado')}</strong>
        <div class="gps-coords">${gps ? formatCoords(gps) : 'Toque em atualizar'}</div>
      </div>
    </div>
    <div style="display:flex;gap:6px;align-items:center">
      ${
        mapsUrl
          ? `<a href="${mapsUrl}" target="_blank" rel="noopener" class="btn btn-sm btn-outline" style="min-height:34px;padding:0 10px">Mapa</a>`
          : ''
      }
      <button type="button" id="btn-refresh-gps" class="btn btn-sm btn-outline" style="min-height:34px;padding:0 9px" title="Atualizar GPS">
        ${ICONS.refresh}
      </button>
    </div>
  `;
}

function renderDriverCockpit() {
  const db = getStore();
  const user = ui.user;
  const summary = getDriverLiveSummary(user.id);
  const now = new Date();
  const dateLabel = now.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
  });
  const timeLabel = now.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const isOffShift = summary.stateId === 'fora_jornada';
  const activeElapsed =
    !isOffShift && summary.lastPunch
      ? formatDurationClock(Date.now() - new Date(summary.lastPunch.timestamp).getTime())
      : '00:00:00';

  const selectedVehicle = db.vehicles.find((v) => v.id === ui.selectedVehicleId) || null;
  const displayPlate = selectedVehicle ? selectedVehicle.plate : ui.customPlate;
  const plateCheck = validatePlate(displayPlate);

  // Ação primária contextual
  let primaryBtnHtml = '';
  if (isOffShift) {
    primaryBtnHtml = `
      <button id="btn-punch-primary" data-punch-event="inicio_jornada" class="btn btn-emerald btn-block">
        ${ICONS.camera}
        <span>Iniciar Jornada (Ponto Facial 1:1)</span>
      </button>
    `;
  } else if (summary.stateId === 'em_refeicao') {
    primaryBtnHtml = `
      <button id="btn-punch-primary" data-punch-event="refeicao_fim" class="btn btn-accent btn-block">
        ${ICONS.camera}
        <span>Retornar da Refeição (Facial 1:1)</span>
      </button>
    `;
  } else if (summary.stateId === 'em_descanso') {
    primaryBtnHtml = `
      <button id="btn-punch-primary" data-punch-event="descanso_fim" class="btn btn-accent btn-block">
        ${ICONS.camera}
        <span>Encerrar Descanso e Dirigir</span>
      </button>
    `;
  } else if (summary.stateId === 'no_cliente') {
    primaryBtnHtml = `
      <button id="btn-punch-primary" data-punch-event="saida_cliente" class="btn btn-emerald btn-block">
        ${ICONS.camera}
        <span>Registrar Saída do Cliente</span>
      </button>
    `;
  } else if (summary.stateId === 'em_carregamento') {
    primaryBtnHtml = `
      <button id="btn-punch-primary" data-punch-event="carregamento_fim" class="btn btn-emerald btn-block">
        ${ICONS.camera}
        <span>Finalizar Carregamento / Descarga</span>
      </button>
    `;
  }

  const stopCards = [
    {
      active: summary.stateId === 'em_refeicao',
      event: summary.stateId === 'em_refeicao' ? 'refeicao_fim' : 'refeicao_inicio',
      title: summary.stateId === 'em_refeicao' ? 'Voltar da Refeição' : 'Refeição',
      sub: summary.stateId === 'em_refeicao' ? 'Em andamento' : 'Intervalo alimentação',
      icon: ICONS.utensils,
      bg: 'var(--amber-soft)',
      color: 'var(--amber)',
      disabled: isOffShift || (summary.stateId !== 'em_direcao' && summary.stateId !== 'em_refeicao'),
    },
    {
      active: summary.stateId === 'em_descanso',
      event: summary.stateId === 'em_descanso' ? 'descanso_fim' : 'descanso_inicio',
      title: summary.stateId === 'em_descanso' ? 'Fim de Descanso' : 'Descanso',
      sub: summary.stateId === 'em_descanso' ? 'Em andamento' : 'Pausa Lei 13.103',
      icon: ICONS.coffee,
      bg: 'var(--sky-soft)',
      color: 'var(--sky)',
      disabled: isOffShift || (summary.stateId !== 'em_direcao' && summary.stateId !== 'em_descanso'),
    },
    {
      active: summary.stateId === 'no_cliente',
      event: summary.stateId === 'no_cliente' ? 'saida_cliente' : 'chegada_cliente',
      title: summary.stateId === 'no_cliente' ? 'Saída do Cliente' : 'Chegada no Cliente',
      sub: summary.stateId === 'no_cliente' ? 'No local do cliente' : 'Check-in entrega/coleta',
      icon: ICONS.gps,
      bg: 'var(--teal-soft)',
      color: 'var(--teal)',
      disabled: isOffShift || (summary.stateId !== 'em_direcao' && summary.stateId !== 'no_cliente'),
    },
    {
      active: summary.stateId === 'em_carregamento',
      event: summary.stateId === 'em_carregamento' ? 'carregamento_fim' : 'carregamento_inicio',
      title: summary.stateId === 'em_carregamento' ? 'Fim Carregamento' : 'Carregamento',
      sub: summary.stateId === 'em_carregamento' ? 'Em doca/espera' : 'Carga / Descarga doca',
      icon: ICONS.box,
      bg: 'var(--orange-soft)',
      color: 'var(--orange)',
      disabled: isOffShift || (summary.stateId !== 'em_direcao' && summary.stateId !== 'no_cliente' && summary.stateId !== 'em_carregamento'),
    },
  ];

  return `
    ${
      user.faceIsDemo
        ? `
          <div class="card" style="background:var(--amber-soft);border-color:rgba(217,119,6,0.35);display:flex;align-items:center;justify-content:space-between;gap:12px;">
            <div style="font-size:0.82rem">
              <strong style="color:var(--ink)">Biometria facial de demonstração ativa</strong>
              <div style="color:var(--ink-secondary)">Cadastre seu rosto real na câmera frontal para validação 1:1 autêntica.</div>
            </div>
            <button type="button" id="btn-enroll-face-banner" class="btn btn-sm btn-accent" style="flex-shrink:0">Cadastrar Face</button>
          </div>
        `
        : ''
    }

    <section class="status-hero" aria-label="Status atual da jornada">
      <div class="status-hero-top">
        <div>
          <div id="live-clock-time" class="live-clock">${timeLabel}</div>
          <div class="live-date">${dateLabel}</div>
        </div>
        <span class="status-pill ${summary.state.badgeClass}">
          <span class="status-dot"></span>
          ${summary.state.label}
        </span>
      </div>

      <div class="hero-metrics">
        <div class="hero-metric">
          <div class="hero-metric-label">Horas Efetivas</div>
          <div class="hero-metric-value">${formatDuration(summary.totals.workedMs)}</div>
        </div>
        <div class="hero-metric">
          <div class="hero-metric-label">Estado Atual</div>
          <div id="live-state-timer" class="hero-metric-value">${activeElapsed}</div>
        </div>
        <div class="hero-metric">
          <div class="hero-metric-label">KM Jornada</div>
          <div class="hero-metric-value">${summary.totals.kmTotal} km</div>
        </div>
      </div>
    </section>

    ${
      summary.alerts.length
        ? `<div class="alert-pill" style="margin-bottom:14px">${ICONS.alert}<span>${esc(summary.alerts[0])}</span></div>`
        : ''
    }

    <div id="gps-strip-mount" class="gps-strip">
      ${renderGpsStripContent()}
    </div>

    <section class="card" aria-label="Veículo e Hodômetro">
      <div class="card-header">
        <h2 class="card-title">${ICONS.truck} Veículo &amp; Hodômetro</h2>
        <div id="plate-preview-slot">
          ${displayPlate ? renderMercosulPlateHTML(displayPlate, 'sm') : '<span class="badge badge-slate">Sem placa</span>'}
        </div>
      </div>

      <div class="form-group">
        <label class="form-label" for="driver-vehicle-select">Veículo / Placa Mercosul</label>
        <select id="driver-vehicle-select" class="form-control">
          ${db.vehicles
            .map(
              (v) => `
              <option value="${v.id}" ${ui.selectedVehicleId === v.id ? 'selected' : ''}>
                ${v.plate} — ${esc(v.model)} (${v.odometer.toLocaleString('pt-BR')} km)
              </option>
            `
            )
            .join('')}
          <option value="custom" ${ui.selectedVehicleId === 'custom' ? 'selected' : ''}>+ Digitar outra placa Mercosul (veículo avulso)</option>
        </select>
      </div>

      ${
        ui.selectedVehicleId === 'custom'
          ? `
            <div class="form-group">
              <label class="form-label" for="driver-custom-plate">
                <span>Placa Mercosul (ABC1D23)</span>
                <span class="badge ${plateCheck.valid ? 'badge-emerald' : 'badge-amber'}">
                  ${plateCheck.valid ? (plateCheck.type === 'mercosul' ? 'Mercosul Válida' : 'Padrão Anterior') : 'Informe 7 caracteres'}
                </span>
              </label>
              <input id="driver-custom-plate" type="text" class="form-control mono" maxlength="7" placeholder="EX: BRA2E19" value="${esc(ui.customPlate)}" />
            </div>
          `
          : ''
      }

      <div class="form-row">
        <div class="form-group" style="margin-bottom:0">
          <label class="form-label" for="driver-odometer">
            <span>Hodômetro (km)</span>
          </label>
          <input
            id="driver-odometer"
            type="number"
            inputmode="numeric"
            min="0"
            class="form-control mono"
            placeholder="Ex: 248850"
            value="${esc(ui.odometerInput)}"
          />
          ${
            selectedVehicle
              ? `<div class="form-hint">Último registrado: <strong class="mono">${selectedVehicle.odometer.toLocaleString('pt-BR')} km</strong></div>`
              : ''
          }
        </div>
        <div class="form-group" style="margin-bottom:0">
          <label class="form-label" for="driver-note">Cliente / NF / Obs.</label>
          <input
            id="driver-note"
            type="text"
            class="form-control"
            placeholder="Ex: Doca 03, Posto Km 80"
            value="${esc(ui.noteInput)}"
          />
        </div>
      </div>
    </section>

    <section class="card" aria-label="Registro de Ponto e Paradas">
      <div class="card-header">
        <h2 class="card-title">${ICONS.camera} Registro com Biometria 1:1</h2>
        <span class="badge badge-slate">SHA-256</span>
      </div>

      ${primaryBtnHtml ? `<div class="punch-primary-cta">${primaryBtnHtml}</div>` : ''}

      <div class="stops-grid">
        ${stopCards
          .map(
            (s) => `
            <button
              type="button"
              class="stop-action-btn ${s.active ? 'active-stop' : ''}"
              data-punch-event="${s.event}"
              ${s.disabled ? 'disabled' : ''}
            >
              <span class="stop-icon-wrap" style="background:${s.bg};color:${s.color}">
                ${s.icon}
              </span>
              <div>
                <div class="stop-action-title">${s.title}</div>
                <div class="stop-action-sub">${s.sub}</div>
              </div>
            </button>
          `
          )
          .join('')}
      </div>

      ${
        !isOffShift
          ? `
            <div style="margin-top:12px">
              <button type="button" data-punch-event="fim_jornada" class="btn btn-crimson btn-block">
                ${ICONS.camera}
                <span>Encerrar Jornada (Ponto Facial 1:1)</span>
              </button>
            </div>
          `
          : ''
      }
    </section>

    <section class="card" aria-label="Marcações de hoje">
      <div class="card-header">
        <h2 class="card-title">Marcações de Hoje (${summary.todayPunches.length})</h2>
        <button type="button" class="btn btn-sm btn-ghost" data-jump-tab="historico">Ver tudo →</button>
      </div>
      ${
        summary.todayPunches.length === 0
          ? `<div class="empty-state">Nenhuma marcação registrada hoje ainda.</div>`
          : `<div class="timeline-list">
              ${[...summary.todayPunches]
                .reverse()
                .map((p) => renderPunchTimelineItem(p))
                .join('')}
            </div>`
      }
    </section>
  `;
}

function renderPunchTimelineItem(p) {
  const ev = EVENT_TYPES[p.eventType] || { label: p.eventType, badgeClass: 'badge-slate' };
  const matchOk = p.biometrics?.approved;
  return `
    <div class="timeline-item" data-open-receipt="${p.id}" role="button" tabindex="0">
      <img src="${p.livePhoto}" alt="Captura do ponto" class="timeline-thumb" />
      <div class="timeline-body">
        <div class="timeline-top">
          <span class="badge ${ev.badgeClass}">${esc(ev.label)}</span>
          <strong class="mono" style="font-size:0.86rem">${fmtTime(p.timestamp)}</strong>
        </div>
        <div class="timeline-meta">
          <span class="mono"><strong>${esc(p.plate)}</strong></span>
          <span>•</span>
          <span class="mono">${Number(p.odometer).toLocaleString('pt-BR')} km</span>
          <span>•</span>
          <span class="badge ${matchOk ? 'badge-emerald' : 'badge-crimson'}" style="padding:1px 6px;font-size:0.68rem">
            1:1 • ${p.biometrics ? p.biometrics.score.toFixed(1) : '0'}%
          </span>
        </div>
        ${p.note ? `<div style="font-size:0.76rem;color:var(--ink-secondary);margin-top:3px">${esc(p.note)}</div>` : ''}
      </div>
    </div>
  `;
}

function renderDriverHistory() {
  const punches = getDriverPunches(ui.user.id);
  const rows = buildTimesheetRows(punches);

  return `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;flex-wrap:wrap">
      <h2 class="section-heading" style="margin:0">Meu Histórico &amp; Espelho</h2>
      <div style="display:flex;gap:8px">
        <button id="btn-driver-csv" class="btn btn-sm btn-outline">${ICONS.download} CSV</button>
        <button id="btn-driver-pdf" class="btn btn-sm btn-primary">${ICONS.fileText} Espelho PDF</button>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Resumo Diário (${rows.length} dia(s))</h3>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Data</th>
              <th>Entrada</th>
              <th>Saída</th>
              <th>Placa</th>
              <th>KM</th>
              <th>Horas</th>
            </tr>
          </thead>
          <tbody>
            ${
              rows.length === 0
                ? `<tr><td colspan="6" class="empty-state">Sem registros encontrados.</td></tr>`
                : [...rows]
                    .reverse()
                    .map(
                      (r) => `
                      <tr>
                        <td class="mono"><strong>${r.dateBR}</strong></td>
                        <td class="mono">${r.entrada}</td>
                        <td class="mono">${r.saida}</td>
                        <td>${renderMercosulPlateHTML(r.plates.split(',')[0]?.trim(), 'sm')}</td>
                        <td class="mono">${r.kmDay}</td>
                        <td class="mono" style="color:var(--emerald);font-weight:700">${r.workedStr}</td>
                      </tr>
                    `
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Todas as Marcações (${punches.length})</h3>
      </div>
      <div class="timeline-list">
        ${[...punches]
          .reverse()
          .map((p) => renderPunchTimelineItem(p))
          .join('')}
      </div>
    </div>
  `;
}

function renderDriverReceipts() {
  const punches = [...getDriverPunches(ui.user.id)].reverse();
  return `
    <h2 class="section-heading">Comprovantes Digitais (1:1 + SHA-256)</h2>
    <p style="font-size:0.84rem;color:var(--ink-secondary);margin-top:-6px;margin-bottom:14px">
      Toque em qualquer comprovante para ver a comparação facial lado a lado e validar a integridade criptográfica SHA-256.
    </p>
    ${
      punches.length === 0
        ? `<div class="card empty-state">Nenhum comprovante emitido ainda.</div>`
        : punches
            .map((p) => {
              const ev = EVENT_TYPES[p.eventType] || { label: p.eventType, badgeClass: 'badge-slate' };
              return `
                <div class="card" style="cursor:pointer" data-open-receipt="${p.id}">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px">
                    <span class="badge ${ev.badgeClass}">${esc(ev.label)}</span>
                    <span class="mono" style="font-size:0.78rem;color:var(--ink-muted)">NSR ${String(p.nsr).padStart(6, '0')} • ${fmtDateTime(p.timestamp)}</span>
                  </div>
                  <div style="display:flex;align-items:center;gap:12px">
                    <div style="display:flex;gap:4px">
                      <img src="${p.basePhoto}" alt="Base" class="timeline-thumb" />
                      <img src="${p.livePhoto}" alt="Ponto" class="timeline-thumb" />
                    </div>
                    <div style="flex:1;min-width:0">
                      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                        ${renderMercosulPlateHTML(p.plate, 'sm')}
                        <span class="badge ${p.biometrics?.approved ? 'badge-emerald' : 'badge-crimson'}">
                          Match ${p.biometrics?.score.toFixed(1)}%
                        </span>
                      </div>
                      <div class="mono" style="font-size:0.7rem;color:var(--ink-muted);margin-top:6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
                        SHA-256: ${p.sha256}
                      </div>
                    </div>
                  </div>
                </div>
              `;
            })
            .join('')
    }
  `;
}

function renderDriverProfile() {
  const user = ui.user;
  return `
    <h2 class="section-heading">Meu Perfil &amp; Biometria Facial</h2>
    <div class="card">
      <div style="display:flex;align-items:center;gap:16px;margin-bottom:16px">
        <img src="${user.faceBasePhoto}" alt="Foto base" style="width:84px;height:84px;border-radius:16px;object-fit:cover;border:2px solid var(--border-strong)" />
        <div>
          <h3 style="margin:0;font-size:1.08rem">${esc(user.name)}</h3>
          <div style="font-size:0.82rem;color:var(--ink-secondary);margin-top:2px">CPF: <span class="mono">${formatCPF(user.cpf)}</span></div>
          <div style="font-size:0.82rem;color:var(--ink-secondary)">Matrícula: <span class="mono">${esc(user.matricula)}</span> • CNH Cat. ${esc(user.cnh)}</div>
          <div style="margin-top:6px">
            <span class="badge ${user.faceIsDemo ? 'badge-amber' : 'badge-emerald'}">
              ${user.faceIsDemo ? 'Foto Base Demo (Atualize pela Câmera)' : 'Biometria Facial Real Cadastrada'}
            </span>
          </div>
        </div>
      </div>
      <button id="btn-update-face-profile" class="btn btn-primary btn-block">
        ${ICONS.camera}
        <span>Cadastrar / Atualizar Foto Base (Câmera Frontal)</span>
      </button>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Preferências da Cabine</h3>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px">
        <div>
          <strong>Modo Cabine Noturna</strong>
          <div style="font-size:0.8rem;color:var(--ink-muted)">Reduz o brilho da tela ao dirigir à noite</div>
        </div>
        <button id="btn-profile-theme" class="btn btn-sm btn-outline">
          ${getTheme() === 'dark' ? 'Ativar Modo Claro' : 'Ativar Modo Noturno'}
        </button>
      </div>
    </div>
  `;
}

function bindDriverEvents() {
  document.getElementById('btn-refresh-gps')?.addEventListener('click', () => refreshGPS(true));

  document.getElementById('btn-enroll-face-banner')?.addEventListener('click', () => {
    openFaceEnrollModal(ui.user);
  });

  document.getElementById('btn-update-face-profile')?.addEventListener('click', () => {
    openFaceEnrollModal(ui.user);
  });

  document.getElementById('btn-profile-theme')?.addEventListener('click', () => {
    setTheme(getTheme() === 'dark' ? 'light' : 'dark');
    render();
  });

  document.querySelectorAll('[data-jump-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.tab = btn.dataset.jumpTab;
      render();
    });
  });

  document.getElementById('driver-vehicle-select')?.addEventListener('change', (e) => {
    ui.selectedVehicleId = e.target.value;
    const db = getStore();
    const v = db.vehicles.find((item) => item.id === ui.selectedVehicleId);
    if (v) ui.odometerInput = String(v.odometer);
    render();
  });

  document.getElementById('driver-custom-plate')?.addEventListener('input', (e) => {
    ui.customPlate = normalizePlate(e.target.value);
    e.target.value = ui.customPlate;
    const slot = document.getElementById('plate-preview-slot');
    if (slot) {
      slot.innerHTML = ui.customPlate
        ? renderMercosulPlateHTML(ui.customPlate, 'sm')
        : '<span class="badge badge-slate">Sem placa</span>';
    }
  });

  document.getElementById('driver-odometer')?.addEventListener('input', (e) => {
    ui.odometerInput = e.target.value;
  });

  document.getElementById('driver-note')?.addEventListener('input', (e) => {
    ui.noteInput = e.target.value;
  });

  document.querySelectorAll('[data-punch-event]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const eventType = btn.dataset.punchEvent;
      initiateDriverPunch(eventType);
    });
  });

  document.querySelectorAll('[data-open-receipt]').forEach((el) => {
    el.addEventListener('click', () => {
      openReceiptModal(el.dataset.openReceipt);
    });
  });

  document.getElementById('btn-driver-csv')?.addEventListener('click', () => {
    const punches = getDriverPunches(ui.user.id);
    downloadCSV(punches, `RotaPonto_${ui.user.matricula}`);
    showToast('Arquivo CSV exportado com sucesso!', 'success');
  });

  document.getElementById('btn-driver-pdf')?.addEventListener('click', async () => {
    const db = getStore();
    const punches = getDriverPunches(ui.user.id);
    await generateTimesheetPDF({
      company: db.company,
      driver: ui.user,
      punches,
      periodLabel: `Historico Completo ate ${new Date().toLocaleDateString('pt-BR')}`,
    });
    showToast('Espelho de Ponto PDF gerado!', 'success');
  });
}

function initiateDriverPunch(eventType) {
  const db = getStore();
  const ev = EVENT_TYPES[eventType];
  if (!ev) return;

  // Valida placa Mercosul se veículo avulso
  const selectedVehicle = db.vehicles.find((v) => v.id === ui.selectedVehicleId) || null;
  if (!selectedVehicle) {
    const check = validatePlate(ui.customPlate);
    if (!check.valid) {
      showToast('Informe uma placa Mercosul válida (ex: ABC1D23) antes de bater o ponto.', 'error');
      return;
    }
  }

  // Valida hodômetro
  const odoVal = Number(ui.odometerInput);
  if (ev.requiresOdometer && (!ui.odometerInput || Number.isNaN(odoVal) || odoVal <= 0)) {
    showToast('Informe a leitura atual do hodômetro (km).', 'error');
    return;
  }
  if (selectedVehicle && !Number.isNaN(odoVal) && odoVal > 0 && odoVal < selectedVehicle.odometer) {
    showToast(
      `Hodômetro (${odoVal} km) menor que o último registrado (${selectedVehicle.odometer} km). Verifique o painel.`,
      'error'
    );
    return;
  }

  openFacialPunchModal({
    driver: ui.user,
    eventType,
    vehicleId: selectedVehicle ? selectedVehicle.id : null,
    customPlate: selectedVehicle ? selectedVehicle.plate : normalizePlate(ui.customPlate),
    odometer: !Number.isNaN(odoVal) && ui.odometerInput !== '' ? odoVal : selectedVehicle?.odometer || 0,
    note: ui.noteInput,
  });
}

// ==========================================================================
// PAINEL GESTOR
// ==========================================================================

function renderManagerTab() {
  switch (ui.tab) {
    case 'frota':
      return renderFleetMonitor();
    case 'horas_extras':
      return renderOvertimeANTT();
    case 'registros':
      return renderAuditRecords();
    case 'cadastros':
      return renderFleetAndTeam();
    case 'relatorios':
      return renderReportsTab();
    default:
      return renderFleetMonitor();
  }
}

function renderFleetMonitor() {
  const db = getStore();
  const cfg = normalizeAnttConfig(db.company.antt);
  const drivers = db.users.filter((u) => u.role === 'motorista' && u.active !== false);
  const summaries = drivers.map((d) => ({ driver: d, summary: getDriverLiveSummary(d.id) }));

  const activeCount = summaries.filter((s) => s.summary.stateId !== 'fora_jornada').length;
  const drivingCount = summaries.filter((s) => s.summary.stateId === 'em_direcao').length;
  const stopsCount = summaries.filter((s) =>
    ['em_refeicao', 'em_descanso', 'no_cliente', 'em_carregamento'].includes(s.summary.stateId)
  ).length;
  const kmToday = summaries.reduce((acc, s) => {
    const dayPunches = s.summary.todayPunches;
    const minO = Math.min(...dayPunches.map((p) => Number(p.odometer) || Infinity));
    const maxO = Math.max(...dayPunches.map((p) => Number(p.odometer) || 0));
    return acc + (Number.isFinite(minO) && maxO >= minO ? maxO - minO : s.summary.totals.kmTotal);
  }, 0);

  const filtered = summaries.filter((s) =>
    ui.fleetStatusFilter === 'todos' ? true : s.summary.stateId === ui.fleetStatusFilter
  );

  const filterOptions = [
    { id: 'todos', label: `Todos (${summaries.length})` },
    { id: 'em_direcao', label: `Em Direção (${drivingCount})` },
    { id: 'em_refeicao', label: 'Refeição' },
    { id: 'em_descanso', label: 'Descanso' },
    { id: 'no_cliente', label: 'No Cliente' },
    { id: 'em_carregamento', label: 'Carregamento' },
    { id: 'fora_jornada', label: 'Fora de Jornada' },
  ];

  const cloud = getCloudSyncStatus();

  return `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;flex-wrap:wrap">
      <div>
        <h2 class="section-heading" style="margin:0">Monitor da Frota ao Vivo</h2>
        <div style="font-size:0.8rem;color:var(--ink-muted)">${esc(db.company.name)} • Jornada Padrão ANTT (${cfg.jornadaPadraoMin / 60}h/dia)</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button id="btn-fleet-goto-overtime" class="btn btn-sm btn-accent">${ICONS.clock} Horas Extras ANTT</button>
        <button id="btn-fleet-csv-quick" class="btn btn-sm btn-outline">${ICONS.download} CSV</button>
        <button id="btn-fleet-pdf-quick" class="btn btn-sm btn-primary">${ICONS.fileText} Espelho PDF</button>
      </div>
    </div>

    ${
      !cloud.configured
        ? `
          <div class="card" style="background:var(--amber-soft);border-color:rgba(217,119,6,0.4);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
            <div style="font-size:0.82rem;flex:1;min-width:200px">
              <strong>Banco na Nuvem (Supabase) não conectado</strong>
              <div style="color:var(--ink-secondary)">Conecte seu banco gratuito para cadastrar motoristas e receber batidas de todos os celulares em tempo real.</div>
            </div>
            <button type="button" id="btn-open-cloud-home" class="btn btn-sm btn-primary">Conectar Supabase</button>
          </div>
        `
        : ''
    }

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Jornadas Ativas</div>
        <div class="kpi-value" style="color:var(--emerald)">${activeCount}/${drivers.length}</div>
        <div class="kpi-sub">Motoristas em operação</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Em Direção</div>
        <div class="kpi-value">${drivingCount}</div>
        <div class="kpi-sub">Veículos em trânsito</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Em Paradas</div>
        <div class="kpi-value" style="color:var(--amber)">${stopsCount}</div>
        <div class="kpi-sub">Refeição / Desc. / Doca</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">KM Rodados Hoje</div>
        <div class="kpi-value">${kmToday.toLocaleString('pt-BR')}</div>
        <div class="kpi-sub">Consolidado hodômetro</div>
      </div>
    </div>

    ${renderFleetRadarSVG(summaries)}

    <div class="filter-chips" role="tablist" aria-label="Filtrar motoristas por status">
      ${filterOptions
        .map(
          (f) => `
          <button type="button" class="chip-btn ${ui.fleetStatusFilter === f.id ? 'active' : ''}" data-fleet-filter="${f.id}">
            ${f.label}
          </button>
        `
        )
        .join('')}
    </div>

    <div class="fleet-grid">
      ${
        filtered.length === 0
          ? `<div class="card empty-state" style="grid-column:1/-1">Nenhum motorista neste status no momento.</div>`
          : filtered
              .map(({ driver, summary }) => {
                const last = summary.lastPunch;
                const antt = summary.todayAntt;
                const mapsUrl = last?.gps ? getGoogleMapsUrl(last.gps.lat, last.gps.lng) : null;
                const badgeClass =
                  summary.stateId === 'em_direcao'
                    ? 'badge-emerald'
                    : summary.stateId === 'em_refeicao'
                      ? 'badge-amber'
                      : summary.stateId === 'em_descanso'
                        ? 'badge-sky'
                        : summary.stateId === 'no_cliente'
                          ? 'badge-teal'
                          : summary.stateId === 'em_carregamento'
                            ? 'badge-orange'
                            : 'badge-slate';

                let anttLiveChip = `<span class="badge badge-emerald">Dentro da jornada ${cfg.jornadaPadraoMin / 60}h ANTT</span>`;
                if (antt && antt.he100Ms > 0) {
                  anttLiveChip = `<span class="badge badge-crimson">HE ${cfg.percentualHe1}%: ${formatDuration(antt.he50Ms)} • HE ${cfg.percentualHe2}%: ${formatDuration(antt.he100Ms)}</span>`;
                } else if (antt && antt.he50Ms > 0) {
                  anttLiveChip = `<span class="badge badge-amber">Em Hora Extra (+${formatDuration(antt.he50Ms)} HE ${cfg.percentualHe1}%)</span>`;
                } else if (antt && antt.esperaMs > 0) {
                  anttLiveChip = `<span class="badge badge-sky">Espera ${cfg.percentualEspera}%: ${formatDuration(antt.esperaMs)}</span>`;
                }

                return `
                  <article class="fleet-card">
                    <div class="fleet-card-head">
                      <img src="${last?.livePhoto || driver.faceBasePhoto}" alt="${esc(driver.name)}" class="fleet-avatar" />
                      <div class="fleet-driver-info">
                        <h3 class="fleet-driver-name">${esc(driver.name)}</h3>
                        <div class="fleet-driver-sub">${esc(driver.matricula)} • ${esc(driver.unit)}</div>
                      </div>
                      <span class="badge ${badgeClass}">${summary.state.label}</span>
                    </div>

                    <div class="fleet-meta-row">
                      <div>
                        ${last ? renderMercosulPlateHTML(last.plate, 'sm') : '<span class="badge badge-slate">Sem veículo</span>'}
                        <div style="font-size:0.74rem;color:var(--ink-muted);margin-top:4px">${esc(last?.vehicleModel || 'Aguardando entrada')}</div>
                      </div>
                      <div style="text-align:right">
                        <div class="mono" style="font-weight:800;font-size:0.88rem">${last ? Number(last.odometer).toLocaleString('pt-BR') + ' km' : '--'}</div>
                        <div style="font-size:0.74rem;color:var(--ink-muted)">Efetivas: <strong class="mono">${formatDuration(antt ? antt.efetivoMs : summary.totals.workedMs)}</strong></div>
                      </div>
                    </div>

                    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
                      ${anttLiveChip}
                      ${
                        antt && antt.totalExtraCost > 0
                          ? `<span class="mono" style="font-size:0.76rem;font-weight:800;color:var(--ink)">${formatBRL(antt.totalExtraCost)}</span>`
                          : ''
                      }
                    </div>

                    ${
                      last
                        ? `
                          <div style="font-size:0.78rem;color:var(--ink-secondary);display:flex;flex-direction:column;gap:4px">
                            <div>
                              <strong>Último evento:</strong> ${esc(EVENT_TYPES[last.eventType]?.label || last.eventType)} às <span class="mono">${fmtTime(last.timestamp)}</span>
                            </div>
                            ${last.note ? `<div><strong>Obs:</strong> ${esc(last.note)}</div>` : ''}
                            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:2px">
                              <span class="mono" style="font-size:0.73rem;color:var(--ink-muted)">
                                GPS: ${last.gps ? formatCoords(last.gps) : '--'}
                              </span>
                              <span class="badge ${last.biometrics?.approved ? 'badge-emerald' : 'badge-crimson'}" style="font-size:0.7rem">
                                1:1 • ${last.biometrics?.score.toFixed(1)}%
                              </span>
                            </div>
                          </div>
                        `
                        : `<div style="font-size:0.8rem;color:var(--ink-muted)">Sem registros recentes.</div>`
                    }

                    ${
                      summary.alerts.length
                        ? `<div class="alert-pill">${ICONS.alert}<span>${esc(summary.alerts[0])}</span></div>`
                        : ''
                    }

                    <div style="display:flex;gap:8px;margin-top:auto">
                      ${
                        last
                          ? `<button type="button" class="btn btn-sm btn-outline" style="flex:1" data-open-receipt="${last.id}">${ICONS.shield} Comprovante 1:1</button>`
                          : ''
                      }
                      ${
                        mapsUrl
                          ? `<a href="${mapsUrl}" target="_blank" rel="noopener" class="btn btn-sm btn-outline">${ICONS.gps} Mapa</a>`
                          : ''
                      }
                    </div>
                  </article>
                `;
              })
              .join('')
      }
    </div>
  `;
}

/**
 * Painel Administrativo: Cálculo Automático de Horas Extras — Jornada Padrão ANTT (Lei 13.103)
 */
function renderOvertimeANTT() {
  const db = getStore();
  const cfg = normalizeAnttConfig(db.company.antt);
  const drivers = db.users.filter((u) => u.role === 'motorista' && u.active !== false);

  const report = calculateFleetOvertimeANTT({
    users: db.users,
    punches: db.punches,
    config: cfg,
    driverId: ui.overtimeDriverId,
    startDate: ui.reportStartDate,
    endDate: ui.reportEndDate,
  });

  const gt = report.grandTotals;

  return `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;flex-wrap:wrap">
      <div>
        <h2 class="section-heading" style="margin:0">Horas Extras Automáticas — Padrão ANTT</h2>
        <div style="font-size:0.8rem;color:var(--ink-muted)">
          Lei 13.103 / CLT Art. 235-C • Jornada ${cfg.jornadaPadraoMin / 60}h/dia • Teto HE ${cfg.limiteHeDiarioMin / 60}h/dia ${cfg.cct4h ? '(CCT 4h)' : '(Padrão)'}
        </div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button id="btn-antt-csv" class="btn btn-sm btn-outline">${ICONS.download} CSV Horas Extras</button>
        <button id="btn-antt-pdf" class="btn btn-sm btn-primary">${ICONS.fileText} Espelho PDF (c/ HE)</button>
      </div>
    </div>

    <div class="card">
      <div class="form-row" style="margin-bottom:10px">
        <div class="form-group" style="margin-bottom:0">
          <label class="form-label" for="antt-driver-filter">Motorista</label>
          <select id="antt-driver-filter" class="form-control">
            <option value="todos" ${ui.overtimeDriverId === 'todos' ? 'selected' : ''}>Todos os Motoristas (${drivers.length})</option>
            ${drivers
              .map(
                (d) =>
                  `<option value="${d.id}" ${ui.overtimeDriverId === d.id ? 'selected' : ''}>${esc(d.name)} (${esc(d.matricula)})</option>`
              )
              .join('')}
          </select>
        </div>
        <div class="form-row" style="gap:8px">
          <div class="form-group" style="margin-bottom:0">
            <label class="form-label" for="antt-start-date">De</label>
            <input id="antt-start-date" type="date" class="form-control mono" value="${ui.reportStartDate}" />
          </div>
          <div class="form-group" style="margin-bottom:0">
            <label class="form-label" for="antt-end-date">Até</label>
            <input id="antt-end-date" type="date" class="form-control mono" value="${ui.reportEndDate}" />
          </div>
        </div>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Horas Normais (${cfg.jornadaPadraoMin / 60}h/dia)</div>
        <div class="kpi-value">${formatDuration(gt.normalMs)}</div>
        <div class="kpi-sub">${gt.days} dia(s) apurados</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">HE +${cfg.percentualHe1}% (Regulamentar)</div>
        <div class="kpi-value" style="color:var(--amber)">${formatDuration(gt.he50Ms)}</div>
        <div class="kpi-sub mono"><strong>${formatBRL(gt.costHe50)}</strong> estimado</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">HE +${cfg.percentualHe2}% (Exced. / Dom)</div>
        <div class="kpi-value" style="color:var(--crimson)">${formatDuration(gt.he100Ms)}</div>
        <div class="kpi-sub mono"><strong>${formatBRL(gt.costHe100)}</strong> estimado</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Espera ${cfg.percentualEspera}% (Doca)</div>
        <div class="kpi-value" style="color:var(--sky)">${formatDuration(gt.esperaMs)}</div>
        <div class="kpi-sub mono"><strong>${formatBRL(gt.costEspera)}</strong> • Total: ${formatBRL(gt.totalExtraCost)}</div>
      </div>
    </div>

    ${
      gt.violationsCount > 0
        ? `<div class="alert-pill" style="margin-bottom:14px">
            ${ICONS.alert}
            <span><strong>${gt.violationsCount} alerta(s) de conformidade ANTT</strong> detectado(s) no período (verifique teto de HE, direção contínua > 5h30, refeição < 1h ou interjornada < 11h na tabela abaixo).</span>
          </div>`
        : `<div class="card" style="background:var(--emerald-soft);border-color:rgba(5,150,105,0.28);color:var(--emerald);font-weight:700;font-size:0.84rem;padding:11px 14px">
            ✓ Toda a frota filtrada está em conformidade com os limites da Jornada Padrão ANTT no período.
          </div>`
    }

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">${ICONS.users} Fechamento Consolidado por Motorista</h3>
        <span class="mono" style="font-size:0.82rem;font-weight:800;color:var(--ink)">Total Extras: ${formatBRL(gt.totalExtraCost)}</span>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Motorista</th>
              <th>Valor/h</th>
              <th>Dias</th>
              <th>Normais</th>
              <th>HE ${cfg.percentualHe1}%</th>
              <th>HE ${cfg.percentualHe2}%</th>
              <th>Espera ${cfg.percentualEspera}%</th>
              <th>Noturno</th>
              <th>Custo Extras</th>
              <th>ANTT</th>
              <th>Espelho</th>
            </tr>
          </thead>
          <tbody>
            ${report.driverSummaries
              .map(
                ({ driver, hourlyRate, totals }) => `
                <tr>
                  <td>
                    <div style="font-weight:700">${esc(driver.name)}</div>
                    <div class="mono" style="font-size:0.72rem;color:var(--ink-muted)">${esc(driver.matricula)} • ${totals.kmTotal} km</div>
                  </td>
                  <td class="mono">${formatBRL(hourlyRate)}</td>
                  <td class="mono">${totals.days}</td>
                  <td class="mono">${formatDuration(totals.normalMs)}</td>
                  <td class="mono" style="color:${totals.he50Ms > 0 ? 'var(--amber)' : 'var(--ink-muted)'};font-weight:700">${formatDuration(totals.he50Ms)}</td>
                  <td class="mono" style="color:${totals.he100Ms > 0 ? 'var(--crimson)' : 'var(--ink-muted)'};font-weight:700">${formatDuration(totals.he100Ms)}</td>
                  <td class="mono" style="color:${totals.esperaMs > 0 ? 'var(--sky)' : 'var(--ink-muted)'};font-weight:700">${formatDuration(totals.esperaMs)}</td>
                  <td class="mono">${formatDuration(totals.nightMs)}</td>
                  <td class="mono"><strong>${formatBRL(totals.totalExtraCost)}</strong></td>
                  <td>
                    <span class="badge ${totals.violationsCount === 0 ? 'badge-emerald' : 'badge-crimson'}">
                      ${totals.violationsCount === 0 ? 'Conforme' : `${totals.violationsCount} alerta(s)`}
                    </span>
                  </td>
                  <td>
                    <button type="button" class="btn btn-sm btn-outline" data-antt-driver-pdf="${driver.id}">PDF</button>
                  </td>
                </tr>
              `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">${ICONS.clock} Apuração Diária Detalhada (${report.allDailyRows.length} jornada(s))</h3>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Data</th>
              <th>Motorista</th>
              <th>Entr. / Saída</th>
              <th>Efetivo</th>
              <th>Normal (${cfg.jornadaPadraoMin / 60}h)</th>
              <th>HE ${cfg.percentualHe1}%</th>
              <th>HE ${cfg.percentualHe2}%</th>
              <th>Espera ${cfg.percentualEspera}%</th>
              <th>Interj.</th>
              <th>Extras R$</th>
              <th>Conformidade ANTT</th>
            </tr>
          </thead>
          <tbody>
            ${
              report.allDailyRows.length === 0
                ? `<tr><td colspan="11" class="empty-state">Nenhuma jornada registrada neste período.</td></tr>`
                : report.allDailyRows
                    .map(
                      (r) => `
                      <tr>
                        <td class="mono">
                          <strong>${r.dateBR}</strong>
                          ${r.isSunday ? '<div class="badge badge-amber" style="font-size:0.65rem;margin-top:2px">Domingo</div>' : ''}
                          ${r.isTodayOpen ? '<div class="badge badge-sky" style="font-size:0.65rem;margin-top:2px">Em curso</div>' : ''}
                        </td>
                        <td>
                          <div style="font-weight:700">${esc(r.driverName)}</div>
                          <div class="mono" style="font-size:0.72rem;color:var(--ink-muted)">${esc(r.plates)} • ${r.kmDay} km</div>
                        </td>
                        <td class="mono" style="white-space:nowrap">${r.entrada} → ${r.saida}</td>
                        <td class="mono"><strong>${formatDuration(r.efetivoMs)}</strong></td>
                        <td class="mono">${formatDuration(r.normalMs)}</td>
                        <td class="mono" style="color:${r.he50Ms > 0 ? 'var(--amber)' : 'var(--ink-muted)'};font-weight:700">${formatDuration(r.he50Ms)}</td>
                        <td class="mono" style="color:${r.he100Ms > 0 ? 'var(--crimson)' : 'var(--ink-muted)'};font-weight:700">${formatDuration(r.he100Ms)}</td>
                        <td class="mono" style="color:${r.esperaMs > 0 ? 'var(--sky)' : 'var(--ink-muted)'};font-weight:700">${formatDuration(r.esperaMs)}</td>
                        <td class="mono">${r.interjornadaMs !== null ? formatDuration(r.interjornadaMs) : '--'}</td>
                        <td class="mono"><strong>${formatBRL(r.totalExtraCost)}</strong></td>
                        <td>
                          ${
                            r.compliant
                              ? `<span class="badge badge-emerald">Conforme ✓</span>`
                              : `<div style="display:flex;flex-direction:column;gap:3px">
                                  ${r.violations.map((v) => `<span class="badge badge-crimson" style="font-size:0.68rem">${esc(v)}</span>`).join('')}
                                </div>`
                          }
                        </td>
                      </tr>
                    `
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">${ICONS.shield} Parâmetros da Jornada Padrão ANTT (Lei 13.103 / CLT Art. 235-C)</h3>
      </div>
      <form id="antt-config-form">
        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="cfg-jornada">Jornada Padrão Diária (horas)</label>
            <input id="cfg-jornada" type="number" step="0.5" min="4" max="12" class="form-control mono" value="${cfg.jornadaPadraoMin / 60}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="cfg-cct">Limite Diário de HE (Lei 13.103)</label>
            <select id="cfg-cct" class="form-control">
              <option value="false" ${!cfg.cct4h ? 'selected' : ''}>2h00/dia (Padrão ANTT / CLT Art. 235-C)</option>
              <option value="true" ${cfg.cct4h ? 'selected' : ''}>4h00/dia (Mediante Convenção Coletiva — CCT)</option>
            </select>
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="cfg-he1">Adicional HE Faixa 1 (%)</label>
            <input id="cfg-he1" type="number" min="50" max="150" class="form-control mono" value="${cfg.percentualHe1}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="cfg-he2">Adicional HE Excedente / Dom (%)</label>
            <input id="cfg-he2" type="number" min="50" max="200" class="form-control mono" value="${cfg.percentualHe2}" />
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="cfg-espera">Tempo de Espera Art. 235-C (%)</label>
            <input id="cfg-espera" type="number" min="0" max="100" class="form-control mono" value="${cfg.percentualEspera}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="cfg-rate">Valor-Hora Padrão da Frota (R$)</label>
            <input id="cfg-rate" type="number" step="0.50" min="1" class="form-control mono" value="${cfg.valorHoraPadrao.toFixed(2)}" />
          </div>
        </div>

        <div class="form-group" style="display:flex;align-items:center;gap:10px;background:var(--bg);padding:10px 12px;border-radius:10px;border:1px solid var(--border)">
          <input id="cfg-espera-sep" type="checkbox" ${cfg.esperaSeparada ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--brand)" />
          <label for="cfg-espera-sep" style="font-size:0.83rem;font-weight:600;cursor:pointer">
            Contabilizar paradas de Carregamento/Doca como <strong>Tempo de Espera (${cfg.percentualEspera}% ANTT)</strong> separado das Horas Extras (Art. 235-C §8º)
          </label>
        </div>

        <button type="submit" class="btn btn-primary">Salvar e Recalcular Horas Extras ANTT</button>
      </form>
    </div>
  `;
}

function renderFleetRadarSVG(summaries) {
  const positioned = summaries.filter((s) => s.summary.lastPunch?.gps);
  if (positioned.length === 0) return '';

  const lats = positioned.map((p) => p.summary.lastPunch.gps.lat);
  const lngs = positioned.map((p) => p.summary.lastPunch.gps.lng);
  const minLat = Math.min(...lats) - 0.15;
  const maxLat = Math.max(...lats) + 0.15;
  const minLng = Math.min(...lngs) - 0.15;
  const maxLng = Math.max(...lngs) + 0.15;

  const W = 680;
  const H = 170;
  const pad = 34;

  const mapX = (lng) => pad + ((lng - minLng) / Math.max(0.001, maxLng - minLng)) * (W - pad * 2);
  const mapY = (lat) => H - pad - ((lat - minLat) / Math.max(0.001, maxLat - minLat)) * (H - pad * 2);

  return `
    <div class="fleet-radar-box">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;font-size:0.78rem">
        <strong>${ICONS.gps} Posição Geográfica Relativa da Frota (Último GPS)</strong>
        <span style="color:var(--ink-muted)">Clique em um pino para abrir o comprovante</span>
      </div>
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;max-height:175px;border-radius:10px;background:#0F2942;display:block">
        <!-- Linhas de referência cartográficas discretas -->
        <line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" stroke="rgba(255,255,255,0.08)" stroke-dasharray="4 4"/>
        <line x1="${W / 2}" y1="0" x2="${W / 2}" y2="${H}" stroke="rgba(255,255,255,0.08)" stroke-dasharray="4 4"/>
        ${positioned
          .map(({ driver, summary }) => {
            const p = summary.lastPunch;
            const x = mapX(p.gps.lng);
            const y = mapY(p.gps.lat);
            const color = summary.state.color;
            const firstName = driver.name.split(' ')[0];
            return `
              <g data-open-receipt="${p.id}" style="cursor:pointer">
                <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="15" fill="${color}" opacity="0.22"/>
                <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6.5" fill="${color}" stroke="#FFFFFF" stroke-width="2"/>
                <rect x="${(x + 10).toFixed(1)}" y="${(y - 13).toFixed(1)}" rx="5" width="118" height="24" fill="rgba(15,23,42,0.88)" stroke="rgba(255,255,255,0.18)"/>
                <text x="${(x + 16).toFixed(1)}" y="${(y + 2).toFixed(1)}" fill="#FFFFFF" font-size="10.5" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${esc(firstName)} • ${esc(p.plate)}</text>
              </g>
            `;
          })
          .join('')}
      </svg>
    </div>
  `;
}

function renderAuditRecords() {
  const db = getStore();
  const drivers = db.users.filter((u) => u.role === 'motorista');
  const q = ui.auditSearch.trim().toLowerCase();

  const filtered = [...db.punches]
    .reverse()
    .filter((p) => {
      if (ui.auditDriverFilter !== 'todos' && p.driverId !== ui.auditDriverFilter) return false;
      if (ui.auditEventFilter !== 'todos' && p.eventType !== ui.auditEventFilter) return false;
      if (ui.auditBioFilter === 'aprovado' && !p.biometrics?.approved) return false;
      if (ui.auditBioFilter === 'divergente' && p.biometrics?.approved) return false;
      if (q) {
        const hay = `${p.nsr} ${p.driverName} ${p.plate} ${p.note} ${p.sha256}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

  return `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;flex-wrap:wrap">
      <h2 class="section-heading" style="margin:0">Auditoria de Registros &amp; Biometria 1:1</h2>
      <span class="badge badge-slate">${filtered.length} registro(s)</span>
    </div>

    <div class="card">
      <div class="form-row" style="margin-bottom:10px">
        <select id="audit-driver-filter" class="form-control">
          <option value="todos">Todos os Motoristas</option>
          ${drivers
            .map((d) => `<option value="${d.id}" ${ui.auditDriverFilter === d.id ? 'selected' : ''}>${esc(d.name)}</option>`)
            .join('')}
        </select>
        <select id="audit-event-filter" class="form-control">
          <option value="todos">Todos os Eventos</option>
          ${Object.values(EVENT_TYPES)
            .map((ev) => `<option value="${ev.id}" ${ui.auditEventFilter === ev.id ? 'selected' : ''}>${esc(ev.label)}</option>`)
            .join('')}
        </select>
      </div>
      <div class="form-row">
        <select id="audit-bio-filter" class="form-control">
          <option value="todos" ${ui.auditBioFilter === 'todos' ? 'selected' : ''}>Biometria: Todos</option>
          <option value="aprovado" ${ui.auditBioFilter === 'aprovado' ? 'selected' : ''}>Apenas Match Aprovado</option>
          <option value="divergente" ${ui.auditBioFilter === 'divergente' ? 'selected' : ''}>Apenas Divergentes</option>
        </select>
        <input id="audit-search-input" type="search" class="form-control" placeholder="Buscar NSR, placa, hash, obs..." value="${esc(ui.auditSearch)}" />
      </div>
    </div>

    <div class="card" style="padding:0;overflow:hidden">
      <div class="table-wrap" style="border:none">
        <table class="data-table">
          <thead>
            <tr>
              <th>NSR</th>
              <th>Data / Hora</th>
              <th>Motorista</th>
              <th>Evento</th>
              <th>Placa / KM</th>
              <th>1:1</th>
              <th>SHA-256</th>
              <th>Ação</th>
            </tr>
          </thead>
          <tbody>
            ${
              filtered.length === 0
                ? `<tr><td colspan="8" class="empty-state">Nenhum registro encontrado com os filtros aplicados.</td></tr>`
                : filtered
                    .map((p) => {
                      const ev = EVENT_TYPES[p.eventType] || { short: p.eventType, badgeClass: 'badge-slate' };
                      return `
                        <tr>
                          <td class="mono"><strong>${String(p.nsr).padStart(6, '0')}</strong></td>
                          <td class="mono" style="white-space:nowrap">${fmtDateTime(p.timestamp)}</td>
                          <td>
                            <div style="display:flex;align-items:center;gap:8px">
                              <img src="${p.livePhoto}" alt="" style="width:30px;height:30px;border-radius:7px;object-fit:cover" />
                              <div>
                                <div style="font-weight:700">${esc(p.driverName)}</div>
                                <div class="mono" style="font-size:0.72rem;color:var(--ink-muted)">${maskCPF(p.driverCpf)}</div>
                              </div>
                            </div>
                          </td>
                          <td><span class="badge ${ev.badgeClass}">${esc(ev.short)}</span></td>
                          <td>
                            ${renderMercosulPlateHTML(p.plate, 'sm')}
                            <div class="mono" style="font-size:0.72rem;color:var(--ink-muted);margin-top:2px">${Number(p.odometer).toLocaleString('pt-BR')} km</div>
                          </td>
                          <td>
                            <span class="badge ${p.biometrics?.approved ? 'badge-emerald' : 'badge-crimson'}">
                              ${p.biometrics?.score.toFixed(1)}%
                            </span>
                          </td>
                          <td class="mono" style="font-size:0.72rem;color:var(--ink-muted)">${p.sha256.slice(0, 10)}…</td>
                          <td>
                            <button type="button" class="btn btn-sm btn-outline" data-open-receipt="${p.id}">Comprovante</button>
                          </td>
                        </tr>
                      `;
                    })
                    .join('')
            }
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderFleetAndTeam() {
  const db = getStore();
  const cloud = getCloudSyncStatus();
  const hasDemoAccounts = db.users.some((u) => u.isDemoAccount === true);

  return `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;flex-wrap:wrap">
      <h2 class="section-heading" style="margin:0">Equipe &amp; Frota de Veículos</h2>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button id="btn-open-cloud-card" class="btn btn-sm ${cloud.configured ? 'btn-emerald' : 'btn-outline'}">
          ${ICONS.shield} ${cloud.configured ? 'Nuvem Conectada' : 'Conectar Banco (Nuvem)'}
        </button>
        <button id="btn-new-driver" class="btn btn-sm btn-primary">+ Novo Motorista</button>
        <button id="btn-new-vehicle" class="btn btn-sm btn-accent">+ Novo Veículo</button>
      </div>
    </div>

    <div class="card" style="background:${cloud.configured ? 'var(--emerald-soft)' : 'var(--amber-soft)'};border-color:${cloud.configured ? 'rgba(5,150,105,0.3)' : 'rgba(217,119,6,0.35)'};display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
      <div style="font-size:0.82rem;flex:1;min-width:220px">
        ${
          cloud.configured
            ? `<strong>✓ Banco de Dados na Nuvem (Supabase) Ativo</strong>
               <div style="color:var(--ink-secondary)">Cadastros de motoristas, veículos e batidas de ponto sincronizam automaticamente entre todos os celulares da frota.${cloud.lastSyncAt ? ` Último sync: ${fmtTime(cloud.lastSyncAt)}.` : ''}</div>`
            : `<strong>Modo Local (apenas neste aparelho)</strong>
               <div style="color:var(--ink-secondary)">Conecte seu banco gratuito no <strong>Supabase</strong> para cadastrar motoristas um por vez aqui e sincronizar em tempo real com os celulares deles.</div>`
        }
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${
          hasDemoAccounts
            ? `<button type="button" id="btn-clear-demo-real" class="btn btn-sm btn-outline">Limpar Dados Demo</button>`
            : ''
        }
        <button type="button" id="btn-open-cloud-banner" class="btn btn-sm ${cloud.configured ? 'btn-outline' : 'btn-primary'}">
          ${cloud.configured ? 'Gerenciar Nuvem / Link Frota' : 'Configurar Supabase'}
        </button>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">${ICONS.users} Motoristas e Gestores (${db.users.length})</h3>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Colaborador</th>
              <th>CPF / PIN</th>
              <th>Perfil</th>
              <th>CNH / Unidade</th>
              <th>Biometria Base</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            ${db.users
              .map(
                (u) => `
                <tr>
                  <td>
                    <div style="display:flex;align-items:center;gap:10px">
                      <img src="${u.faceBasePhoto}" alt="${esc(u.name)}" style="width:36px;height:36px;border-radius:9px;object-fit:cover;border:1px solid var(--border)" />
                      <div>
                        <div style="font-weight:700">${esc(u.name)} ${u.isDemoAccount ? '<span class="badge badge-slate" style="font-size:0.64rem;margin-left:4px">Demo</span>' : ''}</div>
                        <div class="mono" style="font-size:0.72rem;color:var(--ink-muted)">${esc(u.matricula)}</div>
                      </div>
                    </div>
                  </td>
                  <td class="mono">
                    <div>${formatCPF(u.cpf)}</div>
                    <div style="font-size:0.72rem;color:var(--ink-muted)">PIN: ${esc(u.pin)}</div>
                  </td>
                  <td>
                    <span class="badge ${u.role === 'gestor' ? 'badge-amber' : 'badge-emerald'}">
                      ${u.role === 'gestor' ? 'Gestor' : 'Motorista'}
                    </span>
                  </td>
                  <td>
                    <div style="font-weight:600">Cat. ${esc(u.cnh || '-')}</div>
                    <div style="font-size:0.74rem;color:var(--ink-muted)">${esc(u.unit)}</div>
                    ${u.role === 'motorista' ? `<div class="mono" style="font-size:0.72rem;color:var(--emerald);font-weight:700">${formatBRL(u.hourlyRate || db.company.antt?.valorHoraPadrao)}/h</div>` : ''}
                  </td>
                  <td>
                    <span class="badge ${u.faceIsDemo ? 'badge-slate' : 'badge-emerald'}">
                      ${u.faceIsDemo ? 'Base Demo' : 'Real Cadastrada'}
                    </span>
                  </td>
                  <td>
                    <div style="display:flex;gap:6px;flex-wrap:wrap">
                      <button type="button" class="btn btn-sm btn-outline" data-enroll-user="${u.id}" title="Cadastrar foto facial">
                        ${ICONS.camera} Face
                      </button>
                      <button type="button" class="btn btn-sm btn-outline" data-edit-user="${u.id}">Editar</button>
                      ${
                        cleanCPF(u.cpf) !== '07385538169'
                          ? `<button type="button" class="btn btn-sm btn-ghost" style="color:var(--crimson)" data-delete-user="${u.id}">Excluir</button>`
                          : ''
                      }
                    </div>
                  </td>
                </tr>
              `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">${ICONS.truck} Veículos com Placa Mercosul (${db.vehicles.length})</h3>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Placa</th>
              <th>Modelo / Categoria</th>
              <th>Ano</th>
              <th>Hodômetro Atual</th>
              <th>Status</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            ${
              db.vehicles.length === 0
                ? `<tr><td colspan="6" class="empty-state">Nenhum veículo cadastrado ainda. Clique em "+ Novo Veículo".</td></tr>`
                : db.vehicles
                    .map(
                      (v) => `
                      <tr>
                        <td>${renderMercosulPlateHTML(v.plate, 'sm')}</td>
                        <td>
                          <div style="font-weight:700">${esc(v.model)}</div>
                          <div style="font-size:0.74rem;color:var(--ink-muted)">${esc(v.type)}</div>
                        </td>
                        <td class="mono">${v.year}</td>
                        <td class="mono"><strong>${Number(v.odometer).toLocaleString('pt-BR')} km</strong></td>
                        <td><span class="badge badge-emerald">${esc(v.status)}</span></td>
                        <td>
                          <div style="display:flex;gap:6px">
                            <button type="button" class="btn btn-sm btn-outline" data-edit-vehicle="${v.id}">Editar</button>
                            <button type="button" class="btn btn-sm btn-ghost" style="color:var(--crimson)" data-delete-vehicle="${v.id}">Excluir</button>
                          </div>
                        </td>
                      </tr>
                    `
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function getFilteredReportPunches() {
  const db = getStore();
  return db.punches.filter((p) => {
    if (ui.reportDriverId !== 'todos' && p.driverId !== ui.reportDriverId) return false;
    const dk = getDateKey(p.timestamp);
    if (ui.reportStartDate && dk < ui.reportStartDate) return false;
    if (ui.reportEndDate && dk > ui.reportEndDate) return false;
    return true;
  });
}

function renderReportsTab() {
  const db = getStore();
  const cfg = normalizeAnttConfig(db.company.antt);
  const drivers = db.users.filter((u) => u.role === 'motorista');
  const report = calculateFleetOvertimeANTT({
    users: db.users,
    punches: db.punches,
    config: cfg,
    driverId: ui.reportDriverId,
    startDate: ui.reportStartDate,
    endDate: ui.reportEndDate,
  });
  const rows = report.allDailyRows;
  const gt = report.grandTotals;

  return `
    <h2 class="section-heading">Relatórios, CSV &amp; Espelho de Ponto PDF (Padrão ANTT)</h2>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">${ICONS.fileText} Parâmetros do Relatório</h3>
      </div>
      <div class="form-group">
        <label class="form-label" for="rep-driver">Motorista</label>
        <select id="rep-driver" class="form-control">
          <option value="todos" ${ui.reportDriverId === 'todos' ? 'selected' : ''}>Todos os Motoristas (Consolidado)</option>
          ${drivers
            .map(
              (d) =>
                `<option value="${d.id}" ${ui.reportDriverId === d.id ? 'selected' : ''}>${esc(d.name)} — ${formatCPF(d.cpf)}</option>`
            )
            .join('')}
        </select>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label" for="rep-start">Data Inicial</label>
          <input id="rep-start" type="date" class="form-control mono" value="${ui.reportStartDate}" />
        </div>
        <div class="form-group">
          <label class="form-label" for="rep-end">Data Final</label>
          <input id="rep-end" type="date" class="form-control mono" value="${ui.reportEndDate}" />
        </div>
      </div>

      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:6px">
        <button id="btn-export-pdf" class="btn btn-primary" style="flex:1">
          ${ICONS.fileText}
          <span>Espelho PDF (c/ HE ANTT)</span>
        </button>
        <button id="btn-export-overtime-csv" class="btn btn-accent" style="flex:1">
          ${ICONS.clock}
          <span>CSV Horas Extras ANTT</span>
        </button>
        <button id="btn-export-csv" class="btn btn-outline" style="flex:1">
          ${ICONS.download}
          <span>CSV Marcações Brutas</span>
        </button>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">
          Prévia do Espelho ANTT (${rows.length} dia(s) • Normais ${formatDuration(gt.normalMs)} • HE ${formatDuration(gt.totalExtraMs)} • ${formatBRL(gt.totalExtraCost)})
        </h3>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Data</th>
              <th>Motorista</th>
              <th>Entrada</th>
              <th>Saída</th>
              <th>Placa</th>
              <th>KM</th>
              <th>Normal</th>
              <th>HE ${cfg.percentualHe1}%</th>
              <th>HE ${cfg.percentualHe2}%</th>
              <th>Espera</th>
            </tr>
          </thead>
          <tbody>
            ${
              rows.length === 0
                ? `<tr><td colspan="10" class="empty-state">Nenhum registro no período selecionado.</td></tr>`
                : rows
                    .map(
                      (r) => `
                      <tr>
                        <td class="mono"><strong>${r.dateBR}</strong></td>
                        <td>${esc(r.driverName.split(' ').slice(0, 2).join(' '))}</td>
                        <td class="mono">${r.entrada}</td>
                        <td class="mono">${r.saida}</td>
                        <td>${renderMercosulPlateHTML(r.plates.split(',')[0]?.trim(), 'sm')}</td>
                        <td class="mono">${r.kmDay}</td>
                        <td class="mono">${formatDuration(r.normalMs)}</td>
                        <td class="mono" style="color:${r.he50Ms > 0 ? 'var(--amber)' : 'var(--ink-muted)'};font-weight:700">${formatDuration(r.he50Ms)}</td>
                        <td class="mono" style="color:${r.he100Ms > 0 ? 'var(--crimson)' : 'var(--ink-muted)'};font-weight:700">${formatDuration(r.he100Ms)}</td>
                        <td class="mono" style="color:${r.esperaMs > 0 ? 'var(--sky)' : 'var(--ink-muted)'};font-weight:700">${formatDuration(r.esperaMs)}</td>
                      </tr>
                    `
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Configuração Biométrica 1:1 &amp; Base Local</h3>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
        <div>
          <strong>Limiar mínimo de aprovação facial 1:1: <span class="mono" id="threshold-display">${db.company.matchThreshold}%</span></strong>
          <div style="font-size:0.78rem;color:var(--ink-muted)">Marcações abaixo deste score são sinalizadas como divergentes no painel.</div>
        </div>
        <input id="threshold-slider" type="range" min="55" max="90" step="1" value="${db.company.matchThreshold}" style="width:180px" />
      </div>
      <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border);display:flex;justify-content:flex-end">
        <button id="btn-reset-demo" class="btn btn-sm btn-outline">Restaurar Base de Demonstração</button>
      </div>
    </div>
  `;
}

function bindManagerEvents() {
  document.getElementById('btn-fleet-goto-overtime')?.addEventListener('click', () => {
    ui.tab = 'horas_extras';
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  document.querySelectorAll('[data-fleet-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.fleetStatusFilter = btn.dataset.fleetFilter;
      render();
    });
  });

  document.querySelectorAll('[data-open-receipt]').forEach((el) => {
    el.addEventListener('click', () => openReceiptModal(el.dataset.openReceipt));
  });

  document.getElementById('btn-fleet-csv-quick')?.addEventListener('click', () => {
    downloadCSV(getStore().punches, 'RotaPonto_Frota');
    showToast('CSV completo da frota baixado!', 'success');
  });

  document.getElementById('btn-fleet-pdf-quick')?.addEventListener('click', async () => {
    const db = getStore();
    await generateTimesheetPDF({
      company: db.company,
      driver: null,
      punches: db.punches,
      periodLabel: `Consolidado ate ${new Date().toLocaleDateString('pt-BR')}`,
    });
    showToast('Espelho de Ponto PDF ANTT gerado!', 'success');
  });

  // ===== Aba Horas Extras ANTT =====
  document.getElementById('antt-driver-filter')?.addEventListener('change', (e) => {
    ui.overtimeDriverId = e.target.value;
    render();
  });
  document.getElementById('antt-start-date')?.addEventListener('change', (e) => {
    ui.reportStartDate = e.target.value;
    render();
  });
  document.getElementById('antt-end-date')?.addEventListener('change', (e) => {
    ui.reportEndDate = e.target.value;
    render();
  });

  document.getElementById('btn-antt-csv')?.addEventListener('click', () => {
    const db = getStore();
    const report = calculateFleetOvertimeANTT({
      users: db.users,
      punches: db.punches,
      config: db.company.antt,
      driverId: ui.overtimeDriverId,
      startDate: ui.reportStartDate,
      endDate: ui.reportEndDate,
    });
    if (report.allDailyRows.length === 0) {
      showToast('Nenhuma jornada no período para exportar.', 'error');
      return;
    }
    downloadOvertimeCSV(report);
    showToast('CSV de Horas Extras ANTT baixado com sucesso!', 'success');
  });

  document.getElementById('btn-antt-pdf')?.addEventListener('click', async () => {
    const db = getStore();
    const driver = ui.overtimeDriverId !== 'todos' ? db.users.find((u) => u.id === ui.overtimeDriverId) : null;
    const punches = db.punches.filter((p) => {
      if (ui.overtimeDriverId !== 'todos' && p.driverId !== ui.overtimeDriverId) return false;
      const dk = getDateKey(p.timestamp);
      if (ui.reportStartDate && dk < ui.reportStartDate) return false;
      if (ui.reportEndDate && dk > ui.reportEndDate) return false;
      return true;
    });
    const periodLabel = `${ui.reportStartDate.split('-').reverse().join('/')} a ${ui.reportEndDate.split('-').reverse().join('/')}`;
    await generateTimesheetPDF({ company: db.company, driver, punches, periodLabel });
    showToast('Espelho de Ponto PDF (c/ Horas Extras ANTT) gerado!', 'success');
  });

  document.querySelectorAll('[data-antt-driver-pdf]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const db = getStore();
      const target = db.users.find((u) => u.id === btn.dataset.anttDriverPdf);
      if (!target) return;
      const punches = db.punches.filter((p) => {
        if (p.driverId !== target.id) return false;
        const dk = getDateKey(p.timestamp);
        if (ui.reportStartDate && dk < ui.reportStartDate) return false;
        if (ui.reportEndDate && dk > ui.reportEndDate) return false;
        return true;
      });
      const periodLabel = `${ui.reportStartDate.split('-').reverse().join('/')} a ${ui.reportEndDate.split('-').reverse().join('/')}`;
      await generateTimesheetPDF({ company: db.company, driver: target, punches, periodLabel });
      showToast(`Espelho PDF ANTT de ${target.name} baixado!`, 'success');
    });
  });

  document.getElementById('antt-config-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const db = getStore();
    const jornadaHoras = Number(document.getElementById('cfg-jornada').value) || 8;
    const cct4h = document.getElementById('cfg-cct').value === 'true';
    const percentualHe1 = Number(document.getElementById('cfg-he1').value) || 50;
    const percentualHe2 = Number(document.getElementById('cfg-he2').value) || 100;
    const percentualEspera = Number(document.getElementById('cfg-espera').value);
    const valorHoraPadrao = Number(document.getElementById('cfg-rate').value) || 18.5;
    const esperaSeparada = document.getElementById('cfg-espera-sep').checked;

    db.company.antt = normalizeAnttConfig({
      ...db.company.antt,
      jornadaPadraoMin: Math.round(jornadaHoras * 60),
      cct4h,
      limiteHeDiarioMin: cct4h ? 240 : 120,
      percentualHe1,
      percentualHe2,
      percentualEspera: Number.isNaN(percentualEspera) ? 30 : percentualEspera,
      valorHoraPadrao,
      esperaSeparada,
    });
    syncCompanySettings();
    showToast('Parâmetros ANTT salvos e horas extras recalculadas!', 'success');
    render();
  });

  // Filtros Auditoria
  document.getElementById('audit-driver-filter')?.addEventListener('change', (e) => {
    ui.auditDriverFilter = e.target.value;
    render();
  });
  document.getElementById('audit-event-filter')?.addEventListener('change', (e) => {
    ui.auditEventFilter = e.target.value;
    render();
  });
  document.getElementById('audit-bio-filter')?.addEventListener('change', (e) => {
    ui.auditBioFilter = e.target.value;
    render();
  });
  document.getElementById('audit-search-input')?.addEventListener('input', (e) => {
    ui.auditSearch = e.target.value;
    render();
  });

  // Cadastros & Nuvem
  document.getElementById('btn-open-cloud-home')?.addEventListener('click', () => openCloudConfigModal());
  document.getElementById('btn-open-cloud-card')?.addEventListener('click', () => openCloudConfigModal());
  document.getElementById('btn-open-cloud-banner')?.addEventListener('click', () => openCloudConfigModal());

  document.getElementById('btn-clear-demo-real')?.addEventListener('click', async () => {
    if (!confirm('Remover os motoristas e batidas de demonstração? Seu acesso Marcos Oliveira (073.855.381-69) e os cadastros reais que você fizer serão mantidos.')) return;
    const res = await clearDemoDataKeepReal();
    if (res.ok) {
      showToast(`Dados demo limpos (${res.removedUsers} perfis e ${res.removedPunches} registros removidos).`, 'success');
      render();
    }
  });

  document.getElementById('btn-new-driver')?.addEventListener('click', () => openNewUserModal(null));
  document.getElementById('btn-new-vehicle')?.addEventListener('click', () => openNewVehicleModal(null));

  document.querySelectorAll('[data-enroll-user]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = getStore().users.find((u) => u.id === btn.dataset.enrollUser);
      if (target) openFaceEnrollModal(target);
    });
  });

  document.querySelectorAll('[data-edit-user]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = getStore().users.find((u) => u.id === btn.dataset.editUser);
      if (target) openNewUserModal(target);
    });
  });

  document.querySelectorAll('[data-delete-user]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = getStore().users.find((u) => u.id === btn.dataset.deleteUser);
      if (!target) return;
      if (!confirm(`Excluir o colaborador "${target.name}" (${formatCPF(target.cpf)})?`)) return;
      const res = deleteUser(target.id);
      if (!res.ok) {
        showToast(res.error, 'error');
        return;
      }
      showToast(`${target.name} excluído.`, 'success');
      render();
    });
  });

  document.querySelectorAll('[data-edit-vehicle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = getStore().vehicles.find((v) => v.id === btn.dataset.editVehicle);
      if (target) openNewVehicleModal(target);
    });
  });

  document.querySelectorAll('[data-delete-vehicle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = getStore().vehicles.find((v) => v.id === btn.dataset.deleteVehicle);
      if (!target) return;
      if (!confirm(`Excluir o veículo ${target.plate} (${target.model})?`)) return;
      const res = deleteVehicle(target.id);
      if (!res.ok) {
        showToast(res.error, 'error');
        return;
      }
      showToast(`Veículo ${target.plate} removido.`, 'success');
      render();
    });
  });

  // Relatórios
  document.getElementById('rep-driver')?.addEventListener('change', (e) => {
    ui.reportDriverId = e.target.value;
    render();
  });
  document.getElementById('rep-start')?.addEventListener('change', (e) => {
    ui.reportStartDate = e.target.value;
    render();
  });
  document.getElementById('rep-end')?.addEventListener('change', (e) => {
    ui.reportEndDate = e.target.value;
    render();
  });

  document.getElementById('btn-export-overtime-csv')?.addEventListener('click', () => {
    const db = getStore();
    const report = calculateFleetOvertimeANTT({
      users: db.users,
      punches: db.punches,
      config: db.company.antt,
      driverId: ui.reportDriverId,
      startDate: ui.reportStartDate,
      endDate: ui.reportEndDate,
    });
    if (report.allDailyRows.length === 0) {
      showToast('Nenhuma jornada no período para exportar.', 'error');
      return;
    }
    downloadOvertimeCSV(report);
    showToast('CSV de Horas Extras ANTT baixado!', 'success');
  });

  document.getElementById('btn-export-csv')?.addEventListener('click', () => {
    const punches = getFilteredReportPunches();
    if (punches.length === 0) {
      showToast('Nenhum registro encontrado no período para exportar.', 'error');
      return;
    }
    downloadCSV(punches, 'RotaPonto_Relatorio');
    showToast(`CSV exportado (${punches.length} registros).`, 'success');
  });

  document.getElementById('btn-export-pdf')?.addEventListener('click', async () => {
    const db = getStore();
    const punches = getFilteredReportPunches();
    const driver = ui.reportDriverId !== 'todos' ? db.users.find((u) => u.id === ui.reportDriverId) : null;
    const periodLabel = `${ui.reportStartDate.split('-').reverse().join('/')} a ${ui.reportEndDate.split('-').reverse().join('/')}`;
    await generateTimesheetPDF({ company: db.company, driver, punches, periodLabel });
    showToast('Espelho de Ponto PDF ANTT baixado com sucesso!', 'success');
  });

  document.getElementById('threshold-slider')?.addEventListener('input', (e) => {
    const val = Number(e.target.value);
    const db = getStore();
    db.company.matchThreshold = val;
    syncCompanySettings();
    const disp = document.getElementById('threshold-display');
    if (disp) disp.textContent = `${val}%`;
  });

  document.getElementById('btn-reset-demo')?.addEventListener('click', async () => {
    if (!confirm('Deseja restaurar os dados de demonstração originais do Mahnic RotaPonto v2?')) return;
    await resetDemoData();
    ui.user = getStore().users.find((u) => cleanCPF(u.cpf) === '07385538169') || getStore().users.find((u) => u.role === 'gestor') || null;
    if (ui.user) setSessionUser(ui.user.id);
    showToast('Base de demonstração restaurada!', 'success');
    render();
  });
}

// ==========================================================================
// MODAIS: CÂMERA 1:1, CADASTRO FACIAL, COMPROVANTE SHA-256, CRUD
// ==========================================================================

function openModal(html) {
  stopActiveCamera();
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-sheet" role="dialog" aria-modal="true">${html}</div>`;
  root.classList.remove('hidden');
  root.setAttribute('aria-hidden', 'false');

  root.onclick = (e) => {
    if (e.target === root) closeModal();
  };
  root.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', closeModal);
  });
}

function closeModal() {
  stopActiveCamera();
  const root = document.getElementById('modal-root');
  root.classList.add('hidden');
  root.setAttribute('aria-hidden', 'true');
  root.innerHTML = '';
}

function stopActiveCamera() {
  if (ui.qualityTimer) {
    clearInterval(ui.qualityTimer);
    ui.qualityTimer = null;
  }
  if (ui.activeCamera) {
    ui.activeCamera.stop();
    ui.activeCamera = null;
  }
}

/**
 * Modal de Ponto Facial 1:1 com Câmera Frontal + Comparação ao Vivo + Assinatura SHA-256
 */
async function openFacialPunchModal(ctx) {
  const db = getStore();
  const ev = EVENT_TYPES[ctx.eventType];
  const threshold = db.company.matchThreshold || 72;

  let captureResult = null;
  let matchResult = null;
  let currentGps = ui.gps;

  openModal(`
    <div class="modal-header">
      <div>
        <h3 class="modal-title">${esc(ev.label)}</h3>
        <div style="font-size:0.76rem;color:var(--ink-muted)">
          Verificação Biométrica Facial 1:1 • ${esc(ctx.customPlate)} • ${Number(ctx.odometer).toLocaleString('pt-BR')} km
        </div>
      </div>
      <button type="button" class="modal-close" data-close-modal aria-label="Fechar">&times;</button>
    </div>

    <div class="modal-body" id="punch-modal-body">
      <div class="camera-stage" id="camera-stage">
        <video id="front-cam-video" class="camera-video" autoplay playsinline muted></video>
        <div class="camera-oval-overlay">
          <div id="oval-ring" class="camera-oval-ring"></div>
        </div>
        <div id="cam-status-bar" class="camera-status-bar">Ativando câmera frontal...</div>
      </div>

      <div id="cam-fallback-box" class="hidden" style="text-align:center;margin-bottom:12px">
        <div class="form-error" id="cam-error-msg" style="margin-bottom:10px"></div>
        <button type="button" id="btn-sim-capture" class="btn btn-accent btn-block">
          Usar Captura Simulada 1:1 (Teste sem Webcam)
        </button>
      </div>

      <div id="compare-preview-stage" class="hidden"></div>

      <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 11px;background:var(--bg);border:1px solid var(--border);border-radius:10px;font-size:0.78rem">
        <span><strong>GPS:</strong> <span id="modal-gps-label">${esc(currentGps ? currentGps.label : 'Obtendo coordenadas...')}</span></span>
        <span class="mono" id="modal-gps-coords">${currentGps ? formatCoords(currentGps) : '--'}</span>
      </div>
    </div>

    <div class="modal-footer" id="punch-modal-footer">
      <button type="button" class="btn btn-outline" data-close-modal>Cancelar</button>
      <button type="button" id="btn-capture-1to1" class="btn btn-primary" style="flex:1" disabled>
        ${ICONS.camera}
        <span>Capturar e Comparar 1:1</span>
      </button>
    </div>
  `);

  // Atualiza GPS em paralelo enquanto o motorista posiciona o rosto
  acquireGPS({ timeout: 7000 }).then((g) => {
    currentGps = g;
    ui.gps = g;
    const lbl = document.getElementById('modal-gps-label');
    const crd = document.getElementById('modal-gps-coords');
    if (lbl) lbl.textContent = g.label;
    if (crd) crd.textContent = formatCoords(g);
  });

  const videoEl = document.getElementById('front-cam-video');
  const statusBar = document.getElementById('cam-status-bar');
  const ovalRing = document.getElementById('oval-ring');
  const captureBtn = document.getElementById('btn-capture-1to1');
  const fallbackBox = document.getElementById('cam-fallback-box');
  const errMsg = document.getElementById('cam-error-msg');

  const startCam = async () => {
    ui.activeCamera = new FrontCameraController(videoEl);
    try {
      await ui.activeCamera.start();
      captureBtn.disabled = false;
      ui.qualityTimer = setInterval(() => {
        if (!ui.activeCamera) return;
        const q = ui.activeCamera.inspectQuality();
        if (statusBar) statusBar.textContent = q.message;
        if (ovalRing) ovalRing.classList.toggle('ready', q.ok);
      }, 350);
    } catch (err) {
      if (statusBar) statusBar.textContent = 'Câmera frontal indisponível';
      if (errMsg) errMsg.textContent = err.message || 'Permissão de câmera negada ou dispositivo sem câmera frontal.';
      fallbackBox?.classList.remove('hidden');
    }
  };

  const showComparisonStage = (cap) => {
    stopActiveCamera();
    captureResult = cap;
    matchResult = compareFaceDescriptors(ctx.driver.faceDescriptor, cap.descriptor, threshold);

    document.getElementById('camera-stage')?.classList.add('hidden');
    fallbackBox?.classList.add('hidden');

    const preview = document.getElementById('compare-preview-stage');
    preview.classList.remove('hidden');
    preview.innerHTML = `
      <div class="face-compare-grid">
        <div class="face-compare-card">
          <img src="${ctx.driver.faceBasePhoto}" alt="Foto Base" />
          <div class="face-compare-caption">Foto Base (Cadastro)</div>
        </div>
        <div class="face-compare-card">
          <img src="${cap.dataUrl}" alt="Captura Atual" />
          <div class="face-compare-caption">Captura Atual (Ao Vivo)</div>
        </div>
      </div>

      <div class="match-score-bar ${matchResult.approved ? 'approved' : 'divergent'}">
        <div style="display:flex;align-items:center;justify-content:space-between;font-weight:800;font-size:0.88rem">
          <span>${matchResult.approved ? '✓' : '⚠'} ${esc(matchResult.label)}</span>
          <span class="mono">Limiar: ${threshold}%</span>
        </div>
        <div class="score-track">
          <div class="score-fill" style="width:${Math.min(100, matchResult.score)}%"></div>
        </div>
        ${
          matchResult.metrics
            ? `<div style="font-size:0.72rem;opacity:0.9">Estrutura: ${matchResult.metrics.estrutura}% • Geometria Facial: ${matchResult.metrics.geometria}% • Tonalidade: ${matchResult.metrics.tonalidade}%</div>`
            : ''
        }
      </div>
    `;

    const footer = document.getElementById('punch-modal-footer');
    footer.innerHTML = `
      <button type="button" id="btn-retake-photo" class="btn btn-outline">Refazer Foto</button>
      <button type="button" id="btn-confirm-punch" class="btn ${matchResult.approved ? 'btn-emerald' : 'btn-accent'}" style="flex:1">
        ${ICONS.shield}
        <span>${matchResult.approved ? 'Confirmar & Assinar SHA-256' : 'Registrar com Alerta 1:1'}</span>
      </button>
    `;

    document.getElementById('btn-retake-photo')?.addEventListener('click', () => {
      openFacialPunchModal(ctx);
    });

    document.getElementById('btn-confirm-punch')?.addEventListener('click', async () => {
      const confirmBtn = document.getElementById('btn-confirm-punch');
      confirmBtn.disabled = true;
      confirmBtn.textContent = 'Assinando SHA-256...';

      const gpsFinal = currentGps || (await acquireGPS({ timeout: 3000 }));
      const saved = await addPunch({
        driver: ctx.driver,
        eventType: ctx.eventType,
        vehicleId: ctx.vehicleId,
        customPlate: ctx.customPlate,
        odometer: ctx.odometer,
        gps: gpsFinal,
        note: ctx.note,
        livePhoto: captureResult.dataUrl,
        biometrics: {
          score: matchResult.score,
          threshold: matchResult.threshold,
          status: matchResult.status,
          approved: matchResult.approved,
          source: captureResult.source,
          metrics: matchResult.metrics,
        },
      });

      ui.noteInput = '';
      closeModal();
      render();
      showToast(`${ev.label} registrado! NSR ${String(saved.nsr).padStart(6, '0')}`, 'success');
      openReceiptModal(saved.id);
    });
  };

  captureBtn?.addEventListener('click', () => {
    try {
      const cap = ui.activeCamera.capture();
      showComparisonStage(cap);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('btn-sim-capture')?.addEventListener('click', () => {
    const cap = generateSyntheticPortrait(ctx.driver.cpf + ctx.driver.name, ctx.driver.name, {
      isLiveCapture: true,
      variant: Math.floor(Math.random() * 10),
    });
    showComparisonStage(cap);
  });

  await startCam();
}

/**
 * Modal de Cadastro / Atualização de Foto Base Biométrica (Câmera Frontal)
 */
async function openFaceEnrollModal(targetUser) {
  openModal(`
    <div class="modal-header">
      <div>
        <h3 class="modal-title">Cadastro Facial Base (1:1)</h3>
        <div style="font-size:0.78rem;color:var(--ink-muted)">${esc(targetUser.name)} • ${formatCPF(targetUser.cpf)}</div>
      </div>
      <button type="button" class="modal-close" data-close-modal aria-label="Fechar">&times;</button>
    </div>
    <div class="modal-body">
      <div class="camera-stage">
        <video id="enroll-cam-video" class="camera-video" autoplay playsinline muted></video>
        <div class="camera-oval-overlay">
          <div id="enroll-oval" class="camera-oval-ring"></div>
        </div>
        <div id="enroll-status" class="camera-status-bar">Ativando câmera frontal...</div>
      </div>
      <div id="enroll-err" class="form-error hidden"></div>
      <p style="font-size:0.8rem;color:var(--ink-secondary);text-align:center;margin:0">
        Olhe diretamente para a câmera frontal em local iluminado. Esta foto será a referência 1:1 para os próximos pontos.
      </p>
    </div>
    <div class="modal-footer">
      <button type="button" class="btn btn-outline" data-close-modal>Cancelar</button>
      <button type="button" id="btn-save-face-base" class="btn btn-emerald" style="flex:1" disabled>
        ${ICONS.camera}
        <span>Salvar Foto Base</span>
      </button>
    </div>
  `);

  const videoEl = document.getElementById('enroll-cam-video');
  const statusEl = document.getElementById('enroll-status');
  const ovalEl = document.getElementById('enroll-oval');
  const errEl = document.getElementById('enroll-err');
  const saveBtn = document.getElementById('btn-save-face-base');

  ui.activeCamera = new FrontCameraController(videoEl);
  try {
    await ui.activeCamera.start();
    saveBtn.disabled = false;
    ui.qualityTimer = setInterval(() => {
      if (!ui.activeCamera) return;
      const q = ui.activeCamera.inspectQuality();
      if (statusEl) statusEl.textContent = q.message;
      if (ovalEl) ovalEl.classList.toggle('ready', q.ok);
    }, 350);
  } catch (err) {
    if (statusEl) statusEl.textContent = 'Câmera indisponível';
    if (errEl) {
      errEl.textContent = err.message || 'Não foi possível acessar a câmera frontal neste dispositivo.';
      errEl.classList.remove('hidden');
    }
  }

  saveBtn?.addEventListener('click', () => {
    try {
      const cap = ui.activeCamera.capture();
      updateUserFaceBase(targetUser.id, cap.dataUrl, cap.descriptor);
      closeModal();
      showToast(`Foto base biométrica de ${targetUser.name} atualizada!`, 'success');
      render();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

/**
 * Modal de Comprovante de Ponto Digital (Comparação Facial Lado a Lado + SHA-256)
 */
function openReceiptModal(punchId) {
  const db = getStore();
  const p = db.punches.find((item) => item.id === punchId);
  if (!p) return;

  const ev = EVENT_TYPES[p.eventType] || { label: p.eventType, badgeClass: 'badge-slate' };
  const mapsUrl = p.gps ? getGoogleMapsUrl(p.gps.lat, p.gps.lng) : null;
  const approved = p.biometrics?.approved;

  openModal(`
    <div class="modal-header">
      <div>
        <h3 class="modal-title">Comprovante de Ponto Digital</h3>
        <div class="mono" style="font-size:0.76rem;color:var(--ink-muted)">NSR ${String(p.nsr).padStart(6, '0')} • REP-P / Lei 13.103</div>
      </div>
      <button type="button" class="modal-close" data-close-modal aria-label="Fechar">&times;</button>
    </div>

    <div class="modal-body">
      <div class="receipt-banner">
        <div>
          <div style="font-size:0.7rem;text-transform:uppercase;letter-spacing:0.06em;color:#FCD34D;font-weight:800">RotaPonto v2</div>
          <div style="font-size:1.05rem;font-weight:800;margin-top:2px">${esc(ev.label)}</div>
          <div class="mono" style="font-size:0.8rem;color:#CBD5E1;margin-top:2px">${fmtDateTime(p.timestamp)}</div>
        </div>
        ${renderMercosulPlateHTML(p.plate, 'md')}
      </div>

      <div class="face-compare-grid">
        <div class="face-compare-card">
          <img src="${p.basePhoto}" alt="Foto Base Cadastro" />
          <div class="face-compare-caption">Foto Base (Cadastro)</div>
        </div>
        <div class="face-compare-card">
          <img src="${p.livePhoto}" alt="Captura do Ponto" />
          <div class="face-compare-caption">Captura do Ponto (1:1)</div>
        </div>
      </div>

      <div class="match-score-bar ${approved ? 'approved' : 'divergent'}">
        <div style="display:flex;align-items:center;justify-content:space-between;font-weight:800;font-size:0.86rem">
          <span>${approved ? '✓ Biometria 1:1 Aprovada' : '⚠ Divergência Facial'}</span>
          <span class="mono">${p.biometrics ? p.biometrics.score.toFixed(1) : '0.0'}% (mín. ${p.biometrics?.threshold || 72}%)</span>
        </div>
        <div class="score-track">
          <div class="score-fill" style="width:${Math.min(100, p.biometrics?.score || 0)}%"></div>
        </div>
      </div>

      <div class="receipt-kv-grid">
        <div class="receipt-kv">
          <div class="receipt-kv-label">Motorista</div>
          <div class="receipt-kv-val">${esc(p.driverName)}</div>
        </div>
        <div class="receipt-kv">
          <div class="receipt-kv-label">CPF / Matrícula</div>
          <div class="receipt-kv-val mono">${formatCPF(p.driverCpf)} (${esc(p.driverMatricula)})</div>
        </div>
        <div class="receipt-kv">
          <div class="receipt-kv-label">Veículo / Hodômetro</div>
          <div class="receipt-kv-val">${esc(p.vehicleModel)} • <span class="mono">${Number(p.odometer).toLocaleString('pt-BR')} km</span></div>
        </div>
        <div class="receipt-kv">
          <div class="receipt-kv-label">GPS / Precisão</div>
          <div class="receipt-kv-val mono" style="font-size:0.78rem">
            ${p.gps ? `${formatCoords(p.gps)} (±${p.gps.accuracy}m)` : 'Indisponível'}
            ${mapsUrl ? `<div><a href="${mapsUrl}" target="_blank" rel="noopener" style="color:var(--sky);font-family:var(--font-sans)">Abrir no Google Maps ↗</a></div>` : ''}
          </div>
        </div>
      </div>

      ${
        p.note
          ? `<div class="receipt-kv" style="margin-bottom:12px"><div class="receipt-kv-label">Observação / Cliente / NF</div><div class="receipt-kv-val">${esc(p.note)}</div></div>`
          : ''
      }

      <div class="sha-box">
        <div class="sha-box-header">
          <span>Assinatura Criptográfica SHA-256</span>
          <button type="button" id="btn-copy-sha" class="btn btn-sm btn-ghost" style="min-height:26px;padding:0 8px;font-size:0.72rem">Copiar Hash</button>
        </div>
        <div class="sha-code">${p.sha256}</div>
        <div style="font-size:0.68rem;color:var(--ink-muted);margin-top:6px" class="mono">
          Hash anterior na cadeia: ${p.prevHash.slice(0, 24)}${p.prevHash.length > 24 ? '…' : ''}
        </div>
        <div id="sha-verify-result" style="margin-top:8px"></div>
      </div>
    </div>

    <div class="modal-footer" style="flex-wrap:wrap">
      <button type="button" id="btn-verify-sha" class="btn btn-outline" style="flex:1">
        ${ICONS.shield}
        <span>Verificar SHA-256</span>
      </button>
      <button type="button" id="btn-download-receipt-png" class="btn btn-primary" style="flex:1">
        ${ICONS.download}
        <span>Baixar Comprovante PNG</span>
      </button>
    </div>
  `);

  document.getElementById('btn-copy-sha')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(p.sha256);
      showToast('Hash SHA-256 copiado para a área de transferência!', 'success');
    } catch {
      showToast('Selecione e copie o hash manualmente.', 'info');
    }
  });

  document.getElementById('btn-verify-sha')?.addEventListener('click', async () => {
    const res = await verifyRecordIntegrity(p);
    const out = document.getElementById('sha-verify-result');
    if (out) {
      out.innerHTML = res.valid
        ? `<div class="badge badge-emerald" style="width:100%;justify-content:center;padding:6px">✓ Integridade SHA-256 Verificada — Registro íntegro e sem alterações</div>`
        : `<div class="badge badge-crimson" style="width:100%;justify-content:center;padding:6px">⚠ Divergência detectada no recálculo do SHA-256</div>`;
    }
  });

  document.getElementById('btn-download-receipt-png')?.addEventListener('click', () => {
    exportReceiptCardPNG(p, db.company);
  });
}

/**
 * Renderiza o Comprovante 1:1 + SHA-256 em imagem PNG pronta para compartilhar no WhatsApp/RH
 */
async function exportReceiptCardPNG(p, company) {
  const loadImage = (src) =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });

  const [baseImg, liveImg, logoImg] = await Promise.all([
    loadImage(p.basePhoto),
    loadImage(p.livePhoto),
    loadImage('./assets/mahnic-logo.png'),
  ]);
  const W = 720;
  const H = 860;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  // Fundo branco
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  // Cabeçalho Verde Mahnic
  ctx.fillStyle = '#005A2B';
  ctx.fillRect(0, 0, W, 112);
  ctx.fillStyle = '#D97706';
  ctx.fillRect(0, 112, W, 6);

  if (logoImg) {
    ctx.drawImage(logoImg, W - 114, 16, 82, 82);
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('Mahnic • Comprovante de Ponto', 32, 48);
  ctx.fillStyle = '#D1FAE5';
  ctx.font = '16px sans-serif';
  ctx.fillText(`${company.name} • CNPJ ${company.cnpj}`, 32, 76);
  ctx.fillStyle = '#FCD34D';
  ctx.font = 'bold 16px monospace';
  ctx.fillText(`NSR ${String(p.nsr).padStart(6, '0')}  |  ${fmtDateTime(p.timestamp)}`, 32, 100);

  // Evento + Placa
  const ev = EVENT_TYPES[p.eventType] || { label: p.eventType };
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText(ev.label, 32, 160);
  ctx.fillStyle = '#003399';
  ctx.fillRect(520, 134, 168, 42);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 22px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(p.plate || '---', 604, 163);
  ctx.textAlign = 'left';

  // Fotos lado a lado
  const photoY = 190;
  const photoS = 296;
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  if (baseImg) ctx.drawImage(baseImg, 32, photoY, photoS, photoS);
  ctx.strokeRect(32, photoY, photoS, photoS);
  if (liveImg) ctx.drawImage(liveImg, 392, photoY, photoS, photoS);
  ctx.strokeRect(392, photoY, photoS, photoS);

  ctx.fillStyle = '#475569';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('FOTO BASE (CADASTRO)', 32, photoY + photoS + 24);
  ctx.fillText('CAPTURA DO PONTO (AO VIVO 1:1)', 392, photoY + photoS + 24);

  // Faixa de score
  const approved = p.biometrics?.approved;
  ctx.fillStyle = approved ? '#ECFDF5' : '#FEF2F2';
  ctx.fillRect(32, 530, W - 64, 46);
  ctx.fillStyle = approved ? '#059669' : '#DC2626';
  ctx.font = 'bold 19px sans-serif';
  ctx.fillText(
    `${approved ? 'BIOMETRIA 1:1 APROVADA' : 'DIVERGENCIA BIOMETRICA'} — Similaridade: ${p.biometrics?.score.toFixed(1)}%`,
    48,
    560
  );

  // Metadados
  ctx.fillStyle = '#0F172A';
  ctx.font = '17px sans-serif';
  let y = 612;
  const lines = [
    `Motorista: ${p.driverName} (${p.driverMatricula})`,
    `CPF: ${formatCPF(p.driverCpf)}`,
    `Veiculo: ${p.vehicleModel} • Placa: ${p.plate} • Hodometro: ${Number(p.odometer).toLocaleString('pt-BR')} km`,
    `GPS: ${p.gps ? `${formatCoords(p.gps)} (±${p.gps.accuracy}m)` : 'Indisponivel'}`,
    p.note ? `Obs: ${p.note}` : null,
  ].filter(Boolean);

  for (const line of lines) {
    ctx.fillText(line, 32, y);
    y += 28;
  }

  // Caixa SHA-256
  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(32, 748, W - 64, 82);
  ctx.strokeStyle = '#94A3B8';
  ctx.strokeRect(32, 748, W - 64, 82);
  ctx.fillStyle = '#0F2942';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('ASSINATURA CRIPTOGRAFICA SHA-256 (CADEIA DE INTEGRIDADE):', 44, 772);
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 14px monospace';
  ctx.fillText(p.sha256.slice(0, 32), 44, 796);
  ctx.fillText(p.sha256.slice(32), 44, 816);

  c.toBlob((blob) => {
    if (!blob) return;
    triggerBlobDownload(blob, `Comprovante_RotaPonto_NSR${String(p.nsr).padStart(6, '0')}.png`);
    showToast('Comprovante PNG baixado!', 'success');
  }, 'image/png');
}

/**
 * Modal CRUD: Cadastrar ou Editar Colaborador (Motorista / Gestor)
 */
function openNewUserModal(existing = null) {
  const isEdit = Boolean(existing);
  const defaultRate = existing?.hourlyRate || getStore().company.antt?.valorHoraPadrao || 18.5;

  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${isEdit ? 'Editar Colaborador' : 'Cadastrar Novo Motorista / Gestor'}</h3>
      <button type="button" class="modal-close" data-close-modal aria-label="Fechar">&times;</button>
    </div>
    <form id="new-user-form">
      <div class="modal-body">
        <div id="new-user-err" class="form-error hidden"></div>
        <div class="form-group">
          <label class="form-label" for="nu-name">Nome Completo</label>
          <input id="nu-name" type="text" class="form-control" required placeholder="Ex: Ricardo Almeida Souza" value="${esc(existing?.name || '')}" />
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="nu-cpf">CPF</label>
            <input id="nu-cpf" type="text" inputmode="numeric" class="form-control mono" maxlength="14" required placeholder="000.000.000-00" value="${existing ? formatCPF(existing.cpf) : ''}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="nu-pin">PIN (4–6 dígitos)</label>
            <input id="nu-pin" type="text" inputmode="numeric" class="form-control mono" maxlength="6" required placeholder="Ex: 4567" value="${esc(existing?.pin || '')}" />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="nu-role">Perfil de Acesso</label>
            <select id="nu-role" class="form-control">
              <option value="motorista" ${!existing || existing.role === 'motorista' ? 'selected' : ''}>Motorista</option>
              <option value="gestor" ${existing?.role === 'gestor' ? 'selected' : ''}>Gestor de Frota</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="nu-cnh">Categoria CNH</label>
            <input id="nu-cnh" type="text" class="form-control" maxlength="3" value="${esc(existing?.cnh || 'E')}" />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="nu-mat">Matrícula</label>
            <input id="nu-mat" type="text" class="form-control mono" placeholder="MOT-201" value="${esc(existing?.matricula || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="nu-rate">Valor-Hora (R$)</label>
            <input id="nu-rate" type="number" step="0.50" min="1" class="form-control mono" value="${Number(defaultRate).toFixed(2)}" />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label" for="nu-unit">Unidade / Filial Mahnic</label>
          <input id="nu-unit" type="text" class="form-control" placeholder="Matriz Mahnic — Aparecida de Goiânia/GO" value="${esc(existing?.unit || 'Matriz Mahnic — Aparecida de Goiânia/GO')}" />
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-outline" data-close-modal>Cancelar</button>
        <button type="submit" class="btn btn-primary" style="flex:1">${isEdit ? 'Salvar Alterações' : 'Salvar Colaborador'}</button>
      </div>
    </form>
  `);

  const cpfEl = document.getElementById('nu-cpf');
  cpfEl?.addEventListener('input', (e) => {
    e.target.value = formatCPF(e.target.value);
  });

  document.getElementById('new-user-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const errEl = document.getElementById('new-user-err');
    const cpf = cleanCPF(cpfEl.value);
    const pin = document.getElementById('nu-pin').value.replace(/\D/g, '');
    if (!isValidCPF(cpf)) {
      errEl.textContent = 'CPF inválido. Informe um CPF com dígitos verificadores válidos.';
      errEl.classList.remove('hidden');
      return;
    }
    if (pin.length < 4) {
      errEl.textContent = 'O PIN precisa ter entre 4 e 6 dígitos numéricos.';
      errEl.classList.remove('hidden');
      return;
    }

    const res = upsertUser({
      id: existing?.id || null,
      name: document.getElementById('nu-name').value,
      cpf,
      pin,
      role: document.getElementById('nu-role').value,
      cnh: document.getElementById('nu-cnh').value,
      matricula: document.getElementById('nu-mat').value,
      hourlyRate: Number(document.getElementById('nu-rate').value) || 18.5,
      unit: document.getElementById('nu-unit').value,
      phone: existing?.phone || '',
    });

    if (!res.ok) {
      errEl.textContent = res.error;
      errEl.classList.remove('hidden');
      return;
    }
    closeModal();
    showToast(
      `${res.user.name} ${isEdit ? 'atualizado' : 'cadastrado'} com sucesso${isCloudConfigured() ? ' e sincronizado na nuvem' : ''}!`,
      'success'
    );
    render();
  });
}

/**
 * Modal CRUD: Cadastrar ou Editar Veículo (Placa Mercosul + Hodômetro)
 */
function openNewVehicleModal(existing = null) {
  const isEdit = Boolean(existing);
  const vehTypes = ['Carreta Pesada', 'Bitrem', 'Truck / Toco', 'Baú 3/4', 'Frigorífico', 'Furgão Urbano'];

  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">${isEdit ? 'Editar Veículo da Frota' : 'Cadastrar Veículo da Frota'}</h3>
      <button type="button" class="modal-close" data-close-modal aria-label="Fechar">&times;</button>
    </div>
    <form id="new-vehicle-form">
      <div class="modal-body">
        <div id="new-veh-err" class="form-error hidden"></div>
        <div style="display:flex;justify-content:center;margin-bottom:14px" id="nv-plate-preview">
          ${renderMercosulPlateHTML(existing?.plate || 'BRA2E19', 'lg')}
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="nv-plate">Placa Mercosul</label>
            <input id="nv-plate" type="text" class="form-control mono" maxlength="7" required placeholder="EX: BRA2E19" value="${esc(existing?.plate || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="nv-odo">Hodômetro (km)</label>
            <input id="nv-odo" type="number" inputmode="numeric" class="form-control mono" min="0" required placeholder="Ex: 52400" value="${existing ? existing.odometer : ''}" />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label" for="nv-model">Modelo / Marca</label>
          <input id="nv-model" type="text" class="form-control" required placeholder="Ex: DAF XF 530 / Volvo FH 540" value="${esc(existing?.model || '')}" />
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="nv-type">Categoria</label>
            <select id="nv-type" class="form-control">
              ${vehTypes
                .map((t) => `<option value="${t}" ${existing?.type === t ? 'selected' : ''}>${t}</option>`)
                .join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="nv-year">Ano</label>
            <input id="nv-year" type="number" class="form-control mono" value="${existing?.year || 2025}" min="1995" max="2030" />
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-outline" data-close-modal>Cancelar</button>
        <button type="submit" class="btn btn-accent" style="flex:1">${isEdit ? 'Salvar Alterações' : 'Salvar Veículo'}</button>
      </div>
    </form>
  `);

  const plateEl = document.getElementById('nv-plate');
  plateEl?.addEventListener('input', (e) => {
    const clean = normalizePlate(e.target.value);
    e.target.value = clean;
    const prev = document.getElementById('nv-plate-preview');
    if (prev) prev.innerHTML = renderMercosulPlateHTML(clean || 'BRA2E19', 'lg');
  });

  document.getElementById('new-vehicle-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const errEl = document.getElementById('new-veh-err');
    const check = validatePlate(plateEl.value);
    if (!check.valid) {
      errEl.textContent = 'Placa inválida. Use o padrão Mercosul (ABC1D23) ou padrão anterior (ABC1234).';
      errEl.classList.remove('hidden');
      return;
    }

    const res = upsertVehicle({
      id: existing?.id || null,
      plate: check.raw,
      model: document.getElementById('nv-model').value,
      type: document.getElementById('nv-type').value,
      year: document.getElementById('nv-year').value,
      odometer: document.getElementById('nv-odo').value,
    });

    if (!res.ok) {
      errEl.textContent = res.error;
      errEl.classList.remove('hidden');
      return;
    }
    closeModal();
    showToast(
      `Veículo ${res.vehicle.plate} ${isEdit ? 'atualizado' : 'adicionado'}${isCloudConfigured() ? ' e sincronizado na nuvem' : ''}!`,
      'success'
    );
    render();
  });
}

/**
 * Modal de Configuração do Banco de Dados na Nuvem (Supabase PostgreSQL)
 */
function openCloudConfigModal() {
  const cfg = getCloudConfig();
  const status = getCloudSyncStatus();

  openModal(`
    <div class="modal-header">
      <div>
        <h3 class="modal-title">Banco de Dados na Nuvem (Supabase)</h3>
        <div style="font-size:0.76rem;color:var(--ink-muted)">Sincronização em tempo real entre Gestor e Motoristas</div>
      </div>
      <button type="button" class="modal-close" data-close-modal aria-label="Fechar">&times;</button>
    </div>

    <div class="modal-body">
      <div class="card" style="background:${status.configured ? 'var(--emerald-soft)' : 'var(--bg)'};margin-bottom:14px;padding:12px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <strong style="color:${status.configured ? 'var(--emerald)' : 'var(--ink)'}">
            ${status.configured ? '● Conectado ao Supabase' : '○ Modo Local (sem nuvem)'}
          </strong>
          ${
            status.pendingCount > 0
              ? `<span class="badge badge-amber">${status.pendingCount} pendente(s) na fila offline</span>`
              : ''
          }
        </div>
        ${
          status.lastSyncAt
            ? `<div style="font-size:0.76rem;color:var(--ink-secondary);margin-top:4px">Última sincronização: ${fmtDateTime(status.lastSyncAt)}</div>`
            : ''
        }
        ${
          status.error
            ? `<div style="font-size:0.76rem;color:var(--crimson);margin-top:4px">Aviso: ${esc(status.error)}</div>`
            : ''
        }
      </div>

      <div style="font-size:0.8rem;color:var(--ink-secondary);background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:11px 12px;margin-bottom:14px">
        <strong>Configuração rápida em 3 passos (100% gratuito):</strong>
        <ol style="margin:6px 0 8px 18px;padding:0;display:flex;flex-direction:column;gap:4px">
          <li>Crie um projeto gratuito em <a href="https://supabase.com" target="_blank" rel="noopener" style="color:var(--brand);font-weight:700">supabase.com</a>.</li>
          <li>Abra <strong>SQL Editor → New query</strong>, cole o SQL abaixo e clique em <strong>Run</strong>.</li>
          <li>Em <strong>Project Settings → API</strong>, copie a <strong>Project URL</strong> e a <strong>anon public key</strong> abaixo.</li>
        </ol>
        <button type="button" id="btn-copy-sql" class="btn btn-sm btn-outline btn-block">
          ${ICONS.fileText} Copiar SQL das Tabelas (Supabase)
        </button>
      </div>

      <form id="cloud-config-form">
        <div id="cloud-err" class="form-error hidden"></div>
        <div class="form-group">
          <label class="form-label" for="sb-url">SUPABASE_URL (Project URL)</label>
          <input id="sb-url" type="url" class="form-control mono" placeholder="https://xxxxxxxxxxxx.supabase.co" value="${esc(cfg?.url || '')}" required />
        </div>
        <div class="form-group">
          <label class="form-label" for="sb-key">SUPABASE_PUBLISHABLE_KEY (ou Anon Key)</label>
          <textarea id="sb-key" rows="3" class="form-control mono" style="font-size:0.76rem;min-height:74px" placeholder="sb_publishable_... ou eyJhbGciOiJIUzI1NiIsInR5cCI6..." required>${esc(cfg?.anonKey || '')}</textarea>
        </div>
        <button type="submit" id="btn-test-connect-cloud" class="btn btn-primary btn-block">
          ${ICONS.shield} Testar e Conectar Banco na Nuvem
        </button>
      </form>

      ${
        status.configured
          ? `
            <div style="margin-top:16px;padding-top:14px;border-top:1px dashed var(--border-strong);display:flex;flex-direction:column;gap:8px">
              <strong style="font-size:0.82rem">Ações da Frota Conectada</strong>
              <button type="button" id="btn-cloud-copy-fleet-link" class="btn btn-sm btn-accent btn-block">
                Copiar Link de Acesso para Celular do Motorista (WhatsApp)
              </button>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <button type="button" id="btn-cloud-sync-modal" class="btn btn-sm btn-outline" style="flex:1">Sincronizar Agora</button>
                <button type="button" id="btn-cloud-upload-local" class="btn btn-sm btn-outline" style="flex:1">Enviar Base Local → Nuvem</button>
              </div>
              <button type="button" id="btn-cloud-disconnect" class="btn btn-sm btn-ghost" style="color:var(--crimson)">
                Desconectar Nuvem (voltar para modo local)
              </button>
            </div>
          `
          : ''
      }
    </div>
  `);

  document.getElementById('btn-copy-sql')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SCHEMA_SQL);
      showToast('SQL das tabelas copiado! Cole no SQL Editor do Supabase e clique em Run.', 'success');
    } catch {
      showToast('Não foi possível copiar automaticamente. O SQL está também no arquivo supabase/schema.sql do GitHub.', 'info');
    }
  });

  document.getElementById('cloud-config-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('cloud-err');
    const btn = document.getElementById('btn-test-connect-cloud');
    const url = document.getElementById('sb-url').value.trim();
    const anonKey = document.getElementById('sb-key').value.trim();

    errEl.classList.add('hidden');
    btn.disabled = true;
    btn.textContent = 'Testando conexão com Supabase...';

    const test = await testCloudConnection(url, anonKey);
    if (!test.ok) {
      errEl.textContent = test.error;
      errEl.classList.remove('hidden');
      btn.disabled = false;
      btn.textContent = 'Testar e Conectar Banco na Nuvem';
      return;
    }

    saveCloudConfig({ url, anonKey });
    btn.textContent = 'Sincronizando base...';
    const syncRes = await syncWithCloud({ uploadIfEmpty: true });
    if (!syncRes.ok) {
      errEl.textContent = syncRes.error;
      errEl.classList.remove('hidden');
      btn.disabled = false;
      btn.textContent = 'Testar e Conectar Banco na Nuvem';
      return;
    }

    showToast(
      syncRes.seededCloud
        ? 'Banco Supabase conectado e inicializado com sua base Mahnic!'
        : 'Banco Supabase conectado e sincronizado com sucesso!',
      'success'
    );
    closeModal();
    render();
  });

  document.getElementById('btn-cloud-copy-fleet-link')?.addEventListener('click', async () => {
    const link = generateFleetShareLink();
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      showToast('Link da frota copiado! Envie no WhatsApp do motorista para conectar o celular dele com 1 toque.', 'success');
    } catch {
      prompt('Copie o link abaixo e envie para o celular do motorista:', link);
    }
  });

  document.getElementById('btn-cloud-sync-modal')?.addEventListener('click', async () => {
    const res = await syncWithCloud();
    if (res.ok) {
      showToast(`Sincronizado! ${res.usersCount} usuários, ${res.vehiclesCount} veículos, ${res.punchesCount} registros.`, 'success');
      closeModal();
      render();
    } else {
      showToast(`Erro ao sincronizar: ${res.error}`, 'error');
    }
  });

  document.getElementById('btn-cloud-upload-local')?.addEventListener('click', async () => {
    if (!confirm('Enviar todos os motoristas, veículos e registros salvos localmente neste aparelho para o Supabase?')) return;
    const res = await uploadLocalDatabaseToCloud();
    if (res.ok) {
      showToast('Base local enviada para a nuvem com sucesso!', 'success');
      closeModal();
      render();
    } else {
      showToast(`Erro ao enviar: ${res.error}`, 'error');
    }
  });

  document.getElementById('btn-cloud-disconnect')?.addEventListener('click', () => {
    if (!confirm('Desconectar a nuvem neste aparelho? Os dados no Supabase continuam salvos lá.')) return;
    clearCloudConfig();
    showToast('Desconectado da nuvem — operando em modo local.');
    closeModal();
    render();
  });
}

// Start App
bootstrap();
