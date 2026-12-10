/**
 * RotaPonto v2 — Biometria Facial 1:1 Client-Side + Câmera Frontal + Modo Simulado
 *
 * Extrai descritor facial multi-característica (grade normalizada de luminância +
 * histograma de gradientes orientados HOG-lite + proporções regionais) sobre a região
 * oval central da face, permitindo verificação 1:1 offline/online sem servidor externo.
 */

export const DEFAULT_MATCH_THRESHOLD = 72; // % mínimo para aprovação 1:1

export class FrontCameraController {
  constructor(videoEl) {
    this.videoEl = videoEl;
    this.stream = null;
    this.active = false;
  }

  async start() {
    this.stop();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Câmera não suportada neste navegador ou contexto sem HTTPS.');
    }

    const constraints = {
      video: {
        facingMode: { ideal: 'user' },
        width: { ideal: 640 },
        height: { ideal: 640 },
      },
      audio: false,
    };

    try {
      this.stream = await navigator.mediaDevices.getUserMedia(constraints);
    } catch {
      // Fallback sem restrição estrita de facingMode
      this.stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    }

    this.videoEl.srcObject = this.stream;
    this.videoEl.setAttribute('playsinline', 'true');
    this.videoEl.muted = true;
    await this.videoEl.play();
    this.active = true;
    return true;
  }

  stop() {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
    }
    this.active = false;
  }

  /**
   * Analisa qualidade da imagem em tempo real (brilho e contraste na área do rosto)
   */
  inspectQuality() {
    if (!this.active || !this.videoEl || this.videoEl.readyState < 2) {
      return { ok: false, brightness: 0, contrast: 0, message: 'Inicializando câmera frontal...' };
    }
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const vw = this.videoEl.videoWidth || 320;
    const vh = this.videoEl.videoHeight || 320;
    const side = Math.min(vw, vh);
    const sx = (vw - side) / 2;
    const sy = (vh - side) / 2;
    ctx.drawImage(this.videoEl, sx, sy, side, side, 0, 0, 64, 64);

    // Amostra a região central (oval facial)
    const img = ctx.getImageData(14, 10, 36, 44).data;
    let sum = 0;
    let sumSq = 0;
    const n = img.length / 4;
    for (let i = 0; i < img.length; i += 4) {
      const lum = 0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2];
      sum += lum;
      sumSq += lum * lum;
    }
    const mean = sum / n;
    const variance = Math.max(0, sumSq / n - mean * mean);
    const std = Math.sqrt(variance);

    if (mean < 32) {
      return { ok: false, brightness: Math.round(mean), contrast: Math.round(std), message: 'Ambiente muito escuro — melhore a iluminação' };
    }
    if (mean > 235) {
      return { ok: false, brightness: Math.round(mean), contrast: Math.round(std), message: 'Excesso de luz direta — ajuste o ângulo' };
    }
    if (std < 14) {
      return { ok: false, brightness: Math.round(mean), contrast: Math.round(std), message: 'Posicione o rosto dentro do guia oval' };
    }
    return { ok: true, brightness: Math.round(mean), contrast: Math.round(std), message: 'Rosto enquadrado — pronto para captura 1:1' };
  }

  /**
   * Captura frame espelhado 320x320 em JPEG + descritor biométrico
   */
  capture() {
    if (!this.active || !this.videoEl || this.videoEl.readyState < 2) {
      throw new Error('Câmera frontal não está pronta.');
    }
    const size = 320;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    const vw = this.videoEl.videoWidth || size;
    const vh = this.videoEl.videoHeight || size;
    const side = Math.min(vw, vh);
    const sx = (vw - side) / 2;
    const sy = (vh - side) / 2;

    // Espelha horizontalmente como câmera frontal natural
    ctx.save();
    ctx.translate(size, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(this.videoEl, sx, sy, side, side, 0, 0, size, size);
    ctx.restore();

    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    const descriptor = extractDescriptorFromCanvas(canvas);
    return { dataUrl, descriptor, source: 'camera' };
  }
}

