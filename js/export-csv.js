/**
 * RotaPonto v2 — Exportação CSV (UTF-8 BOM, separador ';' compatível com Excel PT-BR)
 */

import { formatCPF } from './crypto.js';
import { EVENT_TYPES } from './store.js';

function escapeCsvCell(value) {
  const str = String(value ?? '').replace(/\r?\n/g, ' ');
  if (str.includes(';') || str.includes('"') || str.includes(',')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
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
