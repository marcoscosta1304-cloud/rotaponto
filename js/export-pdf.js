/**
 * RotaPonto v2 — Gerador Nativo de Espelho de Ponto em PDF (PDF 1.4 A4, 100% offline/zero CDN)
 * Inclui cálculo automático de Horas Extras (HE 50%, HE 100%, Tempo de Espera 30% ANTT / Lei 13.103)
 */

import { formatCPF, sha256Hex } from './crypto.js';
import { EVENT_TYPES, formatDuration, getDateKey } from './store.js';
import { calculateDriverDayANTT, formatBRL, normalizeAnttConfig } from './antt.js';
import { triggerBlobDownload } from './export-csv.js';

// Converte string UTF-8 JS para string literal PDF em WinAnsiEncoding (suporta acentos PT-BR)
function encodePdfText(input) {
  const str = String(input ?? '')
    .replace(/\u2013|\u2014/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/\u00B1/g, '+/-')
    .replace(/\u2192/g, '->')
    .replace(/\u00A0/g, ' ');

  let out = '';
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code === 0x28 || code === 0x29 || code === 0x5c) {
      out += '\\' + str[i];
    } else if (code >= 0x20 && code <= 0x7e) {
      out += str[i];
    } else if (code >= 0xa0 && code <= 0xff) {
      out += '\\' + code.toString(8).padStart(3, '0');
    } else {
      out += '?';
    }
  }
  return out;
}

function truncateText(text, maxChars) {
  const s = String(text ?? '');
  if (s.length <= maxChars) return s;
  return s.slice(0, Math.max(0, maxChars - 2)) + '..';
}

class SimpleA4PDF {
  constructor() {
    this.width = 595.28;
    this.height = 841.89;
    this.pages = [];
    this.currentOps = [];
    this.newPage();
  }

  newPage() {
    if (this.currentOps.length > 0) {
      this.pages.push(this.currentOps);
    }
    this.currentOps = [];
  }

  py(yTop) {
    return (this.height - yTop).toFixed(2);
  }

  setFillRGB(r, g, b) {
    this.currentOps.push(`${(r / 255).toFixed(3)} ${(g / 255).toFixed(3)} ${(b / 255).toFixed(3)} rg`);
  }

  setStrokeRGB(r, g, b) {
    this.currentOps.push(`${(r / 255).toFixed(3)} ${(g / 255).toFixed(3)} ${(b / 255).toFixed(3)} RG`);
  }

  rect(x, yTop, w, h, { fill, stroke, lineWidth = 0.6 } = {}) {
    const yPdf = this.height - yTop - h;
    if (fill) this.setFillRGB(...fill);
    if (stroke) {
      this.setStrokeRGB(...stroke);
      this.currentOps.push(`${lineWidth} w`);
    }
    const op = fill && stroke ? 'B' : fill ? 'f' : 'S';
    this.currentOps.push(`${x.toFixed(2)} ${yPdf.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re ${op}`);
  }

  line(x1, y1Top, x2, y2Top, stroke = [203, 213, 225], lineWidth = 0.6) {
    this.setStrokeRGB(...stroke);
    this.currentOps.push(`${lineWidth} w`);
    this.currentOps.push(`${x1.toFixed(2)} ${this.py(y1Top)} m ${x2.toFixed(2)} ${this.py(y2Top)} l S`);
  }

  text(str, x, yTop, { font = 'F1', size = 9, color = [15, 23, 42] } = {}) {
    this.setFillRGB(...color);
    this.currentOps.push(
      `BT /${font} ${size} Tf ${x.toFixed(2)} ${this.py(yTop)} Td (${encodePdfText(str)}) Tj ET`
    );
  }