/**
 * Extrai descritor facial compacto (luminância normalizada 16x16 + HOG 6x6x4 + regiões)
 * a partir de um canvas quadrado contendo o rosto centralizado.
 */
export function extractDescriptorFromCanvas(sourceCanvas) {
  const W = 48;
  const H = 48;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });

  // Recorta região facial central (elimina bordas/fundo excessivo)
  const sw = sourceCanvas.width;
  const sh = sourceCanvas.height;
  ctx.drawImage(sourceCanvas, sw * 0.16, sh * 0.1, sw * 0.68, sh * 0.78, 0, 0, W, H);
  const data = ctx.getImageData(0, 0, W, H).data;

  // Matriz de luminância 48x48
  const gray = new Float32Array(W * H);
  let mean = 0;
  for (let i = 0; i < W * H; i++) {
    const p = i * 4;
    const l = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    gray[i] = l;
    mean += l;
  }
  mean /= W * H;

  // Normalização de iluminação (zero-mean, desvio padrão unitário)
  let sq = 0;
  for (let i = 0; i < gray.length; i++) {
    const d = gray[i] - mean;
    sq += d * d;
  }
  const std = Math.sqrt(sq / gray.length) || 1;
  for (let i = 0; i < gray.length; i++) {
    gray[i] = (gray[i] - mean) / std;
  }

  // 1) Grade estrutural 16x16 (média de blocos 3x3)
  const grid = [];
  for (let gy = 0; gy < 16; gy++) {
    for (let gx = 0; gx < 16; gx++) {
      let acc = 0;
      for (let dy = 0; dy < 3; dy++) {
        for (let dx = 0; dx < 3; dx++) {
          acc += gray[(gy * 3 + dy) * W + (gx * 3 + dx)];
        }
      }
      grid.push(Number((acc / 9).toFixed(4)));
    }
  }

  // 2) Histograma de Gradientes Orientados (HOG-lite 6x6 células x 4 orientações = 144 dims)
  const hog = new Array(6 * 6 * 4).fill(0);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const gx =
        -gray[(y - 1) * W + (x - 1)] +
        gray[(y - 1) * W + (x + 1)] -
        2 * gray[y * W + (x - 1)] +
        2 * gray[y * W + (x + 1)] -
        gray[(y + 1) * W + (x - 1)] +
        gray[(y + 1) * W + (x + 1)];
      const gy =
        -gray[(y - 1) * W + (x - 1)] -
        2 * gray[(y - 1) * W + x] -
        gray[(y - 1) * W + (x + 1)] +
        gray[(y + 1) * W + (x - 1)] +
        2 * gray[(y + 1) * W + x] +
        gray[(y + 1) * W + (x + 1)];

      const mag = Math.hypot(gx, gy);
      let angle = Math.atan2(gy, gx);
      if (angle < 0) angle += Math.PI;
      const bin = Math.min(3, Math.floor((angle / Math.PI) * 4));
      const cellX = Math.min(5, Math.floor(x / 8));
      const cellY = Math.min(5, Math.floor(y / 8));
      hog[(cellY * 6 + cellX) * 4 + bin] += mag;
    }
  }
  const hogNorm = Math.sqrt(hog.reduce((s, v) => s + v * v, 0)) || 1;
  const hogNormalized = hog.map((v) => Number((v / hogNorm).toFixed(4)));

  // 3) Assinatura cromática regional (3 faixas: testa/olhos, nariz/bochechas, queixo/boca)
  const chroma = [];
  for (let band = 0; band < 3; band++) {
    const y0 = band * 16;
    let r = 0, g = 0, b = 0, cnt = 0;
    for (let y = y0; y < y0 + 16; y++) {
      for (let x = 8; x < 40; x++) {
        const p = (y * W + x) * 4;
        const tot = data[p] + data[p + 1] + data[p + 2] + 1;
        r += data[p] / tot;
        g += data[p + 1] / tot;
        b += data[p + 2] / tot;
        cnt++;
      }
    }
    chroma.push(Number((r / cnt).toFixed(4)), Number((g / cnt).toFixed(4)), Number((b / cnt).toFixed(4)));
  }

  return { grid, hog: hogNormalized, chroma };
}

