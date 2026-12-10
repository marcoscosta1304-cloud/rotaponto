/**
 * RotaPonto v2 — Motor de Cálculo Automático de Horas Extras e Conformidade ANTT
 * Base legal: Lei nº 13.103/2015 (Lei do Motorista), CLT Arts. 235-C a 235-E e CTB Art. 67-C.
 *
 * Regras padrão ANTT:
 * - Jornada normal diária: 8h00 (480 min)
 * - Limite padrão de horas extras: 2h00/dia (120 min) — ou até 4h00 (240 min) se CCT ativada
 * - HE 50% (faixa 1): horas trabalhadas além de 8h00 até o limite diário (10h ou 12h CCT)
 * - HE 100% (faixa 2 / excedente): horas acima do limite diário ou realizadas em domingos
 * - Tempo de Espera (Art. 235-C §8º/§9º): carregamento/descarga/doca indenizado a 30% sobre hora normal
 * - Adicional Noturno: período entre 22h00 e 05h00
 * - Direção contínua máxima: 5h30 (330 min) sem pausa mínima de 30 min
 * - Refeição mínima: 1h00 (60 min) em jornadas > 6h00
 * - Interjornada mínima: 11h00 entre o fim de uma jornada e o início da próxima
 */

import { EVENT_TYPES, formatDuration, getDateKey } from './store.js';

export const DEFAULT_ANTT_CONFIG = {
  jornadaPadraoMin: 480,      // 8h00
  limiteHeDiarioMin: 120,     // 2h00 (pode ser 240 para CCT 4h)
  cct4h: false,               // Convenção Coletiva permitindo até 4h extras/dia
  percentualHe1: 50,          // +50%
  percentualHe2: 100,         // +100% (excedente / domingo)
  percentualEspera: 30,       // 30% Tempo de Espera (Art. 235-C §9º)
  percentualNoturno: 20,      // +20% adicional noturno (22h–05h)
  esperaSeparada: true,       // Carregamento conta como Tempo de Espera 30% (não soma na HE)
  valorHoraPadrao: 18.50,     // R$/h padrão da frota (pode ser sobrescrito por motorista)
  interjornadaMinMin: 660,    // 11h00 mínimas entre jornadas
  direcaoContinuaMaxMin: 330, // 5h30 máximas de direção contínua
  refeicaoMinMin: 60,         // 1h00 mínima de refeição para jornada > 6h
};

export function normalizeAnttConfig(cfg) {
  const merged = { ...DEFAULT_ANTT_CONFIG, ...(cfg || {}) };
  merged.limiteHeDiarioMin = merged.cct4h ? 240 : Number(merged.limiteHeDiarioMin || 120);
  if (!merged.cct4h && merged.limiteHeDiarioMin > 120) merged.limiteHeDiarioMin = 120;
  return merged;
}

/**
 * Calcula quantos milissegundos de um intervalo [startMs, endMs] caem na janela noturna (22h00–05h00)
 */
export function computeNightMs(startMs, endMs) {
  if (!startMs || !endMs || endMs <= startMs) return 0;
  // Passo de 1 minuto para exatidão simples em intervalos de jornada (máx ~24h = 1440 iterações)
  let nightMin = 0;
  const step = 60000;
  for (let t = startMs; t < endMs; t += step) {
    const h = new Date(t).getHours();
    if (h >= 22 || h < 5) {
      nightMin += Math.min(step, endMs - t) / step;
    }
  }
  return Math.round(nightMin * 60000);
}

/**
 * Calcula a maior direção contínua ininterrupta (sem pausa >= 30min) dentro de um conjunto ordenado de batidas
 */
function computeMaxContinuousDrivingMs(sortedPunches, isOpen) {
  let maxContinuous = 0;
  let currentStreak = 0;

  for (let i = 0; i < sortedPunches.length; i++) {
    const curr = sortedPunches[i];
    const next = sortedPunches[i + 1];
    const def = EVENT_TYPES[curr.eventType];
    if (!def) continue;

    const endMs = next
      ? new Date(next.timestamp).getTime()
      : isOpen && def.resultingState !== 'fora_jornada'
        ? Date.now()
        : null;
    if (!endMs) continue;

    const delta = Math.max(0, endMs - new Date(curr.timestamp).getTime());

    if (def.resultingState === 'em_direcao') {
      currentStreak += delta;
      if (currentStreak > maxContinuous) maxContinuous = currentStreak;
    } else if (
      (def.resultingState === 'em_descanso' || def.resultingState === 'em_refeicao') &&
      delta >= 30 * 60000
    ) {
      currentStreak = 0;
    }
  }
  return maxContinuous;
}