  buildBlob() {
    const allPages = this.currentOps.length > 0 ? [...this.pages, this.currentOps] : [...this.pages];

    allPages.forEach((ops, idx) => {
      const label = `RotaPonto v2 - Espelho de Ponto ANTT / Lei 13.103 | Pagina ${idx + 1} de ${allPages.length}`;
      ops.push('0.392 0.455 0.545 rg');
      ops.push(`BT /F1 7.5 Tf 36 22 Td (${encodePdfText(label)}) Tj ET`);
    });

    const objects = [];
    const addObj = (body) => {
      objects.push(body);
      return objects.length;
    };

    addObj('');
    addObj('');
    addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>');

    const pageIds = [];
    for (const ops of allPages) {
      const stream = ops.join('\n');
      const contentId = addObj(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      const pageId = addObj(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.width.toFixed(2)} ${this.height.toFixed(2)}] ` +
          `/Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentId} 0 R >>`
      );
      pageIds.push(pageId);
    }

    objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
    objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

    let pdf = '%PDF-1.4\n';
    const offsets = [0];

    for (let i = 0; i < objects.length; i++) {
      offsets.push(pdf.length);
      pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    }

    const xrefPos = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n`;
    pdf += '0000000000 65535 f \n';
    for (let i = 1; i <= objects.length; i++) {
      pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }

    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

    const bytes = new Uint8Array(pdf.length);
    for (let i = 0; i < pdf.length; i++) {
      bytes[i] = pdf.charCodeAt(i) & 0xff;
    }
    return new Blob([bytes], { type: 'application/pdf' });
  }
}

/**
 * Monta linhas diárias já calculadas segundo a Jornada Padrão ANTT (agrupadas por motorista + dia)
 */
function computeAnttDailyRowsForPdf(punches, driver, company) {
  const cfg = normalizeAnttConfig(company?.antt);
  const sorted = [...punches].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

  // Agrupa por (driverId + dateKey) para não misturar jornadas de motoristas diferentes no relatório consolidado
  const byDriver = new Map();
  for (const p of sorted) {
    const key = p.driverId || 'single';
    if (!byDriver.has(key)) byDriver.set(key, []);
    byDriver.get(key).push(p);
  }

  const rows = [];
  for (const [, dPunches] of byDriver.entries()) {
    const byDay = new Map();
    for (const p of dPunches) {
      const dk = getDateKey(p.timestamp);
      if (!byDay.has(dk)) byDay.set(dk, []);
      byDay.get(dk).push(p);
    }
    let prevExit = null;
    for (const dk of [...byDay.keys()].sort()) {
      const list = byDay.get(dk);
      const calc = calculateDriverDayANTT({
        dateKey: dk,
        dayPunches: list,
        prevDayLastExitIso: prevExit,
        hourlyRate: driver?.hourlyRate || cfg.valorHoraPadrao,
        config: cfg,
      });
      const lastExit = [...list].reverse().find((p) => p.eventType === 'fim_jornada');
      prevExit = lastExit ? lastExit.timestamp : list[list.length - 1]?.timestamp || prevExit;
      rows.push({
        ...calc,
        driverName: list[0]?.driverName || driver?.name || '',
      });
    }
  }

  return { rows: rows.sort((a, b) => a.dateKey.localeCompare(b.dateKey)), cfg };
}

