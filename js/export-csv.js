/**
 * RotaPonto v2 — Exportação CSV (UTF-8 BOM, separador ';' compatível com Excel PT-BR)
 * Inclui exportação de Registros Brutos e Fechamento de Horas Extras ANTT (Lei 13.103)
 */

import { formatCPF } from './crypto.js';
import { EVENT_TYPES, formatDuration } from './store.js';

function escapeCsvCell(value) {
  const str = String(value ?? '').replace(/\r?\n/g, ' ');
  if (str.includes(';') || str.includes('"') || str.includes(',')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function fmtMoneyBR(val) {
  return Number(val || 0).toFixed(2).replace('.', ',');
}

export function buildPunchesCSV(punches) {
  const headers = [
    'NSR',
    'Data',
    'Hora',
    'Motorista',
    'Matricula',
    'CPF',
    'Evento',
    'Placa',
    'Veiculo',
    'Hodometro_KM',
    'KM_Trecho',
    'Latitude',
    'Longitude',
    'Precisao_GPS_m',
    'Origem_GPS',
    'Match_Facial_1_1_%',
    'Status_Biometria',
    'Observacao',
    'Hash_SHA256',
  ];

  const sorted = [...punches].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

  const lines = [headers.map(escapeCsvCell).join(';')];

  for (const p of sorted) {
    const dt = new Date(p.timestamp);
    const dataStr = dt.toLocaleDateString('pt-BR');
    const horaStr = dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const evLabel = EVENT_TYPES[p.eventType]?.label || p.eventType;

    const row = [
      String(p.nsr).padStart(6, '0'),
      dataStr,
      horaStr,
      p.driverName,
      p.driverMatricula || '',
      formatCPF(p.driverCpf),
      evLabel,
      p.plate || '',
      p.vehicleModel || '',
      p.odometer ?? '',
      p.kmDelta ?? 0,
      p.gps ? p.gps.lat.toFixed(6) : '',
      p.gps ? p.gps.lng.toFixed(6) : '',
      p.gps ? p.gps.accuracy : '',
      p.gps ? p.gps.source : '',
      p.biometrics ? p.biometrics.score.toFixed(1).replace('.', ',') : '',
      p.biometrics ? p.biometrics.status : '',
      p.note || '',
      p.sha256 || '',
    ];
    lines.push(row.map(escapeCsvCell).join(';'));
  }

  return '\uFEFF' + lines.join('\r\n');
}

export function downloadCSV(punches, filenamePrefix = 'RotaPonto_Registros') {
  const csv = buildPunchesCSV(punches);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const dateTag = new Date().toISOString().slice(0, 10);
  triggerBlobDownload(blob, `${filenamePrefix}_${dateTag}.csv`);
}

/**
 * Gera CSV de Fechamento de Horas Extras — Jornada Padrão ANTT (Lei 13.103)
 */
export function buildOvertimeAnttCSV(report) {
  const cfg = report.config;
  const headers = [
    'Data',
    'Motorista',
    'Matricula',
    'CPF',
    'Entrada',
    'Refeicao_Inicio',
    'Refeicao_Fim',
    'Saida',
    'Placa',
    'KM_Dia',
    'Efetivo_Total',
    `Normais_${cfg.jornadaPadraoMin / 60}h`,
    `HE_${cfg.percentualHe1}%`,
    `HE_${cfg.percentualHe2}%`,
    `Espera_${cfg.percentualEspera}%`,
    'Adic_Noturno',
    'Interjornada',
    'Custo_HE1_R$',
    'Custo_HE2_R$',
    'Custo_Espera_R$',
    'Total_Extras_R$',
    'Conformidade_ANTT',
    'Alertas_ANTT',
  ];

  const lines = [headers.map(escapeCsvCell).join(';')];

  for (const r of report.allDailyRows) {
    const row = [
      r.dateBR,
      r.driverName,
      r.driverMatricula || '',
      formatCPF(r.driverCpf),
      r.entrada,
      r.refeicaoIni,
      r.refeicaoFim,
      r.saida,
      r.plates,
      r.kmDay,
      formatDuration(r.efetivoMs),
      formatDuration(r.normalMs),
      formatDuration(r.he50Ms),
      formatDuration(r.he100Ms),
      formatDuration(r.esperaMs),
      formatDuration(r.nightMs),
      r.interjornadaMs !== null ? formatDuration(r.interjornadaMs) : '--',
      fmtMoneyBR(r.costHe50),
      fmtMoneyBR(r.costHe100),
      fmtMoneyBR(r.costEspera),
      fmtMoneyBR(r.totalExtraCost),
      r.compliant ? 'CONFORME' : 'ALERTA_ANTT',
      r.violations.join(' | '),
    ];
    lines.push(row.map(escapeCsvCell).join(';'));
  }

  return '\uFEFF' + lines.join('\r\n');
}

export function downloadOvertimeCSV(report, filenamePrefix = 'RotaPonto_HorasExtras_ANTT') {
  const csv = buildOvertimeAnttCSV(report);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const dateTag = new Date().toISOString().slice(0, 10);
  triggerBlobDownload(blob, `${filenamePrefix}_${dateTag}.csv`);
}

export function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 500);
}
