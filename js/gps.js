/**
 * RotaPonto v2 — Geolocalização GPS de Alta Precisão + Fallback Seguro
 */

let lastKnownPosition = null;

export function getLastKnownPosition() {
  return lastKnownPosition;
}

export function getGoogleMapsUrl(lat, lng) {
  if (typeof lat !== 'number' || typeof lng !== 'number' || Number.isNaN(lat) || Number.isNaN(lng)) {
    return null;
  }
  return `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export function formatCoords(gps) {
  if (!gps || typeof gps.lat !== 'number' || typeof gps.lng !== 'number') {
    return 'Coordenadas indisponíveis';
  }
  return `${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)}`;
}

/**
 * Distância Haversine em km entre dois pontos
 */
export function distanceKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Captura posição atual via navigator.geolocation com alta precisão
 */
export function acquireGPS(options = {}) {
  const timeout = options.timeout ?? 10000;

  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve(buildFallbackGPS('Geolocalização não suportada pelo navegador'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const result = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy || 15),
          speed: pos.coords.speed != null ? Math.round(pos.coords.speed * 3.6) : 0,
          timestamp: new Date(pos.timestamp).toISOString(),
          source: 'gps',
          label: `GPS Ativo (±${Math.round(pos.coords.accuracy || 15)}m)`,
        };
        lastKnownPosition = result;
        resolve(result);
      },
      (err) => {
        const reasons = {
          1: 'Permissão de localização negada',
          2: 'Sinal GPS indisponível',
          3: 'Tempo limite de GPS excedido',
        };
        if (lastKnownPosition) {
          resolve({
            ...lastKnownPosition,
            source: 'cache',
            label: `Último GPS (±${lastKnownPosition.accuracy}m)`,
          });
        } else {
          resolve(buildFallbackGPS(reasons[err.code] || 'GPS indisponível'));
        }
      },
      {
        enableHighAccuracy: true,
        timeout,
        maximumAge: 15000,
      }
    );
  });
}

function buildFallbackGPS(reason) {
  // Coordenada base de demonstração (Rod. Anhanguera / Região Metropolitana SP) com leve variação
  const jitterLat = (Math.random() - 0.5) * 0.004;
  const jitterLng = (Math.random() - 0.5) * 0.004;
  return {
    lat: Number((-23.5208 + jitterLat).toFixed(6)),
    lng: Number((-46.7264 + jitterLng).toFixed(6)),
    accuracy: 85,
    speed: 0,
    timestamp: new Date().toISOString(),
    source: 'simulated',
    reason,
    label: `GPS Simulado (${reason})`,
  };
}
