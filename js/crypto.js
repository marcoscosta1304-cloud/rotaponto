/**
 * RotaPonto v2 — Criptografia SHA-256, Cadeia de Integridade e Validação de CPF
 */

// Pure-JS SHA-256 fallback for non-secure contexts (e.g., http://localhost or LAN IP)
function sha256Fallback(ascii) {
  const rightRotate = (value, amount) => (value >>> amount) | (value << (32 - amount));
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';

  const words = [];
  const asciiBitLength = ascii.length * 8;

  const hash = [];
  const k = [];
  let primeCounter = 0;

  const isComposite = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = candidate;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  ascii += '\x80';
  while ((ascii.length % 64) - 56) ascii += '\x00';
  for (let i = 0; i < ascii.length; i++) {
    const j = ascii.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);

    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];

      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }

    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

export async function sha256Hex(message) {
  const bytes = new TextEncoder().encode(message);
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return sha256Fallback(binary);
}

/**
 * Monta string canônica imutável do registro de ponto para hash SHA-256 (estilo REP-P / Portaria 671)
 */
export function buildCanonicalPayload(record) {
  return [
    'ROTAPONTO-V2',
    String(record.nsr || '').padStart(6, '0'),
    record.id || '',
    cleanCPF(record.driverCpf || ''),
    record.timestamp || '',
    record.eventType || '',
    (record.plate || '').toUpperCase(),
    record.odometer !== undefined && record.odometer !== null ? String(record.odometer) : '',
    record.gps ? `${Number(record.gps.lat).toFixed(6)},${Number(record.gps.lng).toFixed(6)}` : 'NO_GPS',
    record.biometrics ? String(Number(record.biometrics.score).toFixed(2)) : '0.00',
    record.biometrics ? String(record.biometrics.status || '') : '',
    record.prevHash || 'GENESIS',
  ].join('|');
}

export async function computeRecordHash(record) {
  const payload = buildCanonicalPayload(record);
  return sha256Hex(payload);
}

export async function verifyRecordIntegrity(record) {
  if (!record || !record.sha256) return { valid: false, expected: '', actual: '' };
  const computed = await computeRecordHash(record);
  return {
    valid: computed === record.sha256,
    expected: record.sha256,
    actual: computed,
    payload: buildCanonicalPayload(record),
  };
}

export function generateUUID() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// ===== CPF Utilities =====

export function cleanCPF(value) {
  return String(value || '').replace(/\D/g, '').slice(0, 11);
}

export function formatCPF(value) {
  const d = cleanCPF(value);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9, 11)}`;
}

export function maskCPF(value) {
  const d = cleanCPF(value);
  if (d.length !== 11) return formatCPF(value);
  return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
}

export function isValidCPF(value) {
  const cpf = cleanCPF(value);
  if (cpf.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(cpf)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += parseInt(cpf.charAt(i), 10) * (10 - i);
  }
  let check1 = (sum * 10) % 11;
  if (check1 === 10) check1 = 0;
  if (check1 !== parseInt(cpf.charAt(9), 10)) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += parseInt(cpf.charAt(i), 10) * (11 - i);
  }
  let check2 = (sum * 10) % 11;
  if (check2 === 10) check2 = 0;
  return check2 === parseInt(cpf.charAt(10), 10);
}