export async function generateTimesheetPDF({ company, driver, punches, periodLabel }) {
  const pdf = new SimpleA4PDF();
  const marginX = 36;
  const contentW = pdf.width - marginX * 2; // 523.28 pt
  const sortedPunches = [...punches].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
  const { rows, cfg } = computeAnttDailyRowsForPdf(sortedPunches, driver, company);

  // Totais ANTT
  const totalNormalMs = rows.reduce((s, r) => s + r.normalMs, 0);
  const totalHe50Ms = rows.reduce((s, r) => s + r.he50Ms, 0);
  const totalHe100Ms = rows.reduce((s, r) => s + r.he100Ms, 0);
  const totalEsperaMs = rows.reduce((s, r) => s + r.esperaMs, 0);
  const totalNightMs = rows.reduce((s, r) => s + r.nightMs, 0);
  const totalKm = rows.reduce((s, r) => s + r.kmDay, 0);
  const totalCostHe50 = rows.reduce((s, r) => s + r.costHe50, 0);
  const totalCostHe100 = rows.reduce((s, r) => s + r.costHe100, 0);
  const totalCostEspera = rows.reduce((s, r) => s + r.costEspera, 0);
  const totalExtraCost = rows.reduce((s, r) => s + r.totalExtraCost, 0);
  const totalViolations = rows.reduce((s, r) => s + r.violations.length, 0);

  const summaryDigest = await sha256Hex(
    `${company.cnpj}|${driver ? driver.cpf : 'FROTA'}|${periodLabel}|ANTT|${sortedPunches.map((p) => p.sha256).join(',')}`
  );

  // ===== Cabeçalho Institucional Mahnic =====
  pdf.rect(0, 0, pdf.width, 72, { fill: [0, 90, 43] });
  pdf.rect(0, 72, pdf.width, 4, { fill: [217, 119, 6] });

  pdf.text('MAHNIC  |  ROTAPONTO v2', marginX, 28, { font: 'F2', size: 15, color: [255, 255, 255] });
  pdf.text('ESPELHO DE PONTO & APURACAO DE HORAS EXTRAS — JORNADA PADRAO ANTT (LEI 13.103)', marginX, 44, {
    font: 'F1',
    size: 8.2,
    color: [209, 250, 229],
  });
  pdf.text(`${company.name}  |  CNPJ: ${company.cnpj}`, marginX, 58, {
    font: 'F1',
    size: 8,
    color: [251, 191, 36],
  });

  const emittedAt = new Date().toLocaleString('pt-BR');
  pdf.text(`Emitido em: ${emittedAt}`, 410, 28, { font: 'F1', size: 8, color: [226, 232, 240] });
  pdf.text(`Periodo: ${periodLabel}`, 410, 42, { font: 'F2', size: 8.5, color: [255, 255, 255] });

  let y = 90;

  // ===== Bloco de Identificação =====
  pdf.rect(marginX, y, contentW, 56, { fill: [248, 250, 252], stroke: [203, 213, 225] });
  if (driver) {
    pdf.text('COLABORADOR / MOTORISTA', marginX + 10, y + 14, { font: 'F2', size: 7.5, color: [100, 116, 139] });
    pdf.text(driver.name, marginX + 10, y + 29, { font: 'F2', size: 12, color: [15, 23, 42] });
    pdf.text(
      `CPF: ${formatCPF(driver.cpf)}  |  Matr: ${driver.matricula}  |  CNH: ${driver.cnh || '-'}  |  Valor-Hora: ${formatBRL(driver.hourlyRate || cfg.valorHoraPadrao)}`,
      marginX + 10,
      y + 45,
      { font: 'F1', size: 8.2, color: [51, 65, 85] }
    );
  } else {
    pdf.text('RELATORIO CONSOLIDADO DA FROTA — APURACAO ANTT', marginX + 10, y + 14, { font: 'F2', size: 7.5, color: [100, 116, 139] });
    pdf.text('Todos os Motoristas Selecionados', marginX + 10, y + 29, { font: 'F2', size: 12, color: [15, 23, 42] });
    pdf.text(
      `Regra ANTT: Jornada ${cfg.jornadaPadraoMin / 60}h | Teto HE ${cfg.limiteHeDiarioMin / 60}h/dia | HE1 +${cfg.percentualHe1}% | HE2 +${cfg.percentualHe2}% | Espera ${cfg.percentualEspera}%`,
      marginX + 10,
      y + 45,
      { font: 'F1', size: 8.2, color: [51, 65, 85] }
    );
  }

  y += 66;

  // ===== Faixa de Indicadores ANTT (5 KPIs) =====
  const kpis = [
    { label: `NORMAIS (${cfg.jornadaPadraoMin / 60}H/DIA)`, value: formatDuration(totalNormalMs), color: [15, 41, 66] },
    { label: `HE +${cfg.percentualHe1}% (ANTT)`, value: formatDuration(totalHe50Ms), color: [217, 119, 6] },
    { label: `HE +${cfg.percentualHe2}% / EXCED.`, value: formatDuration(totalHe100Ms), color: [220, 38, 38] },
    { label: `ESPERA ${cfg.percentualEspera}%`, value: formatDuration(totalEsperaMs), color: [2, 132, 199] },
    { label: 'KM PERCORRIDOS', value: `${totalKm.toLocaleString('pt-BR')} km`, color: [5, 150, 105] },
  ];
  const kpiW = (contentW - 24) / 5;
  kpis.forEach((k, idx) => {
    const kx = marginX + idx * (kpiW + 6);
    pdf.rect(kx, y, kpiW, 40, { fill: [255, 255, 255], stroke: [203, 213, 225] });
    pdf.text(k.label, kx + 7, y + 13, { font: 'F2', size: 6.4, color: [100, 116, 139] });
    pdf.text(k.value, kx + 7, y + 30, { font: 'F2', size: 11, color: k.color });
  });

  y += 54;

  // ===== Tabela 1: Resumo Diário com Cálculo Automático de Horas Extras ANTT =====
  pdf.text('1. APURACAO DIARIA DE JORNADA E HORAS EXTRAS (PADRAO ANTT / LEI 13.103)', marginX, y, {
    font: 'F2',
    size: 9.5,
    color: [15, 41, 66],
  });
  y += 10;

  const cols1 = [
    { title: 'Data', x: marginX + 4 },
    { title: driver ? 'Placa' : 'Motorista', x: marginX + 56 },
    { title: 'Entr.', x: marginX + 148 },
    { title: 'Saida', x: marginX + 186 },
    { title: 'KM', x: marginX + 226 },
    { title: 'Normal', x: marginX + 260 },
    { title: `HE ${cfg.percentualHe1}%`, x: marginX + 306 },
    { title: `HE ${cfg.percentualHe2}%`, x: marginX + 352 },
    { title: `Esp.${cfg.percentualEspera}%`, x: marginX + 398 },
    { title: 'Status ANTT', x: marginX + 446 },
  ];

  const drawTable1Header = () => {
    pdf.rect(marginX, y, contentW, 18, { fill: [15, 41, 66] });
    cols1.forEach((c) => {
      pdf.text(c.title, c.x, y + 12, { font: 'F2', size: 7.2, color: [255, 255, 255] });
    });
    y += 18;
  };

  drawTable1Header();

  if (rows.length === 0) {
    pdf.rect(marginX, y, contentW, 22, { fill: [255, 255, 255], stroke: [226, 232, 240] });
    pdf.text('Nenhum registro de ponto encontrado para o periodo selecionado.', marginX + 10, y + 14, {
      font: 'F1',
      size: 8.5,
      color: [100, 116, 139],
    });
    y += 26;
  } else {
    rows.forEach((r, idx) => {
      if (y > 756) {
        pdf.newPage();
        y = 42;
        drawTable1Header();
      }
      const bg = idx % 2 === 0 ? [255, 255, 255] : [248, 250, 252];
      pdf.rect(marginX, y, contentW, 18, { fill: bg, stroke: [226, 232, 240], lineWidth: 0.4 });
      pdf.text(r.dateBR, cols1[0].x, y + 12, { font: 'F2', size: 7.4 });
      pdf.text(
        truncateText(driver ? r.plates : r.driverName, 17),
        cols1[1].x,
        y + 12,
        { font: driver ? 'F3' : 'F1', size: 7.3 }
      );
      pdf.text(r.entrada, cols1[2].x, y + 12, { font: 'F3', size: 7.4 });
      pdf.text(r.saida, cols1[3].x, y + 12, { font: 'F3', size: 7.4 });
      pdf.text(`${r.kmDay}`, cols1[4].x, y + 12, { font: 'F3', size: 7.4 });
      pdf.text(formatDuration(r.normalMs), cols1[5].x, y + 12, { font: 'F3', size: 7.4 });
      pdf.text(formatDuration(r.he50Ms), cols1[6].x, y + 12, {
        font: 'F2',
        size: 7.4,
        color: r.he50Ms > 0 ? [217, 119, 6] : [100, 116, 139],
      });
      pdf.text(formatDuration(r.he100Ms), cols1[7].x, y + 12, {
        font: 'F2',
        size: 7.4,
        color: r.he100Ms > 0 ? [220, 38, 38] : [100, 116, 139],
      });
      pdf.text(formatDuration(r.esperaMs), cols1[8].x, y + 12, {
        font: 'F3',
        size: 7.4,
        color: r.esperaMs > 0 ? [2, 132, 199] : [100, 116, 139],
      });
      pdf.text(r.compliant ? 'CONFORME' : 'ALERTA ANTT', cols1[9].x, y + 12, {
        font: 'F2',
        size: 7.1,
        color: r.compliant ? [5, 150, 105] : [220, 38, 38],
      });
      y += 18;
    });
  }

  y += 14;

  // ===== Quadro de Fechamento Financeiro / Conformidade ANTT =====
  if (y > 700) {
    pdf.newPage();
    y = 42;
  }
  pdf.rect(marginX, y, contentW, 56, { fill: [255, 251, 235], stroke: [217, 119, 6], lineWidth: 0.7 });
  pdf.text('FECHAMENTO AUTOMATICO DE EXTRAS ANTT (ESTIMATIVA PARA FOLHA / GESTAO)', marginX + 10, y + 14, {
    font: 'F2',
    size: 8,
    color: [146, 64, 14],
  });
  pdf.text(
    `HE +${cfg.percentualHe1}%: ${formatDuration(totalHe50Ms)} (${formatBRL(totalCostHe50)})   |   ` +
      `HE +${cfg.percentualHe2}%: ${formatDuration(totalHe100Ms)} (${formatBRL(totalCostHe100)})   |   ` +
      `Espera ${cfg.percentualEspera}%: ${formatDuration(totalEsperaMs)} (${formatBRL(totalCostEspera)})`,
    marginX + 10,
    y + 30,
    { font: 'F1', size: 8, color: [15, 23, 42] }
  );
  pdf.text(
    `Adic. Noturno (22h-05h): ${formatDuration(totalNightMs)}   |   TOTAL EXTRAS ESTIMADO: ${formatBRL(totalExtraCost)}   |   Alertas ANTT: ${totalViolations}`,
    marginX + 10,
    y + 45,
    { font: 'F2', size: 8.2, color: [15, 41, 66] }
  );

  y += 70;

  // ===== Tabela 2: Auditoria Cronológica (NSR + Biometria 1:1 + SHA-256) =====
  if (y > 700) {
    pdf.newPage();
    y = 42;
  }

  pdf.text('2. DETALHAMENTO DE MARCACOES, BIOMETRIA FACIAL 1:1 E HASH SHA-256', marginX, y, {
    font: 'F2',
    size: 9.5,
    color: [15, 41, 66],
  });
  y += 10;

  const cols2 = [
    { title: 'NSR', x: marginX + 4 },
    { title: 'Data / Hora', x: marginX + 42 },
    { title: 'Evento', x: marginX + 122 },
    { title: 'Placa / KM', x: marginX + 232 },
    { title: 'Match 1:1', x: marginX + 318 },
    { title: 'GPS (Lat, Lng)', x: marginX + 372 },
    { title: 'SHA-256', x: marginX + 454 },
  ];

  const drawTable2Header = () => {
    pdf.rect(marginX, y, contentW, 17, { fill: [30, 41, 59] });
    cols2.forEach((c) => {
      pdf.text(c.title, c.x, y + 11.5, { font: 'F2', size: 7.2, color: [255, 255, 255] });
    });
    y += 17;
  };

  drawTable2Header();

  sortedPunches.forEach((p, idx) => {
    if (y > 770) {
      pdf.newPage();
      y = 42;
      drawTable2Header();
    }
    const bg = idx % 2 === 0 ? [255, 255, 255] : [248, 250, 252];
    pdf.rect(marginX, y, contentW, 16, { fill: bg, stroke: [226, 232, 240], lineWidth: 0.35 });

    const dt = new Date(p.timestamp);
    const dtStr = `${dt.toLocaleDateString('pt-BR')} ${dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
    const ev = EVENT_TYPES[p.eventType]?.short || p.eventType;
    const score = p.biometrics ? `${p.biometrics.score.toFixed(1)}%` : '--';
    const gpsStr = p.gps ? `${p.gps.lat.toFixed(3)},${p.gps.lng.toFixed(3)}` : '--';

    pdf.text(String(p.nsr).padStart(6, '0'), cols2[0].x, y + 11, { font: 'F3', size: 7 });
    pdf.text(dtStr, cols2[1].x, y + 11, { font: 'F3', size: 7 });
    pdf.text(truncateText(ev, 22), cols2[2].x, y + 11, { font: 'F1', size: 7.2 });
    pdf.text(`${p.plate || '-'} / ${p.odometer ?? '-'}`, cols2[3].x, y + 11, { font: 'F3', size: 7 });
    pdf.text(score, cols2[4].x, y + 11, {
      font: 'F2',
      size: 7.2,
      color: p.biometrics?.approved ? [5, 150, 105] : [220, 38, 38],
    });
    pdf.text(gpsStr, cols2[5].x, y + 11, { font: 'F3', size: 6.8, color: [71, 85, 105] });
    pdf.text((p.sha256 || '').slice(0, 12), cols2[6].x, y + 11, { font: 'F3', size: 6.8, color: [15, 41, 66] });

    y += 16;
  });

  y += 20;
  if (y > 720) {
    pdf.newPage();
    y = 48;
  }

  // ===== Selo Criptográfico + Assinaturas =====
  pdf.rect(marginX, y, contentW, 42, { fill: [241, 245, 249], stroke: [203, 213, 225] });
  pdf.text('INTEGRIDADE CRIPTOGRAFICA DO ESPELHO (SHA-256 CONSOLIDADO):', marginX + 10, y + 14, {
    font: 'F2',
    size: 7.5,
    color: [15, 41, 66],
  });
  pdf.text(summaryDigest, marginX + 10, y + 29, { font: 'F3', size: 7.5, color: [51, 65, 85] });

  y += 70;

  pdf.line(marginX + 10, y, marginX + 225, y, [71, 85, 105], 0.8);
  pdf.line(marginX + 295, y, marginX + 510, y, [71, 85, 105], 0.8);

  pdf.text(driver ? driver.name : 'Assinatura do Motorista', marginX + 10, y + 13, {
    font: 'F2',
    size: 8,
    color: [15, 23, 42],
  });
  pdf.text(driver ? `CPF: ${formatCPF(driver.cpf)} — Ciencia do Espelho de Ponto` : 'Ciencia do Colaborador', marginX + 10, y + 24, {
    font: 'F1',
    size: 7.2,
    color: [100, 116, 139],
  });

  pdf.text('Gestao de Frota / RH', marginX + 295, y + 13, {
    font: 'F2',
    size: 8,
    color: [15, 23, 42],
  });
  pdf.text(`${company.name}`, marginX + 295, y + 24, {
    font: 'F1',
    size: 7.2,
    color: [100, 116, 139],
  });

  const blob = pdf.buildBlob();
  const safeName = driver
    ? driver.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '_')
    : 'Frota_Completa';
  const dateTag = new Date().toISOString().slice(0, 10);
  triggerBlobDownload(blob, `Espelho_Ponto_ANTT_RotaPonto_${safeName}_${dateTag}.pdf`);
  return { blob, summaryDigest };
}