/**
 * Avalia um único dia de batidas de um motorista segundo a Jornada Padrão ANTT
 */
export function calculateDriverDayANTT({
  dateKey,
  dayPunches,
  prevDayLastExitIso = null,
  hourlyRate = DEFAULT_ANTT_CONFIG.valorHoraPadrao,
  config = DEFAULT_ANTT_CONFIG,
}) {
  const cfg = normalizeAnttConfig(config);
  const sorted = [...dayPunches].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

  const lastInDay = sorted[sorted.length - 1];
  const isTodayOpen =
    dateKey === getDateKey(new Date().toISOString()) &&
    lastInDay &&
    EVENT_TYPES[lastInDay.eventType]?.resultingState !== 'fora_jornada';

  let drivingMs = 0;
  let mealMs = 0;
  let restMs = 0;
  let clientMs = 0;
  let loadingMs = 0;
  let nightMs = 0;

  for (let i = 0; i < sorted.length; i++) {
    const curr = sorted[i];
    const next = sorted[i + 1];
    const def = EVENT_TYPES[curr.eventType];
    if (!def) continue;

    const startMs = new Date(curr.timestamp).getTime();
    const endMs = next
      ? new Date(next.timestamp).getTime()
      : isTodayOpen && def.resultingState !== 'fora_jornada'
        ? Date.now()
        : null;
    if (!endMs || endMs <= startMs) continue;

    const delta = endMs - startMs;
    switch (def.resultingState) {
      case 'em_direcao':
        drivingMs += delta;
        nightMs += computeNightMs(startMs, endMs);
        break;
      case 'em_refeicao':
        mealMs += delta;
        break;
      case 'em_descanso':
        restMs += delta;
        break;
      case 'no_cliente':
        clientMs += delta;
        nightMs += computeNightMs(startMs, endMs);
        break;
      case 'em_carregamento':
        loadingMs += delta;
        if (!cfg.esperaSeparada) nightMs += computeNightMs(startMs, endMs);
        break;
      default:
        break;
    }
  }

  // Separação ANTT: Tempo de Espera (Carregamento/Doca 30%) vs Trabalho Efetivo (Jornada 8h + HE)
  const esperaMs = cfg.esperaSeparada ? loadingMs : 0;
  const efetivoMs = cfg.esperaSeparada ? drivingMs + clientMs : drivingMs + clientMs + loadingMs;

  // Verifica se é domingo (HE 100%)
  const [yy, mm, dd] = dateKey.split('-').map(Number);
  const dateObj = new Date(yy, mm - 1, dd);
  const isSunday = dateObj.getDay() === 0;

  const standardMs = cfg.jornadaPadraoMin * 60000;
  const limitHe1Ms = cfg.limiteHeDiarioMin * 60000;

  let normalMs = 0;
  let he50Ms = 0;
  let he100Ms = 0;

  if (isSunday) {
    // Trabalho em domingo: 100% integral como hora extra 100%
    he100Ms = efetivoMs;
  } else {
    normalMs = Math.min(efetivoMs, standardMs);
    const excessMs = Math.max(0, efetivoMs - standardMs);
    he50Ms = Math.min(excessMs, limitHe1Ms);
    he100Ms = Math.max(0, excessMs - limitHe1Ms);
  }

  const totalExtraMs = he50Ms + he100Ms;

  // Custo financeiro estimado (R$)
  const rate = Number(hourlyRate) || cfg.valorHoraPadrao;
  const costHe50 = (he50Ms / 3600000) * rate * (1 + cfg.percentualHe1 / 100);
  const costHe100 = (he100Ms / 3600000) * rate * (1 + cfg.percentualHe2 / 100);
  const costEspera = (esperaMs / 3600000) * rate * (cfg.percentualEspera / 100);
  const costNoturno = (nightMs / 3600000) * rate * (cfg.percentualNoturno / 100);
  const totalExtraCost = costHe50 + costHe100 + costEspera + costNoturno;

  // Interjornada (tempo entre saída do dia anterior e entrada deste dia)
  let interjornadaMs = null;
  const firstEntry = sorted.find((p) => p.eventType === 'inicio_jornada') || sorted[0];
  if (prevDayLastExitIso && firstEntry) {
    const diff = new Date(firstEntry.timestamp).getTime() - new Date(prevDayLastExitIso).getTime();
    if (diff > 0 && diff < 48 * 3600000) {
      interjornadaMs = diff;
    }
  }

  // Conformidade ANTT / Lei 13.103
  const maxContinuousDrivingMs = computeMaxContinuousDrivingMs(sorted, isTodayOpen);
  const violations = [];

  if (he100Ms > 0 && !isSunday) {
    violations.push(`Teto de HE diária excedido (> ${cfg.limiteHeDiarioMin / 60}h)`);
  }
  if (maxContinuousDrivingMs > cfg.direcaoContinuaMaxMin * 60000) {
    violations.push(`Direção contínua > 5h30 (${formatDuration(maxContinuousDrivingMs)})`);
  }
  if (!isTodayOpen && efetivoMs > 6 * 3600000 && mealMs < cfg.refeicaoMinMin * 60000) {
    violations.push(`Refeição inferior a 1h (${formatDuration(mealMs)})`);
  }
  if (interjornadaMs !== null && interjornadaMs < cfg.interjornadaMinMin * 60000) {
    violations.push(`Interjornada < 11h (${formatDuration(interjornadaMs)})`);
  }

  // Horários chave e KM
  const fmtT = (ev, last = false) => {
    const arr = last ? [...sorted].reverse() : sorted;
    const f = arr.find((p) => p.eventType === ev);
    return f ? new Date(f.timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '--:--';
  };
  const plates = [...new Set(sorted.map((p) => p.plate).filter(Boolean))].join(', ') || '---';
  const minOdo = Math.min(...sorted.map((p) => Number(p.odometer) || Infinity));
  const maxOdo = Math.max(...sorted.map((p) => Number(p.odometer) || 0));
  const kmDay = Number.isFinite(minOdo) && maxOdo >= minOdo ? maxOdo - minOdo : 0;

  return {
    dateKey,
    dateBR: dateKey.split('-').reverse().join('/'),
    isSunday,
    isTodayOpen,
    entrada: fmtT('inicio_jornada', false),
    refeicaoIni: fmtT('refeicao_inicio', false),
    refeicaoFim: fmtT('refeicao_fim', true),
    saida: fmtT('fim_jornada', true),
    plates,
    kmDay,
    drivingMs,
    mealMs,
    restMs,
    clientMs,
    loadingMs,
    efetivoMs,
    normalMs,
    he50Ms,
    he100Ms,
    totalExtraMs,
    esperaMs,
    nightMs,
    interjornadaMs,
    maxContinuousDrivingMs,
    costHe50,
    costHe100,
    costEspera,
    costNoturno,
    totalExtraCost,
    violations,
    compliant: violations.length === 0,
    punches: sorted,
  };
}

/**
 * Calcula relatório completo de Horas Extras ANTT por Motorista e Dia a Dia para o Painel Gestor
 */
export function calculateFleetOvertimeANTT({ users, punches, config, driverId = 'todos', startDate = '', endDate = '' }) {
  const cfg = normalizeAnttConfig(config);
  const targetDrivers = users.filter(
    (u) => u.role === 'motorista' && u.active !== false && (driverId === 'todos' || u.id === driverId)
  );

  const driverSummaries = [];
  const allDailyRows = [];

  for (const driver of targetDrivers) {
    const driverPunches = punches
      .filter((p) => p.driverId === driver.id)
      .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

    // Agrupa por dia (inclui todos os dias para calcular interjornada corretamente antes de filtrar período)
    const byDay = new Map();
    for (const p of driverPunches) {
      const dk = getDateKey(p.timestamp);
      if (!byDay.has(dk)) byDay.set(dk, []);
      byDay.get(dk).push(p);
    }

    const sortedDays = [...byDay.keys()].sort();
    let prevExitIso = null;
    const driverDays = [];

    for (const dk of sortedDays) {
      const list = byDay.get(dk);
      const dayCalc = calculateDriverDayANTT({
        dateKey: dk,
        dayPunches: list,
        prevDayLastExitIso: prevExitIso,
        hourlyRate: driver.hourlyRate || cfg.valorHoraPadrao,
        config: cfg,
      });

      const lastExit = [...list].reverse().find((p) => p.eventType === 'fim_jornada');
      prevExitIso = lastExit ? lastExit.timestamp : list[list.length - 1]?.timestamp || prevExitIso;

      const inRange = (!startDate || dk >= startDate) && (!endDate || dk <= endDate);
      if (inRange) {
        const enriched = {
          ...dayCalc,
          driverId: driver.id,
          driverName: driver.name,
          driverCpf: driver.cpf,
          driverMatricula: driver.matricula,
        };
        driverDays.push(enriched);
        allDailyRows.push(enriched);
      }
    }

    const totals = driverDays.reduce(
      (acc, d) => {
        acc.days += 1;
        acc.efetivoMs += d.efetivoMs;
        acc.normalMs += d.normalMs;
        acc.he50Ms += d.he50Ms;
        acc.he100Ms += d.he100Ms;
        acc.totalExtraMs += d.totalExtraMs;
        acc.esperaMs += d.esperaMs;
        acc.nightMs += d.nightMs;
        acc.kmTotal += d.kmDay;
        acc.costHe50 += d.costHe50;
        acc.costHe100 += d.costHe100;
        acc.costEspera += d.costEspera;
        acc.costNoturno += d.costNoturno;
        acc.totalExtraCost += d.totalExtraCost;
        acc.violationsCount += d.violations.length;
        return acc;
      },
      {
        days: 0,
        efetivoMs: 0,
        normalMs: 0,
        he50Ms: 0,
        he100Ms: 0,
        totalExtraMs: 0,
        esperaMs: 0,
        nightMs: 0,
        kmTotal: 0,
        costHe50: 0,
        costHe100: 0,
        costEspera: 0,
        costNoturno: 0,
        totalExtraCost: 0,
        violationsCount: 0,
      }
    );

    driverSummaries.push({
      driver,
      hourlyRate: driver.hourlyRate || cfg.valorHoraPadrao,
      dailyRows: driverDays,
      totals,
    });
  }

  const grandTotals = driverSummaries.reduce(
    (acc, s) => {
      acc.days += s.totals.days;
      acc.efetivoMs += s.totals.efetivoMs;
      acc.normalMs += s.totals.normalMs;
      acc.he50Ms += s.totals.he50Ms;
      acc.he100Ms += s.totals.he100Ms;
      acc.totalExtraMs += s.totals.totalExtraMs;
      acc.esperaMs += s.totals.esperaMs;
      acc.nightMs += s.totals.nightMs;
      acc.kmTotal += s.totals.kmTotal;
      acc.costHe50 += s.totals.costHe50;
      acc.costHe100 += s.totals.costHe100;
      acc.costEspera += s.totals.costEspera;
      acc.costNoturno += s.totals.costNoturno;
      acc.totalExtraCost += s.totals.totalExtraCost;
      acc.violationsCount += s.totals.violationsCount;
      return acc;
    },
    {
      days: 0,
      efetivoMs: 0,
      normalMs: 0,
      he50Ms: 0,
      he100Ms: 0,
      totalExtraMs: 0,
      esperaMs: 0,
      nightMs: 0,
      kmTotal: 0,
      costHe50: 0,
      costHe100: 0,
      costEspera: 0,
      costNoturno: 0,
      totalExtraCost: 0,
      violationsCount: 0,
    }
  );

  allDailyRows.sort((a, b) => b.dateKey.localeCompare(a.dateKey) || a.driverName.localeCompare(b.driverName));

  return {
    config: cfg,
    driverSummaries,
    allDailyRows,
    grandTotals,
  };
}

export function formatBRL(value) {
  return Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
