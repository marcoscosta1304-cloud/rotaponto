/**
 * RotaPonto v2 — Validação, Formatação e Componente Visual de Placa Mercosul
 */

const MERCOSUL_REGEX = /^[A-Z]{3}[0-9][A-Z][0-9]{2}$/;
const LEGACY_REGEX = /^[A-Z]{3}[0-9]{4}$/;

export function normalizePlate(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 7);
}

export function validatePlate(raw) {
  const clean = normalizePlate(raw);
  if (MERCOSUL_REGEX.test(clean)) {
    return { valid: true, type: 'mercosul', formatted: clean, raw: clean };
  }
  if (LEGACY_REGEX.test(clean)) {
    return {
      valid: true,
      type: 'antiga',
      formatted: `${clean.slice(0, 3)}-${clean.slice(3)}`,
      raw: clean,
    };
  }
  return { valid: false, type: 'invalida', formatted: clean, raw: clean };
}

export function formatPlateDisplay(raw) {
  const v = validatePlate(raw);
  return v.formatted || '---';
}

/**
 * Gera componente visual realista da Placa Mercosul (ou padrão antigo)
 */
export function renderMercosulPlateHTML(rawPlate, size = 'md') {
  const info = validatePlate(rawPlate);
  const display = info.formatted || 'SEM PLACA';
  const isMercosul = info.type === 'mercosul' || !info.valid;

  if (!isMercosul) {
    return `
      <span class="plate-badge plate-legacy plate-${size}" title="Placa padrão anterior">
        <span class="plate-legacy-top">BRASIL</span>
        <span class="plate-chars">${display}</span>
      </span>
    `;
  }

  return `
    <span class="plate-badge plate-mercosul plate-${size}" title="Placa Padrão Mercosul">
      <span class="plate-mercosul-header">
        <span class="plate-mercosul-stars" aria-hidden="true">★</span>
        <span class="plate-mercosul-country">BRASIL</span>
        <span class="plate-mercosul-br">BR</span>
      </span>
      <span class="plate-chars">${display}</span>
    </span>
  `;
}