export function extractDescriptorFromDataUrl(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = 320;
      c.height = 320;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, 320, 320);
      resolve(extractDescriptorFromCanvas(c));
    };
    img.onerror = () => reject(new Error('Falha ao carregar imagem para biometria'));
    img.src = dataUrl;
  });
}

function cosineSimilarity(a, b) {
  if (!a || !b || a.length !== b.length) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/**
 * Comparação Biométrica Facial 1:1 (Foto Base vs Captura Ao Vivo)
 * Retorna score percentual (0..99.8), status e métricas parciais.
 */
export function compareFaceDescriptors(baseDesc, liveDesc, threshold = DEFAULT_MATCH_THRESHOLD) {
  if (!baseDesc || !liveDesc) {
    return {
      score: 0,
      threshold,
      status: 'pendente',
      approved: false,
      label: 'Sem foto base cadastrada',
    };
  }

  // Cosine da grade normalizada (-1..1 -> 0..1)
  const gridCos = Math.max(0, (cosineSimilarity(baseDesc.grid, liveDesc.grid) + 1) / 2);
  // Cosine do HOG (0..1, pois magnitudes >= 0)
  const hogCos = Math.max(0, cosineSimilarity(baseDesc.hog, liveDesc.hog));
  // Similaridade cromática (L1 invertido)
  let chromaDiff = 0;
  for (let i = 0; i < baseDesc.chroma.length; i++) {
    chromaDiff += Math.abs(baseDesc.chroma[i] - liveDesc.chroma[i]);
  }
  const chromaSim = Math.max(0, 1 - chromaDiff * 1.8);

  // Calibração realista para 1:1 em condições de cabine de caminhão
  const raw = gridCos * 0.44 + hogCos * 0.42 + chromaSim * 0.14;
  // Mapeia curva sigmoide suave para faixa percentual discriminativa
  const calibrated = Math.max(12, Math.min(99.6, (raw - 0.18) / 0.80 * 100));
  const score = Number(calibrated.toFixed(1));
  const approved = score >= threshold;

  return {
    score,
    threshold,
    approved,
    status: approved ? 'aprovado' : 'divergente',
    label: approved ? `Match 1:1 Aprovado (${score.toFixed(1)}%)` : `Divergência Facial (${score.toFixed(1)}%)`,
    metrics: {
      estrutura: Math.round(gridCos * 100),
      geometria: Math.round(hogCos * 100),
      tonalidade: Math.round(chromaSim * 100),
    },
  };
}

/**
 * Gera retrato sintético determinístico para cadastro demo ou modo câmera simulada (sem webcam).
 * Mantém traços faciais consistentes para o mesmo motorista com leve variação de luz/ângulo
 * quando `isLiveCapture = true`, permitindo testes reais da comparação 1:1!
 */
export function generateSyntheticPortrait(seedKey, name, options = {}) {
  const { isLiveCapture = false, variant = 0 } = options;
  const size = 320;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Hash determinístico do seed
  let h = 2166136261;
  for (let i = 0; i < seedKey.length; i++) {
    h ^= seedKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const rand = (n) => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    return ((h >>> 0) % 10000) / 10000 * n;
  };

  const skins = ['#F1C6A8', '#E0A882', '#C6865C', '#8D5524', '#F5D0B5'];
  const hairs = ['#1E1B18', '#3B281E', '#5A3A28', '#2C2C34', '#4A3728'];
  const shirts = ['#0F2942', '#1E3A5F', '#065F46', '#7C2D12', '#334155'];
  const bgs = ['#DDE6F0', '#E2E8F0', '#D9E4EC', '#E5E7EB'];

  const skin = skins[Math.floor(rand(skins.length))];
  const hair = hairs[Math.floor(rand(hairs.length))];
  const shirt = shirts[Math.floor(rand(shirts.length))];
  const bg = bgs[Math.floor(rand(bgs.length))];
  const hasBeard = rand(1) > 0.45;
  const hasGlasses = rand(1) > 0.55;
  const faceW = 64 + rand(12);
  const faceH = 82 + rand(12);

  // Leve variação natural em captura ao vivo (iluminação de cabine + micro-rotação)
  const dx = isLiveCapture ? ((variant % 5) - 2) * 2.5 : 0;
  const dy = isLiveCapture ? (((variant * 3) % 5) - 2) * 2.0 : 0;

  // Fundo
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, isLiveCapture ? '#CBD5E1' : bg);
  grad.addColorStop(1, isLiveCapture ? '#94A3B8' : '#CBD5E1');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Sombra sutil de cabine / ambiente
  if (isLiveCapture) {
    ctx.fillStyle = 'rgba(15, 41, 66, 0.08)';
    ctx.fillRect(0, 0, size, size);
  }

  ctx.save();
  ctx.translate(size / 2 + dx, size / 2 + dy);

  // Ombros / uniforme
  ctx.fillStyle = shirt;
  ctx.beginPath();
  ctx.ellipse(0, 145, 118, 72, 0, Math.PI, Math.PI * 2);
  ctx.fill();

  // Faixa refletiva sutil de motorista no uniforme
  ctx.fillStyle = '#F59E0B';
  ctx.fillRect(-85, 118, 170, 8);

  // Pescoço
  ctx.fillStyle = skin;
  ctx.fillRect(-22, 54, 44, 48);
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  ctx.beginPath();
  ctx.ellipse(0, 68, 22, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // Orelhas
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.ellipse(-faceW + 2, -6, 12, 18, 0, 0, Math.PI * 2);
  ctx.ellipse(faceW - 2, -6, 12, 18, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rosto
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.ellipse(0, -10, faceW, faceH, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cabelo
  ctx.fillStyle = hair;
  ctx.beginPath();
  ctx.ellipse(0, -56, faceW + 3, 46, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -46, faceW + 2, Math.PI * 1.05, Math.PI * 1.95);
  ctx.fill();

  // Sobrancelhas
  ctx.strokeStyle = hair;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-36, -30);
  ctx.quadraticCurveTo(-24, -36, -12, -31);
  ctx.moveTo(12, -31);
  ctx.quadraticCurveTo(24, -36, 36, -30);
  ctx.stroke();

  // Olhos
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.ellipse(-24, -15, 10, 6, 0, 0, Math.PI * 2);
  ctx.ellipse(24, -15, 10, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#1E293B';
  ctx.beginPath();
  ctx.arc(-24, -15, 4.5, 0, Math.PI * 2);
  ctx.arc(24, -15, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Óculos opcionais
  if (hasGlasses) {
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 3;
    ctx.strokeRect(-40, -25, 32, 20);
    ctx.strokeRect(8, -25, 32, 20);
    ctx.beginPath();
    ctx.moveTo(-8, -16);
    ctx.lineTo(8, -16);
    ctx.stroke();
  }

  // Nariz
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(0, -14);
  ctx.lineTo(-4, 12);
  ctx.lineTo(5, 14);
  ctx.stroke();

  // Barba opcional
  if (hasBeard) {
    ctx.fillStyle = hair;
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    ctx.ellipse(0, 34, faceW * 0.72, 34, 0, 0, Math.PI);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Boca
  ctx.strokeStyle = '#7F3D34';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(0, 26, 18, 0.18 * Math.PI, 0.82 * Math.PI);
  ctx.stroke();

  ctx.restore();

  // Selo discreto inferior
  ctx.fillStyle = 'rgba(15, 41, 66, 0.78)';
  ctx.fillRect(0, size - 26, size, 26);
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '600 11px monospace';
  ctx.textAlign = 'center';
  const tag = isLiveCapture ? 'CAPTURA SIMULADA • 1:1' : `BASE BIOMÉTRICA • ${(name || '').split(' ')[0].toUpperCase()}`;
  ctx.fillText(tag, size / 2, size - 9);

  const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
  const descriptor = extractDescriptorFromCanvas(canvas);
  return { dataUrl, descriptor, source: 'simulated' };
}
