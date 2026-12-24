/* ============================================================
   flujo.js — Sección «Simulación de flujo de aire»
   CFD 2D simplificado en coordenadas REALES del cuarto (metros):
   planta editble, puertas, evaporadores y pallets del proyecto.
   Campo vectorial heurístico (chorros, Coanda, recirculación,
   succión, obstáculos y puerta) + advección/difusión térmica.
   ============================================================ */

const flujo = {
  canvas: null, ctx: null, dpr: 1, w: 0, h: 0,
  vista: { escala: 40, ox: 0, oy: 0, cx: 0, cy: 0 },
  visible: false, pausado: false, corriendo: false, raf: 0,
  geoDirty: true, ajustado: false, frame: 0, t: 0,
  avisoAjuste: "", avisoHasta: 0,
  config: { palletsMode: "bloqueados", doorOpen: true, airCurtain: false, fanSpeed: 1.0, fanAngle: 10 },
  capas: { heat: true, particles: true, stream: true, arrows: true, labels: true, pallets: true },
  geo: null, grid: null, off: null,
  pallets: [], salidas: [], succiones: [], frentes: [], particles: [], lineas: [],
  metricas: { tempMedia: 0, uniformidad: 90, cortocircuito: 0, zonasMuertas: 0, velMax: 0, retorno: 0, retornoRef: 0 },
};

const VEL_BASE = 0.55;
const VEL_JET = 2.4;
const VEL_SUCC = 0.9;
const DT_ADV = 0.10;
const DT_PART = 0.055;

/* ---------- utilidades ---------- */
function distanciaAParedFlujo(x, y, puntos) {
  let best = Infinity;
  const n = puntos.length;
  for (let i = 0; i < n; i++) {
    const a = puntos[i], b = puntos[(i + 1) % n];
    const dx = b.x - a.x, dy = b.y - a.y;
    const L2 = dx * dx + dy * dy || 1e-9;
    const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / L2, 0, 1);
    const d = Math.hypot(x - (a.x + dx * t), y - (a.y + dy * t));
    if (d < best) best = d;
  }
  return best;
}

/** Color RGB de la escala térmica para un valor normalizado 0..1. */
function tempFlujoRGB(t) {
  const v = clamp(t, 0, 1);
  if (v < 0.25) {
    const k = v / 0.25;
    return [Math.round(10 + k * 19), Math.round(27 + k * 51), Math.round(92 + k * 124)];
  } else if (v < 0.5) {
    const k = (v - 0.25) / 0.25;
    return [Math.round(29 - k * 23), Math.round(78 + k * 104), Math.round(216 - k * 4)];
  } else if (v < 0.72) {
    const k = (v - 0.5) / 0.22;
    return [Math.round(6 + k * 228), Math.round(182 - k * 3), Math.round(212 - k * 204)];
  }
  const k = (v - 0.72) / 0.28;
  return [Math.round(234 + k * 5), Math.round(179 - k * 111), Math.round(8 + k * 60)];
}

/** Puertas abiertas a la simulación: posición, ancho, tangente y normal hacia adentro. */
function puertasFlujo(g) {
  const out = [];
  const n = g.puntos.length;
  const cen = { x: g.centroide[0], y: g.centroide[1] };
  (estado.puertas || []).forEach((pu, k) => {
    const ia = clamp(Math.round(pu.lado) || 0, 0, n - 1);
    const a = g.puntos[ia], b = g.puntos[(ia + 1) % n];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const off = clamp(pu.pos || 0, -(len / 2 - 0.35), len / 2 - 0.35);
    const wPuerta = Math.min(1.0, len * 0.35);
    const mx = (a.x + b.x) / 2 + ux * off;
    const my = (a.y + b.y) / 2 + uy * off;
    let nx = -uy, ny = ux;
    if ((cen.x - mx) * nx + (cen.y - my) * ny < 0) { nx = -nx; ny = -ny; }
    out.push({
      indice: k, lado: ia,
      x1: mx - ux * wPuerta / 2, y1: my - uy * wPuerta / 2,
      x2: mx + ux * wPuerta / 2, y2: my + uy * wPuerta / 2,
      mx, my, ux, uy, nx, ny, ancho: wPuerta,
    });
  });
  return out;
}

/* ---------- pallets / carga (generados según la planta real) ---------- */
function rectoSolapaPoligonoFlujo(cx, cy, lado, poligono, margen) {
  const h = lado / 2;
  const pts = [
    [cx, cy], [cx - h, cy - h], [cx + h, cy - h], [cx + h, cy + h], [cx - h, cy + h],
    [cx, cy - h], [cx, cy + h], [cx - h, cy], [cx + h, cy],
  ];
  for (const [x, y] of pts) {
    if (!puntoDentroPoligono(x, y, poligono)) return false;
    if (distanciaAParedFlujo(x, y, poligono) < margen) return false;
  }
  return true;
}

/** AABB local del pallet respecto al equipo (marco girado por yaw). */
function palletEnMarcoEquipo(cx, cy, lado, u) {
  const cs = Math.cos(u.yaw), sn = Math.sin(u.yaw);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const h = lado / 2;
  [[-h, -h], [h, -h], [h, h], [-h, h], [0, 0]].forEach(([ox, oy]) => {
    const dx = cx + ox - u.x, dy = cy + oy - u.z;
    const lx = cs * dx - sn * dy;
    const lz = sn * dx + cs * dy;
    if (lx < minX) minX = lx; if (lx > maxX) maxX = lx;
    if (lz < minZ) minZ = lz; if (lz > maxZ) maxZ = lz;
  });
  return { minX, maxX, minZ, maxZ };
}

function palletChocaEquipoFlujo(cx, cy, lado, u, clear) {
  const eq = u.eq;
  if (eq.tipo === "tobera" || eq.tipo === "piso") {
    const R = (eq.tipo === "tobera" ? eq.D * 0.62 : eq.L * 0.5) + clear;
    return Math.hypot(cx - u.x, cy - u.z) < R + lado * 0.7;
  }
  const b = palletEnMarcoEquipo(cx, cy, lado, u);
  return b.maxX > -(eq.L / 2 + clear) && b.minX < (eq.L / 2 + clear) &&
    b.maxZ > -(eq.P / 2 + clear) && b.minZ < (eq.P / 2 + clear);
}

/** ¿El pallet invade la franja de descarga que hay justo delante del equipo? */
function palletEnFranjaEquipoFlujo(cx, cy, lado, u, largo, extraAncho) {
  const eq = u.eq, h = lado / 2;
  if (eq.tipo === "tobera" || eq.tipo === "piso") {
    const R = (eq.tipo === "tobera" ? eq.D * 0.62 : eq.L * 0.45) + largo * 0.5;
    return Math.hypot(cx - u.x, cy - u.z) < R + h * 0.6;
  }
  const sn = Math.sin(u.yaw), cs = Math.cos(u.yaw);
  const frentes = eq.tipo === "biflujo" ? [[sn, cs], [-sn, -cs]] : [[sn, cs]];
  const frontOff = eq.P * 0.42;
  const halfW = eq.L / 2 + extraAncho;
  for (const [fx, fy] of frentes) {
    const ox = u.x + fx * frontOff, oy = u.z + fy * frontOff;
    let aMax = -Infinity, lMax = 0;
    for (const [sx, sy] of [[-h, -h], [h, -h], [h, h], [-h, h]]) {
      const rx = cx + sx - ox, ry = cy + sy - oy;
      const a = rx * fx + ry * fy;
      const l = Math.abs(rx * (-fy) + ry * fx);
      if (a > aMax) aMax = a;
      if (l > lMax) lMax = l;
    }
    if (aMax > 0 && lMax < halfW) {
      const aMin = (cx - ox) * fx + (cy - oy) * fy - h * 1.42;
      if (aMin < largo) return true;
    }
  }
  return false;
}

/** Zona de barrido de la puerta: rectángulo alineado con la normal hacia adentro. */
function palletEnZonaPuertaFlujo(cx, cy, lado, pu, alcance) {
  const rx = cx - pu.mx, ry = cy - pu.my;
  const along = rx * pu.nx + ry * pu.ny;
  const lat = Math.abs(rx * pu.ux + ry * pu.uy);
  const h = lado / 2;
  return along > -h && along < alcance + h && lat < pu.ancho / 2 + 0.10 + h;
}

function generarPalletsFlujo() {
  const geo = flujo.geo;
  if (!geo) return [];
  const g = geo.g, pol = g.puntos, bb = g.bbox;
  const bloq = flujo.config.palletsMode === "bloqueados";
  const minL = Math.min(g.largo, g.ancho);
  const lado = bloq ? clamp(minL * 0.23, 0.42, 0.78) : clamp(minL * 0.20, 0.40, 0.72);
  const gap = bloq ? Math.max(0.09, lado * 0.13) : Math.max(0.40, lado * 0.60);
  const margen = bloq ? Math.max(0.04, lado * 0.06) : Math.max(0.16, lado * 0.25);
  const paso = lado + gap;
  const clearEq = bloq ? 0.14 : 0.30;
  const franjaLargo = bloq ? 0.05 : 0.70;
  const franjaAncho = bloq ? 0.08 : 0.32;
  const doorZona = bloq ? 0.50 : 0.95;
  const maxP = bloq ? 36 : 24;

  const intentar = (offX, offY) => {
    const out = [];
    const x0 = bb.minX + margen + lado / 2 + offX;
    const y0 = bb.minY + margen + lado / 2 + offY;
    for (let cy = y0; cy <= bb.maxY - margen - lado / 2 + 1e-9; cy += paso) {
      for (let cx = x0; cx <= bb.maxX - margen - lado / 2 + 1e-9; cx += paso) {
        if (out.length >= maxP) return out;
        if (!rectoSolapaPoligonoFlujo(cx, cy, lado, pol, margen)) continue;
        let choca = false;
        for (const u of geo.equipos) {
          if (palletChocaEquipoFlujo(cx, cy, lado, u, clearEq) ||
              palletEnFranjaEquipoFlujo(cx, cy, lado, u, franjaLargo, franjaAncho)) { choca = true; break; }
        }
        if (choca) continue;
        for (const pu of geo.puertas) {
          if (palletEnZonaPuertaFlujo(cx, cy, lado, pu, doorZona)) { choca = true; break; }
        }
        if (choca) continue;
        out.push({
          x: cx - lado / 2, y: cy - lado / 2, w: lado, h: lado, cx, cy,
          bloqueado: bloq, etiqueta: "",
        });
      }
    }
    return out;
  };

  // Se prueban varias alineaciones de la retícula y se elige la que más
  // bloques encaja (a igualdad, la más centrada). Así se adapta a trapecios,
  // plantas en L y polígonos libres sin desperdiciar el espacio útil.
  let mejor = [], mejorScore = -Infinity;
  const cxMid = (bb.minX + bb.maxX) / 2, cyMid = (bb.minY + bb.maxY) / 2;
  const fracs = [0.5, 0.25, 0.75, 0, 0.125, 0.375, 0.625, 0.875];
  for (const fx of fracs) {
    for (const fy of fracs) {
      const cand = intentar(fx * paso, fy * paso);
      let sx = 0, sy = 0;
      for (const c of cand) { sx += c.cx; sy += c.cy; }
      const dist = cand.length ? Math.hypot(sx / cand.length - cxMid, sy / cand.length - cyMid) : 0;
      const score = cand.length * 10 - dist * 0.35;
      if (score > mejorScore) { mejorScore = score; mejor = cand; }
    }
  }
  mejor.forEach((p, k) => { p.etiqueta = `P${k + 1}`; });
  return mejor;
}

/* ---------- grilla de simulación en metros reales ---------- */
function construirGrillaFlujo() {
  const g = flujo.geo.g;
  const { minX, maxX, minY, maxY } = g.bbox;
  const spanX = Math.max(0.5, maxX - minX), spanY = Math.max(0.5, maxY - minY);
  const long = Math.max(spanX, spanY);
  const cell = Math.max(0.05, long / 68);
  const cols = Math.max(12, Math.ceil(spanX / cell));
  const rows = Math.max(12, Math.ceil(spanY / cell));
  const n = cols * rows;
  const x0 = (minX + maxX) / 2 - (cols * cell) / 2;
  const y0 = (minY + maxY) / 2 - (rows * cell) / 2;
  const G = {
    cols, rows, cell, x0, y0, n,
    activo: new Uint8Array(n), borde: new Uint8Array(n), coil: new Uint8Array(n),
    pallet: new Int16Array(n), door: new Float32Array(n),
    temp: new Float32Array(n), next: new Float32Array(n),
    vx: new Float32Array(n), vy: new Float32Array(n), vel: new Float32Array(n),
    jetW: new Float32Array(n), src: new Float32Array(n),
    calorBase: 0.00052, calorBorde: 0.0001, calorPallet: 0.0008, calorPuerta: 0.0005, modoBloq: true,
  };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = x0 + (c + 0.5) * cell, y = y0 + (r + 0.5) * cell;
      if (puntoDentroPoligono(x, y, g.puntos)) G.activo[r * cols + c] = 1;
    }
  }
  flujo.grid = G;
  flujo.off = { canvas: document.createElement("canvas"), ctx: null, img: null };
  flujo.off.canvas.width = cols;
  flujo.off.canvas.height = rows;
  flujo.off.ctx = flujo.off.canvas.getContext("2d");
  flujo.off.img = flujo.off.ctx.createImageData(cols, rows);
}

function celdasActivasVecinas(G, r, c) {
  const out = [];
  const cols = G.cols;
  if (r > 0 && G.activo[(r - 1) * cols + c]) out.push((r - 1) * cols + c);
  if (r < G.rows - 1 && G.activo[(r + 1) * cols + c]) out.push((r + 1) * cols + c);
  if (c > 0 && G.activo[r * cols + c - 1]) out.push(r * cols + c - 1);
  if (c < cols - 1 && G.activo[r * cols + c + 1]) out.push(r * cols + c + 1);
  return out;
}

/* ---------- campo vectorial heurístico (m/s) ---------- */
function velocidadEnPunto(x, y) {
  const geo = flujo.geo, G = flujo.grid;
  if (!geo || !G) return { vx: 0, vy: 0 };
  const cfg = flujo.config, g = geo.g;
  const fan = cfg.fanSpeed, ang = cfg.fanAngle;
  const coanda = ang <= 8 && cfg.palletsMode === "espaciados";
  const cx = g.centroide[0], cy = g.centroide[1];
  const halfL = Math.max(0.5, g.largo / 2), halfW = Math.max(0.5, g.ancho / 2);
  const dx = (x - cx) / halfL, dy = (y - cy) / halfW;

  // 1) giro base horario alrededor del centro (lento en el ojo y en las esquinas)
  let bx = -dy, by = dx;
  const bm = Math.hypot(bx, by) || 1;
  bx /= bm; by /= bm;
  const rn = Math.min(1.25, Math.hypot(dx, dy));
  let perfil = rn < 0.32 ? 0.32 + 0.68 * (rn / 0.32) : 1;
  if (rn > 0.70) perfil = 1 - 0.64 * Math.min(1, (rn - 0.70) / 0.32);
  perfil = Math.max(0.36, perfil);
  let baseMul = perfil;
  if (coanda) {
    const dW = distanciaAParedFlujo(x, y, g.puntos);
    baseMul *= 1 + 0.45 * Math.exp(-dW / 0.55);
  }
  let vx = bx * VEL_BASE * fan * baseMul;
  let vy = by * VEL_BASE * fan * baseMul;

  // 2) chorros y succión de cada evaporador dentro de la planta
  for (const u of geo.equipos) {
    const eq = u.eq, tipo = eq.tipo;
    if (tipo === "tobera" || tipo === "piso") {
      const R = Math.max(0.28, eq.D * (tipo === "tobera" ? 0.62 : 0.95));
      const rx = x - u.x, ry = y - u.z;
      const d = Math.hypot(rx, ry) || 1e-6;
      const w = Math.exp(-Math.pow((d - R) / (R * 0.8), 2)) * fan;
      if (w > 0.02) {
        const spin = (tipo === "tobera" ? 1 : -1) * ((u.indice % 2) ? -1 : 1);
        const radial = d < R ? 1 : -1;
        const tx = -ry / d, ty = rx / d;
        vx += (tx * spin * 0.95 + (rx / d) * radial * 0.55) * w * 1.6;
        vy += (ty * spin * 0.95 + (ry / d) * radial * 0.55) * w * 1.6;
      }
      continue;
    }
    const sn = Math.sin(u.yaw), cs = Math.cos(u.yaw);
    const frentes = tipo === "biflujo" ? [[sn, cs], [-sn, -cs]] : [[sn, cs]];
    const frontOff = eq.P * 0.42;
    const qmil = clamp(eq.qFanReal / 1000, 0.3, 2.2);
    const alcanceBase = clamp(1.0 + 2.5 * qmil * Math.sqrt(fan), 1.0, Math.max(g.largo, g.ancho) * 0.98);
    const angFactor = ang <= 8 ? (coanda ? 1.25 : 1.05) : Math.max(0.32, 1 - (ang - 8) / 32);
    const jetLen = alcanceBase * angFactor;
    for (const [fx, fy] of frentes) {
      const rx = x - u.x, ry = y - u.z;
      const along = rx * fx + ry * fy - frontOff;
      const side = rx * (-fy) + ry * fx;
      const sAbs = Math.max(0, Math.abs(side) - eq.L * 0.5);
      if (along > -0.05) {
        const a = Math.max(0, along);
        const wLat = Math.exp(-Math.pow(sAbs / (0.16 + 0.10 * a), 2));
        const wAlong = Math.exp(-Math.pow(a / jetLen, 1.6));
        const wj = wLat * wAlong;
        if (wj > 0.012) {
          vx += fx * wj * VEL_JET * fan * 1.15;
          vy += fy * wj * VEL_JET * fan * 1.15;
        }
      }
      if (ang > 15 && along > 0.15 && along < jetLen + 0.6) {
        const k = clamp((ang - 15) / 18, 0, 1);
        const tx = u.x - fx * 0.5, ty = u.z - fy * 0.5;
        const r2x = x - tx, r2y = y - ty;
        const d2 = Math.hypot(r2x, r2y) || 1;
        const w2 = Math.exp(-Math.pow(sAbs / 0.7, 2)) * Math.exp(-Math.pow(along / (jetLen * 0.9), 2)) * k;
        vx += (-r2x / d2) * w2 * 1.2;
        vy += (-r2y / d2) * w2 * 1.2;
      }
    }
    if (tipo === "biflujo") {
      const rx = x - u.x, ry = y - u.z;
      const d = Math.hypot(rx, ry) || 1e-6;
      const R = Math.max(0.35, eq.L * 0.45);
      const w = Math.exp(-Math.pow((d - R) / (R * 0.8 + 0.15), 2)) * fan * 0.8;
      vx += (-rx / d) * w;
      vy += (-ry / d) * w;
    } else {
      const backX = u.x - sn * (frontOff + 0.06);
      const backY = u.z - cs * (frontOff + 0.06);
      const rx = x - backX, ry = y - backY;
      const d = Math.hypot(rx, ry) || 1e-6;
      const R = 1.35;
      if (d < R) {
        const enFrente = ((x - u.x) * sn + (y - u.z) * cs) > eq.P * 0.25;
        if (!enFrente) {
          const w = Math.exp(-Math.pow(d / (R * 0.62), 2)) * fan * VEL_SUCC * 1.2;
          vx += (-rx / d) * w;
          vy += (-ry / d) * w;
        }
      }
    }
  }

  // 3) puertas: infiltración o barrera de cortina
  if (cfg.doorOpen) {
    for (const pu of geo.puertas) {
      const rx = x - pu.mx, ry = y - pu.my;
      const along = rx * pu.nx + ry * pu.ny;
      const lat = rx * pu.ux + ry * pu.uy;
      const halfW = pu.ancho / 2;
      if (along <= -0.1) continue;
      if (cfg.airCurtain) {
        if (along < 0.7 && Math.abs(lat) < halfW + 0.25) {
          const w = Math.exp(-along / 0.3) * Math.exp(-Math.pow(Math.max(0, Math.abs(lat) - halfW) / 0.3, 2));
          const dir = lat >= 0 ? 1 : -1;
          vx += (pu.ux * dir * 1.1 + pu.nx * 0.25) * w * fan;
          vy += (pu.uy * dir * 1.1 + pu.ny * 0.25) * w * fan;
        }
      } else {
        const len = 2.1;
        if (along < len && Math.abs(lat) < halfW + 0.45) {
          const w = Math.exp(-Math.pow(along / len, 1.5)) *
            Math.exp(-Math.pow(Math.max(0, Math.abs(lat) - halfW) / (0.35 + along * 0.22), 2));
          vx += pu.nx * w * 0.85;
          vy += pu.ny * w * 0.85;
        }
      }
    }
  }

  // 4) obstáculos: pallets / carga
  for (const p of flujo.pallets) {
    const pad = 0.3;
    if (x < p.x - pad || x > p.x + p.w + pad || y < p.y - pad || y > p.y + p.h + pad) continue;
    const rx = x - p.cx, ry = y - p.cy;
    const d = Math.hypot(rx, ry) || 1e-6;
    if (x > p.x && x < p.x + p.w && y > p.y && y < p.y + p.h) {
      vx *= 0.12; vy *= 0.12;
    } else {
      const w = (1 - d / (Math.max(p.w, p.h) * 0.5 + pad)) * (p.bloqueado ? 1.3 : 0.8);
      vx += (rx / d) * w * 1.2;
      vy += (ry / d) * w * 1.2;
    }
  }

  const mag = Math.hypot(vx, vy);
  if (mag > 3.2) { vx *= 3.2 / mag; vy *= 3.2 / mag; }
  return { vx, vy };
}

/** Peso de enfriamiento (0..0.34) que inyecta el chorro frío en un punto. */
function pesoFrioEnPunto(x, y) {
  const geo = flujo.geo, cfg = flujo.config;
  if (!geo) return 0;
  const fan = cfg.fanSpeed;
  let wTotal = 0;
  for (const j of (flujo.jets || [])) {
    const dx = x - j.ox, dy = y - j.oy;
    const along = dx * j.fx + dy * j.fy;
    if (along < -0.08 || along > j.L) continue;
    const a = Math.max(0, along);
    const side = Math.abs(dx * (-j.fy) + dy * j.fx);
    const half = j.ancho * 0.5 + 0.24 + 0.17 * a;
    if (side > half) continue;
    const w = 0.17 * fan * Math.pow(1 - a / j.L, 0.8) * (1 - side / half);
    if (w > wTotal) wTotal = w;
  }
  // difusión radial de toberas y equipos de piso
  for (const u of geo.equipos) {
    const eq = u.eq, tipo = eq.tipo;
    if (tipo !== "tobera" && tipo !== "piso") continue;
    const R = tipo === "tobera" ? eq.D * 0.62 : Math.max(0.32, eq.L * 0.42);
    const d = Math.hypot(x - u.x, y - u.z);
    const w = Math.exp(-Math.pow((d - R) / (R * 0.6 + 0.16), 2)) * 0.15 * fan;
    if (w > wTotal) wTotal = w;
  }
  return Math.min(0.28, wTotal);
}

function recalcularCampoVelocidad() {
  const G = flujo.grid;
  if (!G) return;
  let vmax = 0;
  for (let r = 0; r < G.rows; r++) {
    for (let c = 0; c < G.cols; c++) {
      const i = r * G.cols + c;
      if (!G.activo[i]) { G.vx[i] = 0; G.vy[i] = 0; G.vel[i] = 0; G.jetW[i] = 0; continue; }
      const x = G.x0 + (c + 0.5) * G.cell, y = G.y0 + (r + 0.5) * G.cell;
      const v = velocidadEnPunto(x, y);
      G.vx[i] = v.vx; G.vy[i] = v.vy;
      const m = Math.hypot(v.vx, v.vy);
      G.vel[i] = m;
      G.jetW[i] = pesoFrioEnPunto(x, y);
      if (m > vmax) vmax = m;
    }
  }
  flujo.metricas.velMax = vmax;
}

/** Velocidad interpolada bilinealmente en la grilla. */
function velEn(x, y) {
  const G = flujo.grid;
  if (!G) return { vx: 0, vy: 0, mag: 0 };
  const gx = (x - G.x0) / G.cell - 0.5, gy = (y - G.y0) / G.cell - 0.5;
  const c = Math.floor(gx), r = Math.floor(gy);
  const tx = gx - c, ty = gy - r;
  let vx = 0, vy = 0, wsum = 0;
  for (let dr = 0; dr <= 1; dr++) {
    for (let dc = 0; dc <= 1; dc++) {
      const cc = c + dc, rr = r + dr;
      if (cc < 0 || rr < 0 || cc >= G.cols || rr >= G.rows) continue;
      const i = rr * G.cols + cc;
      if (!G.activo[i]) continue;
      const w = (dc ? tx : 1 - tx) * (dr ? ty : 1 - ty);
      vx += G.vx[i] * w; vy += G.vy[i] * w; wsum += w;
    }
  }
  if (wsum < 0.25) return { vx: 0, vy: 0, mag: 0 };
  vx /= wsum; vy /= wsum;
  return { vx, vy, mag: Math.hypot(vx, vy) };
}

/* ---------- mapas de la grilla: pallets, bocas frías, puertas, calores ---------- */
function actualizarMapasFlujo() {
  const G = flujo.grid;
  if (!G || !flujo.geo) return;
  const geo = flujo.geo, cfg = flujo.config;
  const bloq = cfg.palletsMode === "bloqueados";
  G.pallet.fill(-1);
  G.coil.fill(0);
  G.door.fill(0);

  // celdas ocupadas por pallets
  flujo.pallets.forEach((p, k) => {
    const c0 = Math.max(0, Math.floor((p.x - G.x0) / G.cell));
    const c1 = Math.min(G.cols - 1, Math.floor((p.x + p.w - G.x0) / G.cell));
    const r0 = Math.max(0, Math.floor((p.y - G.y0) / G.cell));
    const r1 = Math.min(G.rows - 1, Math.floor((p.y + p.h - G.y0) / G.cell));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const x = G.x0 + (c + 0.5) * G.cell, y = G.y0 + (r + 0.5) * G.cell;
        if (x >= p.x - 0.02 && x <= p.x + p.w + 0.02 && y >= p.y - 0.02 && y <= p.y + p.h + 0.02) {
          G.pallet[r * G.cols + c] = k;
        }
      }
    }
  });

  // bocas de descarga (frío) y puntos de succión (retorno)
  flujo.salidas = [];
  flujo.succiones = [];
  flujo.frentes = [];
  for (const u of geo.equipos) {
    const eq = u.eq, tipo = eq.tipo;
    const sn = Math.sin(u.yaw), cs = Math.cos(u.yaw);
    const rPin = Math.max(eq.D * 0.55, G.cell * 1.05);
    if (tipo === "tobera" || tipo === "piso") {
      const R = tipo === "tobera" ? eq.D * 0.62 : eq.L * 0.42;
      const nOut = tipo === "tobera" ? 6 : 4;
      for (let j = 0; j < nOut; j++) {
        const a = (j / nOut) * Math.PI * 2 + (u.indice || 0) * 0.4;
        flujo.salidas.push({ x: u.x + Math.cos(a) * R, y: u.z + Math.sin(a) * R, r: rPin, u, frente: null });
      }
      for (let j = 0; j < 6; j++) {
        const a = (j / 6) * Math.PI * 2 + 0.3;
        flujo.succiones.push({ x: u.x + Math.cos(a) * (R + 0.35), y: u.z + Math.sin(a) * (R + 0.35), r: 0.32 });
      }
      continue;
    }
    const frontOff = eq.P * 0.42;
    const frentes = tipo === "biflujo" ? [[sn, cs], [-sn, -cs]] : [[sn, cs]];
    for (const [fx, fy] of frentes) {
      const ox = u.x + fx * frontOff, oy = u.z + fy * frontOff;
      const qmil = clamp(eq.qFanReal / 1000, 0.3, 2.2);
      const fan = cfg.fanSpeed;
      const coanda = cfg.fanAngle <= 8 && bloq === false;
      const alcanceBase = clamp(1.0 + 2.5 * qmil * Math.sqrt(fan), 1.0, Math.max(geo.g.largo, geo.g.ancho) * 0.98);
      const angFactor = cfg.fanAngle <= 8 ? (coanda ? 1.25 : 1.05) : Math.max(0.32, 1 - (cfg.fanAngle - 8) / 32);
      flujo.frentes.push({ ox, oy, fx, fy, u, alcance: alcanceBase * angFactor, ancho: eq.L, P: eq.P });
      for (let j = 0; j < eq.nFans; j++) {
        const lx = -eq.L / 2 + eq.L * (j + 0.5) / eq.nFans;
        const px = u.x + lx * cs + fx * (frontOff + 0.02);
        const py = u.z - lx * sn + fy * (frontOff + 0.02);
        flujo.salidas.push({ x: px, y: py, r: rPin, u, frente: { x: ox, y: oy, fx, fy } });
      }
      // retorno en la cara trasera (o lateral en biflujo)
      if (tipo !== "biflujo") {
        const bx = u.x - fx * (frontOff + 0.08), by = u.z - fy * (frontOff + 0.08);
        flujo.succiones.push({ x: bx, y: by, r: 0.34 });
      }
    }
    if (tipo === "biflujo") {
      for (const s of [-1, 1]) {
        flujo.succiones.push({
          x: u.x + (-sn) * s * (eq.L * 0.5 + 0.12),
          y: u.z + cs * s * (eq.L * 0.5 + 0.12), r: 0.3,
        });
      }
    }
  }

  // chorros fríos: alcance real de cada frente de descarga (los pallets
  // apilados hasta el techo los cortan en el primer obstáculo)
  flujo.jets = [];
  {
    const ang = cfg.fanAngle;
    const coanda = ang <= 8 && !bloq;
    const angFactor = ang <= 8 ? (coanda ? 1.25 : 1.05) : Math.max(0.32, 1 - (ang - 8) / 32);
    for (const f of flujo.frentes) {
      const qmil = clamp(f.u.eq.qFanReal / 1000, 0.3, 2.2);
      let L = clamp(1.0 + 2.5 * qmil * Math.sqrt(cfg.fanSpeed), 1.0, Math.max(geo.g.largo, geo.g.ancho) * 0.98) * angFactor;
      if (bloq) {
        let hit = Infinity;
        const px = -f.fy, py = f.fx;
        for (const off of [-0.45, -0.2, 0, 0.2, 0.45]) {
          const lat = off * f.ancho;
          for (let s = 0.30; s < L; s += 0.12) {
            if (enAlgunPalletFlujo(f.ox + f.fx * s + px * lat, f.oy + f.fy * s + py * lat)) {
              hit = Math.min(hit, s);
              break;
            }
          }
        }
        if (hit < Infinity) L = Math.max(0.35, hit + 0.15);
      }
      flujo.jets.push({ ox: f.ox, oy: f.oy, fx: f.fx, fy: f.fy, L, ancho: f.ancho });
    }
  }

  // celdas de serpentín (frías): alrededor de cada boca de descarga
  for (const s of flujo.salidas) {
    const c0 = Math.max(0, Math.floor((s.x - s.r - G.x0) / G.cell));
    const c1 = Math.min(G.cols - 1, Math.floor((s.x + s.r - G.x0) / G.cell));
    const r0 = Math.max(0, Math.floor((s.y - s.r - G.y0) / G.cell));
    const r1 = Math.min(G.rows - 1, Math.floor((s.y + s.r - G.y0) / G.cell));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const i = r * G.cols + c;
        if (!G.activo[i]) continue;
        const x = G.x0 + (c + 0.5) * G.cell, y = G.y0 + (r + 0.5) * G.cell;
        if (Math.hypot(x - s.x, y - s.y) <= s.r) G.coil[i] = 1;
      }
    }
  }

  // borde (celdas activas junto a un muro)
  for (let r = 0; r < G.rows; r++) {
    for (let c = 0; c < G.cols; c++) {
      const i = r * G.cols + c;
      if (!G.activo[i]) { G.borde[i] = 0; continue; }
      const vec = celdasActivasVecinas(G, r, c);
      G.borde[i] = vec.length < 4 ? 1 : 0;
    }
  }

  // puertas abiertas: peso de infiltración por celda
  if (cfg.doorOpen) {
    for (const pu of geo.puertas) {
      const halfW = pu.ancho / 2;
      const reachN = cfg.airCurtain ? 0.8 : 2.3;
      const reachT = halfW + 1.1;
      const c0 = Math.max(0, Math.floor((pu.mx - reachT - G.x0) / G.cell));
      const c1 = Math.min(G.cols - 1, Math.floor((pu.mx + reachT - G.x0) / G.cell));
      const r0 = Math.max(0, Math.floor((pu.my - reachT - G.y0) / G.cell));
      const r1 = Math.min(G.rows - 1, Math.floor((pu.my + reachT - G.y0) / G.cell));
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const i = r * G.cols + c;
          if (!G.activo[i]) continue;
          const x = G.x0 + (c + 0.5) * G.cell, y = G.y0 + (r + 0.5) * G.cell;
          const rx = x - pu.mx, ry = y - pu.my;
          const along = rx * pu.nx + ry * pu.ny;
          const lat = rx * pu.ux + ry * pu.uy;
          let inf = 0;
          if (cfg.airCurtain) {
            if (along > -0.05 && along < 0.42 && Math.abs(lat) < halfW + 0.10) {
              inf = Math.exp(-along / 0.20);
            }
          } else {
            // infiltración concentrada en el umbral y su penacho inmediato
            const len = 1.15;
            if (along > -0.05 && along < len && Math.abs(lat) < halfW + 0.22 + along * 0.28) {
              const latAbs = Math.abs(lat);
              const wl = Math.exp(-Math.pow(Math.max(0, latAbs - halfW) / (0.22 + along * 0.24), 2));
              inf = Math.exp(-Math.pow(along / 0.72, 1.5)) * wl;
            }
          }
          if (inf > G.door[i]) G.door[i] = inf;
        }
      }
    }
  }

  // Fuentes de calor normalizadas al tamaño real del recinto: la suma de
  // calor por paso se reparte entre las celdas activas, de modo que el
  // equilibrio térmico no dependa del área del cuarto ni del nº de puertas.
  let nAct = 0, nBorde = 0, nPallet = 0, sumDoor = 0;
  for (let i = 0; i < G.n; i++) {
    if (!G.activo[i]) continue;
    nAct++;
    if (G.borde[i]) nBorde++;
    if (G.pallet[i] >= 0) nPallet++;
    sumDoor += G.door[i];
  }
  const baseTotal = nAct * 0.00052;
  const fracPallet = nPallet ? (bloq ? 0.55 : 0.30) : 0;
  const fracPuerta = cfg.doorOpen ? (cfg.airCurtain ? 0.10 : 0.85) : 0;
  G.calorBase = 0.00052;
  G.calorBorde = nBorde ? (0.22 * baseTotal) / nBorde : 0;
  G.calorPallet = nPallet ? (fracPallet * baseTotal) / nPallet : 0;
  G.calorPuerta = sumDoor > 0.01 ? (fracPuerta * baseTotal) / sumDoor : 0;
  G.modoBloq = bloq;
  let sumSrc = 0;
  for (let i = 0; i < G.n; i++) {
    if (!G.activo[i]) { G.src[i] = 0; continue; }
    let q = G.calorBase;
    if (G.borde[i]) q += G.calorBorde;
    if (G.pallet[i] >= 0) q += G.calorPallet;
    if (G.door[i] > 0) q += G.door[i] * G.calorPuerta;
    G.src[i] = q;
    sumSrc += q;
  }

  // Recirculación por el serpentín: cada celda intercambia una fracción de
  // su aire con el evaporador (vuelve a ~0.06). La eficacia E resume caudal
  // de ventiladores, ángulo de descarga, Coanda y obstrucción de la carga.
  const ang = cfg.fanAngle;
  const coanda = ang <= 8 && !bloq;
  const fanE = Math.pow(cfg.fanSpeed, 0.8);
  const angE = ang <= 8 ? (coanda ? 1.10 : 1.05) : Math.max(0.55, 1 - (ang - 8) / 60);
  const bloqE = bloq ? 0.88 : 1;
  const eqE = geo.equipos.length ? 1 : 0.30;
  const eficacia = fanE * angE * bloqE * eqE;
  G.ksink = 0.0069 * eficacia;
  G.Qrel = baseTotal > 0 ? sumSrc / baseTotal : 0;
  G.eficacia = eficacia;
}

/* ---------- líneas de corriente ---------- */
function trazarLineasFlujo() {
  const geo = flujo.geo;
  if (!geo || !flujo.grid) { flujo.lineas = []; return; }
  const G = flujo.grid;
  const pol = geo.g.puntos;
  const seeds = [];
  const addSeed = (x, y) => {
    if (!puntoDentroPoligono(x, y, pol)) return;
    for (const s of seeds) if (Math.hypot(s.x - x, s.y - y) < 0.35) return;
    if (seeds.length < 18) seeds.push({ x, y });
  };
  flujo.frentes.forEach((f) => {
    const px = -f.fy, py = f.fx;
    for (const lat of [-f.ancho * 0.3, 0, f.ancho * 0.3]) {
      addSeed(f.ox + f.fx * 0.14 + px * lat, f.oy + f.fy * 0.14 + py * lat);
    }
  });
  // semillas de barrido por el recinto
  const b = geo.g.bbox;
  for (const fy of [0.22, 0.5, 0.78]) {
    for (const fx of [0.12, 0.3, 0.5, 0.7, 0.88]) {
      addSeed(b.minX + (b.maxX - b.minX) * fx, b.minY + (b.maxY - b.minY) * fy);
    }
  }
  const lineas = [];
  for (const s of seeds) {
    let x = s.x, y = s.y;
    const pts = [{ x, y }];
    for (let k = 0; k < 150; k++) {
      const v = velEn(x, y);
      if (v.mag < 0.04) break;
      x += v.vx * 0.085;
      y += v.vy * 0.085;
      if (!puntoDentroPoligono(x, y, pol)) break;
      pts.push({ x, y });
      if (k > 35 && Math.hypot(x - s.x, y - s.y) < 0.2) break;
    }
    if (pts.length >= 8) lineas.push(pts);
  }
  flujo.lineas = lineas;
}

/* ---------- partículas ---------- */
function enAlgunPalletFlujo(x, y) {
  for (const p of flujo.pallets) {
    if (x > p.x && x < p.x + p.w && y > p.y && y < p.y + p.h) return p;
  }
  return null;
}

function crearParticulaFlujo(inicial) {
  const geo = flujo.geo, cfg = flujo.config;
  const pol = geo.g.puntos;
  if (cfg.doorOpen && geo.puertas.length && Math.random() < (cfg.airCurtain ? 0.05 : 0.22)) {
    const pu = geo.puertas[Math.floor(Math.random() * geo.puertas.length)];
    const lat = (Math.random() - 0.5) * pu.ancho * 0.9;
    const x = pu.mx + pu.ux * lat + pu.nx * 0.05;
    const y = pu.my + pu.uy * lat + pu.ny * 0.05;
    return {
      x, y, vx: pu.nx * 0.25, vy: pu.ny * 0.25,
      life: inicial ? Math.floor(Math.random() * 60) : 0,
      maxLife: 170 + Math.random() * 90, type: "hot", trail: [{ x, y }],
    };
  }
  let x = null, y = null;
  if (flujo.salidas.length && Math.random() < 0.8) {
    const s = flujo.salidas[Math.floor(Math.random() * flujo.salidas.length)];
    const jx = (Math.random() - 0.5) * 0.25, jy = (Math.random() - 0.5) * 0.25;
    x = s.x + jx; y = s.y + jy;
    if (s.frente) { x = s.frente.x + s.frente.fx * 0.18 + jx * 0.5; y = s.frente.y + s.frente.fy * 0.18 + jy * 0.5; }
  }
  let tries = 0;
  while ((x === null || !puntoDentroPoligono(x, y, pol)) && tries < 40) {
    tries++;
    const b = geo.g.bbox;
    x = b.minX + Math.random() * (b.maxX - b.minX);
    y = b.minY + Math.random() * (b.maxY - b.minY);
    if (enAlgunPalletFlujo(x, y)) { x = null; }
  }
  if (x === null) { x = geo.g.centroide[0]; y = geo.g.centroide[1]; }
  return {
    x, y, vx: 0, vy: 0,
    life: inicial ? Math.floor(Math.random() * 140) : 0,
    maxLife: 300 + Math.random() * 160, type: "cold",
    trail: [{ x, y }],
  };
}

function reiniciarParticulasFlujo() {
  const n = 150;
  flujo.particles = [];
  for (let i = 0; i < n; i++) flujo.particles.push(crearParticulaFlujo(true));
}

/* ---------- vista y paso físico ---------- */
function calcularVistaFlujo() {
  if (!flujo.geo) return;
  const g = flujo.geo.g, W = flujo.w, H = flujo.h;
  const m = Math.min(58, Math.max(26, W * 0.055));
  const spanX = Math.max(0.8, g.bbox.maxX - g.bbox.minX);
  const spanY = Math.max(0.8, g.bbox.maxY - g.bbox.minY);
  const escala = Math.max(4, Math.min((W - 2 * m) / spanX, (H - 2 * m - 16) / spanY));
  flujo.vista = {
    escala,
    ox: W / 2,
    oy: H / 2 - 8,
    cx: (g.bbox.minX + g.bbox.maxX) / 2,
    cy: (g.bbox.minY + g.bbox.maxY) / 2,
  };
}

function aPantallaFlujo(p) {
  const v = flujo.vista;
  return { x: v.ox + (p.x - v.cx) * v.escala, y: v.oy + (p.y - v.cy) * v.escala };
}

function aMundoFlujo(sx, sy) {
  const v = flujo.vista;
  return { x: v.cx + (sx - v.ox) / v.escala, y: v.cy + (sy - v.oy) / v.escala };
}

function redimensionarFlujo(forzar) {
  if (!flujo.canvas) return;
  const r = flujo.canvas.getBoundingClientRect();
  const w = Math.round(r.width || 0), h = Math.round(r.height || 0);
  if (w < 20 || h < 20) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (!forzar && w === flujo.w && h === flujo.h && dpr === flujo.dpr) return;
  flujo.dpr = dpr; flujo.w = w; flujo.h = h;
  flujo.canvas.width = Math.round(w * dpr);
  flujo.canvas.height = Math.round(h * dpr);
  if (flujo.geo) calcularVistaFlujo();
}

function muestrearTempFlujo(px, py, tmp, fallback) {
  const G = flujo.grid;
  const gx = (px - G.x0) / G.cell - 0.5, gy = (py - G.y0) / G.cell - 0.5;
  const c = Math.floor(gx), r = Math.floor(gy);
  const tx = gx - c, ty = gy - r;
  let val = 0, wsum = 0;
  for (let dr = 0; dr <= 1; dr++) {
    for (let dc = 0; dc <= 1; dc++) {
      const cc = c + dc, rr = r + dr;
      if (cc < 0 || rr < 0 || cc >= G.cols || rr >= G.rows) continue;
      const i = rr * G.cols + cc;
      if (!G.activo[i]) continue;
      const w = (dc ? tx : 1 - tx) * (dr ? ty : 1 - ty);
      val += tmp[i] * w; wsum += w;
    }
  }
  if (wsum < 0.2) return tmp[fallback];
  return val / wsum;
}

function tempEnPuntoFlujo(x, y) {
  const G = flujo.grid;
  if (!G) return null;
  const c0 = Math.round((x - G.x0) / G.cell - 0.5), r0 = Math.round((y - G.y0) / G.cell - 0.5);
  let best = -1, bd = Infinity;
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const c = c0 + dc, r = r0 + dr;
      if (c < 0 || r < 0 || c >= G.cols || r >= G.rows) continue;
      const i = r * G.cols + c;
      if (!G.activo[i] || G.coil[i]) continue;
      const d = dc * dc + dr * dr;
      if (d < bd) { bd = d; best = i; }
    }
  }
  return best >= 0 ? G.temp[best] : null;
}

function pasoParticulasFlujo() {
  const geo = flujo.geo, cfg = flujo.config;
  const pol = geo.poligono;
  const ps = flujo.particles;
  for (let k = 0; k < ps.length; k++) {
    const p = ps[k];
    p.life++;
    if (p.type === "hot") {
      const v = velEn(p.x, p.y);
      if (cfg.airCurtain) {
        p.vx = p.vx * 0.7 + v.vx * 0.3;
        p.vy = p.vy * 0.7 + v.vy * 0.3;
        p.life += 3.4;
      } else {
        p.vx = p.vx * 0.86 + v.vx * 0.14;
        p.vy = p.vy * 0.86 + v.vy * 0.14;
      }
      p.x += p.vx * DT_PART; p.y += p.vy * DT_PART;
      if (p.life > p.maxLife || !puntoDentroPoligono(p.x, p.y, pol) || (cfg.airCurtain && p.life > 46)) {
        ps[k] = crearParticulaFlujo(false);
        continue;
      }
    } else {
      const v = velEn(p.x, p.y);
      p.vx = p.vx * 0.72 + v.vx * 0.28;
      p.vy = p.vy * 0.72 + v.vy * 0.28;
      let nx = p.x + p.vx * DT_PART, ny = p.y + p.vy * DT_PART;
      if (!puntoDentroPoligono(nx, ny, pol) || enAlgunPalletFlujo(nx, ny)) {
        p.vx = -p.vx * 0.25 + (Math.random() - 0.5) * 0.35;
        p.vy = -p.vy * 0.25 + (Math.random() - 0.5) * 0.35;
        nx = p.x; ny = p.y;
      }
      p.x = nx; p.y = ny;
      if (p.life > 40 && flujo.succiones.length) {
        let reciclar = false;
        for (const s of flujo.succiones) {
          if (Math.hypot(p.x - s.x, p.y - s.y) < s.r) { reciclar = true; break; }
        }
        if (reciclar) { ps[k] = crearParticulaFlujo(false); continue; }
      }
      if (p.life > p.maxLife) { ps[k] = crearParticulaFlujo(false); continue; }
    }
    const tr = p.trail;
    tr.push({ x: p.x, y: p.y });
    if (tr.length > 26) tr.shift();
  }
}

function pasoFlujo() {
  const G = flujo.grid, geo = flujo.geo;
  if (!G || !geo) return;
  flujo.t += 0.016;
  const tmp = G.temp, nxt = G.next;
  const cols = G.cols, rows = G.rows;
  const ksink = G.ksink || 0.004;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (!G.activo[i]) { nxt[i] = 0; continue; }
      if (G.coil[i]) { nxt[i] = 0.05; continue; }
      let val = tmp[i] * 0.60;
      if (r > 0 && G.activo[i - cols]) val += tmp[i - cols] * 0.10; else val += tmp[i] * 0.10;
      if (r < rows - 1 && G.activo[i + cols]) val += tmp[i + cols] * 0.10; else val += tmp[i] * 0.10;
      if (c > 0 && G.activo[i - 1]) val += tmp[i - 1] * 0.10; else val += tmp[i] * 0.10;
      if (c < cols - 1 && G.activo[i + 1]) val += tmp[i + 1] * 0.10; else val += tmp[i] * 0.10;

      if (G.vel[i] > 0.02) {
        const x = G.x0 + (c + 0.5) * G.cell, y = G.y0 + (r + 0.5) * G.cell;
        const tA = muestrearTempFlujo(x - G.vx[i] * DT_ADV, y - G.vy[i] * DT_ADV, tmp, i);
        val = val * 0.52 + tA * 0.48;
      }

      // paso por el evaporador (recirculación efectiva del recinto)
      val += ksink * (0.06 - val);
      val += G.src[i];
      // inyección de frío a lo largo del chorro de descarga
      const wFrio = G.jetW[i];
      if (wFrio > 0.001) val = val * (1 - wFrio) + 0.06 * wFrio;
      nxt[i] = val < 0.03 ? 0.03 : (val > 1 ? 1 : val);
    }
  }
  G.temp = nxt;
  G.next = tmp;
  flujo.grid.temp = G.temp;
  flujo.grid.next = G.next;
  pasoParticulasFlujo();
}

function calcularMetricasFlujo() {
  const G = flujo.grid, geo = flujo.geo;
  if (!G || !geo) return;
  const cfg = flujo.config;
  const vDead = 0.28 * (0.7 + 0.3 * cfg.fanSpeed);
  let sum = 0, sum2 = 0, n = 0, dead = 0, total = 0;
  for (let i = 0; i < G.n; i++) {
    if (!G.activo[i] || G.coil[i]) continue;
    const t = G.temp[i];
    const enPallet = G.pallet[i] >= 0;
    // la carga apilada hasta el techo deja sin ventilación su volumen; con
    // pallets espaciados el aire circula entre ellos y solo cuenta la velocidad
    const estanca = (enPallet && G.modoBloq) || G.vel[i] < vDead;
    sum += t; sum2 += t * t; n++;
    total++;
    if (estanca || t > 0.60) dead++;
  }
  if (!n) return;
  const meanNorm = sum / n;
  const std = Math.sqrt(Math.max(0, sum2 / n - meanNorm * meanNorm));

  // temperatura del aire que retorna al evaporador
  let retSum = 0, retN = 0;
  for (const u of geo.equipos) {
    const eq = u.eq;
    const sn = Math.sin(u.yaw), cs = Math.cos(u.yaw);
    const pts = [];
    if (eq.tipo === "biflujo" || eq.tipo === "tobera" || eq.tipo === "piso") {
      const R = Math.max(0.35, (eq.tipo === "biflujo" ? eq.L * 0.5 : eq.D * 0.62) + 0.35);
      for (let j = 0; j < 8; j++) {
        const a = (j / 8) * Math.PI * 2;
        pts.push({ x: u.x + Math.cos(a) * R, y: u.z + Math.sin(a) * R });
      }
    } else {
      const back = eq.P * 0.42 + 0.3;
      for (const d of [0, 0.3, 0.6]) {
        for (const lat of [-0.25, 0, 0.25]) {
          pts.push({ x: u.x - sn * (back + d) - cs * lat, y: u.z - cs * (back + d) + sn * lat });
        }
      }
    }
    for (const p of pts) {
      if (!puntoDentroPoligono(p.x, p.y, geo.poligono)) continue;
      const tv = tempEnPuntoFlujo(p.x, p.y);
      if (tv !== null) { retSum += tv; retN++; }
    }
  }
  const retMean = retN ? retSum / retN : meanNorm;
  const retFis = clamp(((meanNorm - retMean) / Math.max(meanNorm, 0.05)) * 100, 0, 100);

  const bloq = cfg.palletsMode === "bloqueados";
  let heur = 0;
  if (cfg.fanAngle > 15) heur += (cfg.fanAngle - 15) * 2.4;
  if (bloq) heur += 30;
  if (cfg.fanSpeed < 0.85) heur += 18;
  if (!geo.equipos.length) heur += 45;
  if (cfg.doorOpen && !cfg.airCurtain) heur += 8;
  heur = clamp(heur, 0, 100);

  const m = flujo.metricas;
  m.meanNorm = meanNorm;
  m.std = std;
  m.tempMedia = geo.Tsup + meanNorm * (geo.Text - geo.Tsup);
  m.uniformidad = clamp(Math.round((1 - std * 2.3) * 100), 20, 99);
  m.zonasMuertas = clamp(Math.round((dead / Math.max(1, total)) * 140), 0, 100);
  m.cortocircuito = clamp(Math.round(heur * 0.65 + retFis * 0.35), 0, 100);
  m.muertaFrac = dead / Math.max(1, total);
  m.retorno = retN ? geo.Tsup + retMean * (geo.Text - geo.Tsup) : m.tempMedia;
  m.retornoFis = retFis;
  m.heur = heur;
}

function actualizarHeatFlujo() {
  const G = flujo.grid, off = flujo.off;
  if (!G || !off) return;
  const data = off.img.data;
  for (let i = 0; i < G.n; i++) {
    const k = i * 4;
    if (!G.activo[i]) { data[k + 3] = 0; continue; }
    const [r, g, b] = tempFlujoRGB(G.temp[i]);
    data[k] = r; data[k + 1] = g; data[k + 2] = b; data[k + 3] = 248;
  }
  off.ctx.putImageData(off.img, 0, 0);
}

/* ---------- ajuste a la planta real ---------- */
function iniciarCampoTermicoFlujo() {
  const G = flujo.grid;
  if (!G) return;
  const base = 0.17;
  for (let i = 0; i < G.n; i++) {
    if (!G.activo[i]) { G.temp[i] = 0; G.next[i] = 0; continue; }
    G.temp[i] = G.coil[i] ? 0.05 : clamp(base + (Math.random() - 0.5) * 0.04, 0.03, 1);
    G.next[i] = G.temp[i];
  }
  flujo.t = 0;
}

/** Reaplica pallets, mapas, campo de velocidad, líneas y partículas tras un cambio de escenario. */
function reconfigurarFlujo(reiniciarCampo) {
  if (!flujo.geo || !flujo.grid) return;
  flujo.pallets = generarPalletsFlujo();
  actualizarMapasFlujo();
  recalcularCampoVelocidad();
  trazarLineasFlujo();
  if (reiniciarCampo) iniciarCampoTermicoFlujo();
  reiniciarParticulasFlujo();
  for (let k = 0; k < 150; k++) pasoFlujo();
  calcularMetricasFlujo();
  actualizarDetalleFlujo();
  actualizarHUD();
  dibujarFlujo();
}

/**
 * Ajusta toda la simulación (grilla, malla térmica, campo de velocidad y
 * vista) a la planta, puertas y evaporadores actuales del proyecto.
 */
function ajustarFlujo(g, H, manual) {
  if (!flujo.canvas) return;
  if (!flujo.w || !flujo.h) redimensionarFlujo(true);
  const Hh = H || estado.alto || 2.10;
  const c = calcularCarga(g, Hh);
  const todos = equiposPlanta(g, Hh);
  const equipos = todos.filter((u) => !u.fuera);
  const Tint = c.Tint, Text = c.Text;
  const Tsup = Tint - Math.max(2, c.deltaTaire);
  flujo.geo = {
    g,
    poligono: g.puntos.map((p) => ({ x: p.x, y: p.y })),
    H: Hh,
    equipos,
    equiposFuera: todos.length - equipos.length,
    puertas: puertasFlujo(g),
    Tint, Text, Tsup, deltaT: c.deltaTaire,
    caudal: c.caudal_m3_h,
    tipo: c.tipo,
    etiqTipo: c.etiqTipo,
    forma: etiquetaForma(g),
    nVentiladores: equipos.reduce((s, u) => s + u.eq.nFans, 0),
  };
  flujo.geoDirty = false;
  flujo.metricas = { tempMedia: 0, uniformidad: 90, cortocircuito: 0, zonasMuertas: 0, velMax: 0, retorno: 0, retornoFis: 0 };
  construirGrillaFlujo();
  flujo.pallets = generarPalletsFlujo();
  actualizarMapasFlujo();
  iniciarCampoTermicoFlujo();
  recalcularCampoVelocidad();
  trazarLineasFlujo();
  reiniciarParticulasFlujo();
  for (let k = 0; k < 200; k++) pasoFlujo();
  calcularMetricasFlujo();
  if (flujo.w > 20) calcularVistaFlujo();
  flujo.ajustado = true;
  if (manual) {
    flujo.avisoAjuste = `✅ Simulación ajustada a la planta: ${fmt(g.largo, 2)} × ${fmt(g.ancho, 2)} m · ${fmt(g.area, 1)} m² · H ${fmt(Hh, 2)} m · ${equipos.length} equipo(s)`;
    flujo.avisoHasta = (typeof performance !== "undefined" ? performance.now() : Date.now()) + 5000;
  }
  actualizarDetalleFlujo();
  actualizarHUD();
  dibujarFlujo();
}

/** Llamado desde reconstruirTodo(): marca la simulación como desactualizada y la reajusta si está visible. */
function notificarCambioPlantaFlujo() {
  if (flujo.visible && flujo.canvas) {
    try { ajustarFlujo(geometriaTermica(), estado.alto, false); } catch (err) { console.error("Flujo:", err); }
  } else {
    flujo.geoDirty = true;
    const res = document.getElementById("flujoResumen");
    if (res) res.textContent = "La planta cambió: pulsa «Ajustar a la planta actual» al abrir esta sección.";
  }
}

/* ---------- dibujo en canvas ---------- */
function rectRedondeadoFlujo(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

function rutaPoligonoFlujo(ctx) {
  const pol = flujo.geo.poligono;
  ctx.beginPath();
  for (let i = 0; i < pol.length; i++) {
    const s = aPantallaFlujo(pol[i]);
    if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
  }
  ctx.closePath();
}

function etiquetaFlujo(ctx, x, y, texto, color) {
  const W = flujo.w, H = flujo.h;
  ctx.font = "600 11px system-ui, sans-serif";
  const tw = ctx.measureText(texto).width;
  const bw = tw + 16, bh = 20;
  const bx = clamp(x - bw / 2, 6, Math.max(6, W - bw - 6));
  const by = clamp(y - bh / 2, 6, Math.max(6, H - bh - 6));
  ctx.fillStyle = "rgba(11,17,32,0.88)";
  rectRedondeadoFlujo(ctx, bx, by, bw, bh, 5);
  ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.fillStyle = "#f8fafc";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(texto, bx + bw / 2, by + bh / 2 + 0.5);
  return { bx, by, bw, bh };
}

function dibujarFlechaFlujo(ctx, x1, y1, x2, y2, color, lw, cabeza) {
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const c = cabeza || 6;
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = lw || 1.5; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - c * Math.cos(ang - 0.45), y2 - c * Math.sin(ang - 0.45));
  ctx.lineTo(x2 - c * Math.cos(ang + 0.45), y2 - c * Math.sin(ang + 0.45));
  ctx.closePath(); ctx.fill();
  ctx.lineCap = "butt";
}

function dibujarPlumasFlujo(ctx) {
  const cap = flujo.capas;
  if (!flujo.frentes.length) return;
  const esc = flujo.vista.escala;
  ctx.save();
  rutaPoligonoFlujo(ctx);
  ctx.clip();
  for (const f of flujo.frentes) {
    const len = Math.max(0.45, f.alcance * 0.92);
    const px = -f.fy, py = f.fx;
    const hw = f.ancho / 2 + 0.1;
    const P = (lx, lz) => aPantallaFlujo({ x: f.ox + f.fx * lz + px * lx, y: f.oy + f.fy * lz + py * lx });
    const p0 = P(-hw, 0), p1 = P(hw, 0), p2 = P(hw * 2.1, len), p3 = P(-hw * 2.1, len);
    const fin = P(0, len);
    const gr = ctx.createLinearGradient((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, fin.x, fin.y);
    const a0 = cap.heat ? 0.30 : 0.22;
    gr.addColorStop(0, `rgba(56,189,248,${a0})`);
    gr.addColorStop(0.5, `rgba(56,189,248,${a0 * 0.45})`);
    gr.addColorStop(1, "rgba(56,189,248,0)");
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y);
    ctx.closePath();
    ctx.fillStyle = gr; ctx.fill();
    // borde de la pluma
    ctx.strokeStyle = "rgba(125,211,252,0.28)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p3.x, p3.y); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
    // punta de flecha al final del alcance
    if (esc > 8) {
      const pa = P(0, len * 0.78), pb = P(0, len);
      dibujarFlechaFlujo(ctx, pa.x, pa.y, pb.x, pb.y, "rgba(125,211,252,0.55)", 1.4, 5.5);
    }
  }
  ctx.restore();
}

function dibujarLineasFlujo(ctx) {
  if (!flujo.lineas.length) return;
  const cap = flujo.capas;
  const dash = (flujo.t * 46) % 14;
  ctx.lineJoin = "round";
  for (const pts of flujo.lineas) {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const s = aPantallaFlujo(pts[i]);
      if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
    }
    ctx.strokeStyle = "rgba(186,230,253,0.30)";
    ctx.lineWidth = 1.3;
    ctx.setLineDash([7, 7]);
    ctx.lineDashOffset = -dash;
    ctx.stroke();
  }
  ctx.setLineDash([]);
  if (cap.arrows) {
    ctx.fillStyle = "rgba(224,242,254,0.82)";
    for (const pts of flujo.lineas) {
      for (const frac of [0.38, 0.76]) {
        const idx = Math.floor(pts.length * frac);
        if (idx < 1 || idx >= pts.length - 1) continue;
        const p1 = aPantallaFlujo(pts[idx - 1]);
        const p2 = aPantallaFlujo(pts[idx + 1]);
        const h = aPantallaFlujo(pts[idx]);
        const ang = Math.atan2(p2.y - p1.y, p2.x - p1.x);
        ctx.beginPath();
        ctx.moveTo(h.x + Math.cos(ang) * 6.5, h.y + Math.sin(ang) * 6.5);
        ctx.lineTo(h.x + Math.cos(ang + 2.5) * 5.5, h.y + Math.sin(ang + 2.5) * 5.5);
        ctx.lineTo(h.x + Math.cos(ang - 2.5) * 5.5, h.y + Math.sin(ang - 2.5) * 5.5);
        ctx.closePath(); ctx.fill();
      }
    }
  }
}

function dibujarFlechasFlujo(ctx) {
  const G = flujo.grid, esc = flujo.vista.escala;
  if (!G) return;
  const paso = Math.max(3, Math.round(46 / (G.cell * esc)));
  const ini = Math.floor(paso / 2);
  ctx.lineCap = "round";
  for (let r = ini; r < G.rows; r += paso) {
    for (let c = ini; c < G.cols; c += paso) {
      const i = r * G.cols + c;
      if (!G.activo[i] || G.pallet[i] >= 0) continue;
      const m = G.vel[i];
      if (m < 0.12) continue;
      const s = aPantallaFlujo({ x: G.x0 + (c + 0.5) * G.cell, y: G.y0 + (r + 0.5) * G.cell });
      const ux = G.vx[i] / m, uy = G.vy[i] / m;
      const L = 7 + Math.min(1, m / 2.5) * 9;
      const ax = s.x + ux * L * 0.55, ay = s.y + uy * L * 0.55;
      const col = m > 1.6 ? "rgba(125,211,252,0.62)" : "rgba(148,197,255,0.34)";
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(s.x - ux * L * 0.45, s.y - uy * L * 0.45);
      ctx.lineTo(ax, ay);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ax + ux * 4, ay + uy * 4);
      ctx.lineTo(ax - ux * 2.5 - uy * 2.4, ay - uy * 2.5 + ux * 2.4);
      ctx.lineTo(ax - ux * 2.5 + uy * 2.4, ay - uy * 2.5 - ux * 2.4);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.lineCap = "butt";
}

function dibujarPalletsFlujo(ctx) {
  for (const p of flujo.pallets) {
    const s0 = aPantallaFlujo({ x: p.x, y: p.y });
    const s1 = aPantallaFlujo({ x: p.x + p.w, y: p.y + p.h });
    const w = s1.x - s0.x, h = s1.y - s0.y;
    rectRedondeadoFlujo(ctx, s0.x, s0.y, w, h, Math.min(4, w * 0.14));
    ctx.fillStyle = p.bloqueado ? "rgba(30,41,59,0.92)" : "rgba(30,41,59,0.82)";
    ctx.fill();
    ctx.strokeStyle = p.bloqueado ? "#f59e0b" : "#7b8ca6";
    ctx.lineWidth = 1.4; ctx.stroke();
    ctx.fillStyle = p.bloqueado ? "rgba(180,83,9,0.9)" : "rgba(100,116,139,0.75)";
    ctx.fillRect(s0.x + 2, s1.y - Math.min(5, h * 0.16), w - 4, Math.min(4, h * 0.13));
    if (p.bloqueado) {
      ctx.strokeStyle = "rgba(245,158,11,0.35)"; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let k = 1; k < 3; k++) {
        const lx = s0.x + (w * k) / 3;
        ctx.moveTo(lx, s0.y + 2); ctx.lineTo(lx, s1.y - 3);
      }
      ctx.stroke();
    }
  }
}

function dibujarEquiposFlujo(ctx) {
  const geo = flujo.geo, cfg = flujo.config, esc = flujo.vista.escala, t = flujo.t;
  for (const u of geo.equipos) {
    const eq = u.eq, cs = Math.cos(u.yaw), sn = Math.sin(u.yaw);
    const pt = (lx, lz) => aPantallaFlujo({ x: u.x + lx * cs + lz * sn, y: u.z - lx * sn + lz * cs });
    const hx = eq.L / 2, hz = eq.P / 2;
    if (eq.tipo === "tobera") {
      const R = Math.max(4, eq.D * 0.62 * esc);
      const c = aPantallaFlujo({ x: u.x, y: u.z });
      ctx.beginPath(); ctx.arc(c.x, c.y, R, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(30,41,59,0.96)"; ctx.fill();
      ctx.strokeStyle = "#c084fc"; ctx.lineWidth = 1.6; ctx.stroke();
      const ang = t * 11 * cfg.fanSpeed * ((u.indice % 2) ? -1 : 1);
      ctx.strokeStyle = "#7dd3fc"; ctx.lineWidth = 1.4; ctx.beginPath();
      for (let b = 0; b < 3; b++) {
        const a = ang + (b * Math.PI * 2) / 3;
        ctx.moveTo(c.x, c.y);
        ctx.lineTo(c.x + Math.cos(a) * R * 0.8, c.y + Math.sin(a) * R * 0.8);
      }
      ctx.stroke();
    } else {
      const c0 = pt(-hx, -hz), c1 = pt(hx, -hz), c2 = pt(hx, hz), c3 = pt(-hx, hz);
      ctx.beginPath();
      ctx.moveTo(c0.x, c0.y); ctx.lineTo(c1.x, c1.y); ctx.lineTo(c2.x, c2.y); ctx.lineTo(c3.x, c3.y);
      ctx.closePath();
      ctx.fillStyle = "rgba(30,41,59,0.96)"; ctx.fill();
      ctx.strokeStyle = "#c084fc"; ctx.lineWidth = 1.6; ctx.stroke();
      const frentes = eq.tipo === "biflujo" ? [0.40, -0.40] : [0.40];
      const rFan = Math.max(2.2, eq.D * 0.42 * esc);
      frentes.forEach((fz) => {
        for (let j = 0; j < eq.nFans; j++) {
          const lx = -hx + (eq.L * (j + 0.5)) / eq.nFans;
          const p = pt(lx, eq.P * fz);
          ctx.beginPath(); ctx.arc(p.x, p.y, rFan, 0, Math.PI * 2);
          ctx.fillStyle = "#0b1120"; ctx.fill();
          ctx.strokeStyle = "#7dd3fc"; ctx.lineWidth = 1.2; ctx.stroke();
          const a0 = t * 13 * cfg.fanSpeed * (((j + (u.indice || 0)) % 2) ? -1 : 1);
          ctx.beginPath();
          ctx.moveTo(p.x - Math.cos(a0) * rFan * 0.8, p.y - Math.sin(a0) * rFan * 0.8);
          ctx.lineTo(p.x + Math.cos(a0) * rFan * 0.8, p.y + Math.sin(a0) * rFan * 0.8);
          ctx.stroke();
        }
      });
    }
    if (flujo.capas.labels) {
      const c = pt(0, 0);
      ctx.font = "bold 9px system-ui, sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.lineWidth = 3; ctx.strokeStyle = "rgba(11,17,32,0.92)";
      ctx.strokeText(`E${(u.indice ?? 0) + 1}`, c.x, c.y);
      ctx.fillStyle = "#f5d0fe";
      ctx.fillText(`E${(u.indice ?? 0) + 1}`, c.x, c.y);
    }
  }
}

function dibujarParticulasFlujo(ctx) {
  const ps = flujo.particles;
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i], tr = p.trail;
    if (tr.length >= 2) {
      ctx.beginPath();
      const s0 = aPantallaFlujo(tr[0]);
      ctx.moveTo(s0.x, s0.y);
      for (let k = 1; k < tr.length; k++) {
        const s = aPantallaFlujo(tr[k]);
        ctx.lineTo(s.x, s.y);
      }
      ctx.strokeStyle = p.type === "hot"
        ? "rgba(254,202,202,0.62)"
        : (i % 4 === 0 ? "rgba(125,211,252,0.48)" : "rgba(224,242,254,0.24)");
      ctx.lineWidth = p.type === "hot" ? 2 : 1.5;
      ctx.stroke();
    }
    const h = aPantallaFlujo({ x: p.x, y: p.y });
    ctx.beginPath();
    ctx.arc(h.x, h.y, p.type === "hot" ? 2.3 : 2, 0, Math.PI * 2);
    ctx.fillStyle = p.type === "hot" ? "#f87171" : "#38bdf8";
    ctx.fill();
  }
  ctx.lineCap = "butt";
}

function dibujarPuertasFlujo(ctx, wallPx) {
  const geo = flujo.geo, cfg = flujo.config, esc = flujo.vista.escala;
  for (const pu of geo.puertas) {
    const a = aPantallaFlujo({ x: pu.x1, y: pu.y1 });
    const b = aPantallaFlujo({ x: pu.x2, y: pu.y2 });
    // abrir el hueco en el muro
    ctx.strokeStyle = "#0d1729"; ctx.lineWidth = wallPx + 1; ctx.lineCap = "butt";
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    if (cfg.doorOpen) {
      if (cfg.airCurtain) {
        const o = aPantallaFlujo({ x: pu.mx + pu.nx * 0.12 - pu.ux * pu.ancho / 2, y: pu.my + pu.ny * 0.12 - pu.uy * pu.ancho / 2 });
        const e = aPantallaFlujo({ x: pu.mx + pu.nx * 0.12 + pu.ux * pu.ancho / 2, y: pu.my + pu.ny * 0.12 + pu.uy * pu.ancho / 2 });
        const gr = ctx.createLinearGradient(o.x, o.y, e.x, e.y);
        gr.addColorStop(0, "rgba(52,211,153,0.15)");
        gr.addColorStop(0.5, "rgba(52,211,153,0.9)");
        gr.addColorStop(1, "rgba(52,211,153,0.15)");
        ctx.strokeStyle = gr; ctx.lineWidth = Math.max(4, Math.min(9, esc * 0.16)); ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(e.x, e.y); ctx.stroke();
        ctx.lineCap = "butt";
      } else {
        ctx.strokeStyle = "rgba(239,68,68,0.92)"; ctx.lineWidth = Math.max(3.5, wallPx * 0.55);
        ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        ctx.setLineDash([]);
        const m = aPantallaFlujo({ x: pu.mx, y: pu.my });
        const m2 = aPantallaFlujo({ x: pu.mx + pu.nx * 0.75, y: pu.my + pu.ny * 0.75 });
        dibujarFlechaFlujo(ctx, m.x, m.y, m2.x, m2.y, "rgba(248,113,113,0.9)", 2, 7);
      }
    } else {
      ctx.strokeStyle = "#0f1a2e"; ctx.lineWidth = wallPx + 1;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
}

function dibujarEtiquetasFlujo(ctx) {
  const geo = flujo.geo, cfg = flujo.config, esc = flujo.vista.escala;
  const g = geo.g;

  // cotas de cada pared
  const cen = aPantallaFlujo({ x: g.centroide[0], y: g.centroide[1] });
  ctx.font = "600 10px system-ui, sans-serif";
  for (let i = 0; i < g.puntos.length; i++) {
    const a = aPantallaFlujo(g.puntos[i]);
    const b = aPantallaFlujo(g.puntos[(i + 1) % g.puntos.length]);
    let nx = -(b.y - a.y), ny = b.x - a.x;
    const L = Math.hypot(nx, ny) || 1;
    nx /= L; ny /= L;
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    if ((mx - cen.x) * nx + (my - cen.y) * ny < 0) { nx = -nx; ny = -ny; }
    const off = 18;
    const txt = `${fmt(g.lados[i], 2)} m`;
    const tw = ctx.measureText(txt).width;
    const lx = clamp(mx + nx * off, tw / 2 + 5, flujo.w - tw / 2 - 5);
    const ly = clamp(my + ny * off, 10, flujo.h - 10);
    ctx.fillStyle = "rgba(11,17,32,0.82)";
    ctx.fillRect(lx - tw / 2 - 3, ly - 7, tw + 6, 14);
    ctx.fillStyle = "#7dd3fc"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(txt, lx, ly);
  }

  // etiqueta de cada evaporador
  for (const u of geo.equipos) {
    const eq = u.eq;
    const c = aPantallaFlujo({ x: u.x, y: u.z });
    const cs = Math.cos(u.yaw), sn = Math.sin(u.yaw);
    const fz = eq.tipo === "tobera" ? 0.5 : eq.tipo === "biflujo" ? 0.2 : 0.3;
    const top = aPantallaFlujo({ x: u.x + (-sn) * 0 + sn * fz, y: u.z + cs * fz });
    const sep = Math.max(16, (eq.P / 2) * esc + 14);
    const dir = c.y > flujo.h * 0.42 ? -1 : 1;
    const txt = `E${(u.indice ?? 0) + 1} · ${eq.corto} · ${fmt(eq.qUnidad, 0)} m³/h`;
    etiquetaFlujo(ctx, c.x, clamp(top.y + dir * sep, 16, flujo.h - 16), txt, "#c084fc");
  }

  // etiqueta de puertas
  geo.puertas.forEach((pu, k) => {
    const p = aPantallaFlujo({ x: pu.mx - pu.nx * 0.42, y: pu.my - pu.ny * 0.42 });
    const estado = !cfg.doorOpen ? "cerrada" : (cfg.airCurtain ? "cortina" : "abierta");
    const col = !cfg.doorOpen ? "#38bdf8" : (cfg.airCurtain ? "#34d399" : "#f87171");
    etiquetaFlujo(ctx, p.x, p.y, `Puerta ${k + 1} · ${estado}`, col);
  });

  // llamada inferior según escenario
  const bloq = cfg.palletsMode === "bloqueados";
  let callout, col = "#38bdf8";
  if (!geo.equipos.length) {
    callout = "⚠️ Sin evaporadores dentro de la planta: arrastra un equipo al interior en el minimapa";
    col = "#f59e0b";
  } else if (cfg.fanAngle > 15) {
    callout = "⚠️ Descarga inclinada: el chorro cae y retorna a la succión (cortocircuito)";
    col = "#f87171";
  } else if (cfg.fanAngle <= 8 && !bloq) {
    callout = "Efecto Coanda: chorro frío a ras de techo recorriendo el perímetro";
    col = "#38bdf8";
  } else if (bloq) {
    callout = "Carga hasta el techo: el barrido superior queda bloqueado";
    col = "#f59e0b";
  } else {
    callout = "Distribución en transición: vigila la temperatura de retorno";
    col = "#fbbf24";
  }
  etiquetaFlujo(ctx, flujo.w / 2, flujo.h - 92, callout, col);
}

function dibujarEscalaFlujo(ctx) {
  const esc = flujo.vista.escala, H = flujo.h;
  const m = esc >= 36 ? 2 : 1;
  const len = m * esc;
  const x = 14, y = H - 34;
  ctx.strokeStyle = "#94a3b8"; ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x, y); ctx.lineTo(x + len, y);
  ctx.moveTo(x, y - 4); ctx.lineTo(x, y + 4);
  ctx.moveTo(x + len, y - 4); ctx.lineTo(x + len, y + 4);
  ctx.stroke();
  ctx.fillStyle = "#cbd5e1"; ctx.font = "10px system-ui, sans-serif";
  ctx.textAlign = "left"; ctx.textBaseline = "bottom";
  ctx.fillText(`${m} m`, x, y - 6);
}

function dibujarFlujo() {
  const ctx = flujo.ctx, W = flujo.w, H = flujo.h;
  if (!ctx || !W || !H) return;
  ctx.setTransform(flujo.dpr, 0, 0, flujo.dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const bg = ctx.createRadialGradient(W / 2, H * 0.45, 40, W / 2, H * 0.45, Math.max(W, H) * 0.72);
  bg.addColorStop(0, "#101b33"); bg.addColorStop(1, "#070d1b");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

  const geo = flujo.geo, G = flujo.grid;
  if (!flujo.ajustado || !geo || !G) {
    ctx.fillStyle = "#94a3b8"; ctx.font = "13px system-ui, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("Pulsa «Ajustar a la planta actual» para iniciar la simulación", W / 2, H / 2);
    return;
  }
  const cap = flujo.capas, esc = flujo.vista.escala;

  // grilla métrica de fondo
  const w0 = aMundoFlujo(0, 0), w1 = aMundoFlujo(W, H);
  const paso = esc >= 46 ? 0.5 : esc >= 16 ? 1 : 2;
  ctx.strokeStyle = "rgba(148,163,184,0.07)"; ctx.lineWidth = 1; ctx.beginPath();
  for (let x = Math.ceil(w0.x / paso) * paso; x <= w1.x; x += paso) {
    const s = aPantallaFlujo({ x, y: 0 });
    ctx.moveTo(s.x, 0); ctx.lineTo(s.x, H);
  }
  for (let y = Math.ceil(w0.y / paso) * paso; y <= w1.y; y += paso) {
    const s = aPantallaFlujo({ x: 0, y });
    ctx.moveTo(0, s.y); ctx.lineTo(W, s.y);
  }
  ctx.stroke();

  // piso + mapa térmico recortado al polígono real
  ctx.save();
  rutaPoligonoFlujo(ctx);
  ctx.clip();
  ctx.fillStyle = "#0b1424";
  ctx.fillRect(0, 0, W, H);
  if (cap.heat) {
    actualizarHeatFlujo();
    const g00 = aPantallaFlujo({ x: G.x0, y: G.y0 });
    const g11 = aPantallaFlujo({ x: G.x0 + G.cols * G.cell, y: G.y0 + G.rows * G.cell });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(flujo.off.canvas, g00.x, g00.y, g11.x - g00.x, g11.y - g00.y);
  }
  ctx.restore();

  dibujarPlumasFlujo(ctx);
  if (cap.stream) dibujarLineasFlujo(ctx);
  if (cap.arrows) dibujarFlechasFlujo(ctx);
  if (cap.pallets) dibujarPalletsFlujo(ctx);
  dibujarEquiposFlujo(ctx);
  if (cap.particles) dibujarParticulasFlujo(ctx);

  // muros del recinto (banda oscura + filo)
  const wallPx = clamp(esc * 0.17, 5, 11);
  rutaPoligonoFlujo(ctx);
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#0f1a2e"; ctx.lineWidth = wallPx + 3; ctx.stroke();
  rutaPoligonoFlujo(ctx);
  ctx.strokeStyle = "#33445f"; ctx.lineWidth = 2; ctx.stroke();
  ctx.lineJoin = "miter";

  dibujarPuertasFlujo(ctx, wallPx);
  if (cap.labels) dibujarEtiquetasFlujo(ctx);
  dibujarEscalaFlujo(ctx);
}

/* ---------- HUD, diagnóstico y detalle ---------- */
function actualizarHUD() {
  if (!flujo.geo) return;
  const m = flujo.metricas, geo = flujo.geo, cfg = flujo.config;
  const setEl = (id, txt, cls) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = txt;
    el.className = cls;
  };
  const difT = m.tempMedia - geo.Tint;
  const cTemp = difT <= 1.5 ? "val-ok" : difT <= 4 ? "val-warn" : "val-bad";
  const cUnif = m.uniformidad >= 82 ? "val-ok" : m.uniformidad >= 65 ? "val-warn" : "val-bad";
  const nShort = m.cortocircuito >= 55 ? "ALTO" : m.cortocircuito >= 25 ? "MEDIO" : "BAJO";
  const cShort = m.cortocircuito >= 55 ? "val-bad" : m.cortocircuito >= 25 ? "val-warn" : "val-ok";
  const nDead = m.zonasMuertas >= 45 ? "SEVERA" : m.zonasMuertas >= 22 ? "MODERADA" : "MÍNIMA";
  const cDead = m.zonasMuertas >= 45 ? "val-bad" : m.zonasMuertas >= 22 ? "val-warn" : "val-ok";

  const tempTxt = `${fmt(m.tempMedia, 1)}°C`;
  setEl("flStatTemp", tempTxt, cTemp);
  setEl("flMTemp", tempTxt, cTemp);
  setEl("flStatUnif", `${m.uniformidad}%`, cUnif);
  setEl("flMUnif", `${m.uniformidad}%`, cUnif);
  setEl("flStatShort", nShort, cShort);
  setEl("flMShort", `${nShort} · ${m.cortocircuito}%`, cShort);
  setEl("flStatDead", nDead, cDead);
  setEl("flMDead", `${nDead} · ${m.zonasMuertas}%`, cDead);

  // barra de alerta / estado
  const alertEl = document.getElementById("flAlert");
  if (alertEl) {
    const ahora = typeof performance !== "undefined" ? performance.now() : Date.now();
    let texto = "", tipo = "ok";
    if (flujo.avisoAjuste && ahora < flujo.avisoHasta) {
      texto = flujo.avisoAjuste;
      tipo = "ok";
    } else if (!geo.equipos.length) {
      texto = "Alerta: no hay evaporadores dentro de la planta; arrastra al menos uno al interior en el minimapa.";
      tipo = "bad";
    } else {
      const malos = [], buenos = [];
      if (cfg.palletsMode === "bloqueados") malos.push("zonas muertas por pallets hasta el techo");
      if (cfg.fanAngle > 15) malos.push("cortocircuito por descarga inclinada");
      if (cfg.doorOpen && !cfg.airCurtain) malos.push("infiltración por puerta abierta sin cortina");
      if (cfg.fanSpeed < 0.85) malos.push("baja velocidad del ventilador");
      if (cfg.doorOpen && cfg.airCurtain) buenos.push("cortina de aire activa");
      if (cfg.palletsMode === "espaciados" && cfg.fanAngle <= 8) buenos.push("efecto Coanda con pallets espaciados");
      if (cfg.fanSpeed > 1.15) buenos.push("ventilador a alta velocidad");
      if (malos.length) {
        const grave = cfg.palletsMode === "bloqueados" || cfg.fanAngle > 15 || (cfg.doorOpen && !cfg.airCurtain);
        tipo = grave ? "bad" : "warn";
        texto = (grave ? "Alerta: " : "Atención: ") + malos.join(", ") + ".";
      } else {
        tipo = m.uniformidad >= 82 ? "ok" : "warn";
        texto = (tipo === "ok" ? "Óptimo: " : "Aceptable: ") +
          (buenos.length ? buenos.join(" y ") + "." : "recirculación estable y temperatura uniforme.");
      }
    }
    if (alertEl.textContent !== texto) alertEl.textContent = texto;
    alertEl.className = `flujo-alert ${tipo}`;
  }

  // diagnóstico razonado
  const diag = document.getElementById("flDiagList");
  if (diag) {
    const items = [];
    const add = (tipo, txt) => items.push({ tipo, txt });
    const ang = cfg.fanAngle;
    if (ang <= 8) {
      if (cfg.palletsMode === "espaciados") add("ok", `Efecto Coanda (${ang}°): descarga a ras de techo con pasillos libres; el aire recorre el perímetro antes de descender.`);
      else add("warn", `Descarga a ras de techo (${ang}°), pero la carga hasta el techo bloquea el barrido superior.`);
    } else if (ang <= 15) {
      add("warn", `Ángulo de ${ang}°: transición; el chorro empieza a separarse del techo.`);
    } else {
      add("bad", `Ángulo de ${ang}°: el chorro cae antes de recorrer el cuarto y regresa a la succión (cortocircuito).`);
    }
    if (cfg.palletsMode === "bloqueados") add("bad", `Pallets hasta el techo (${flujo.pallets.length} bloques): obstruyen el barrido y generan zonas muertas (${m.zonasMuertas}% del área).`);
    else add("ok", `Pallets espaciados (${flujo.pallets.length} bloques): pasillos libres para el retorno del aire.`);
    if (!cfg.doorOpen) add("ok", "Puertas cerradas: sin infiltración por la puerta.");
    else if (cfg.airCurtain) add("ok", "Cortina de aire activa: contiene la infiltración en el umbral.");
    else add("bad", "Puerta abierta sin cortina: entra aire caliente y húmedo por el umbral.");
    if (cfg.fanSpeed < 0.85) add("warn", "Ventilador a baja velocidad: menor alcance y peor mezcla.");
    else if (cfg.fanSpeed > 1.15) add("ok", "Ventilador a alta velocidad: mayor alcance del chorro y mezcla.");
    if (geo.equipos.length) {
      add(m.retornoFis > 35 ? "bad" : m.retornoFis > 15 ? "warn" : "ok",
        `Aire de retorno a ${fmt(m.retorno, 1)}°C (${fmt(m.retorno - m.tempMedia, 1)} K frente a la media): ${m.retornoFis > 35 ? "fuerte" : m.retornoFis > 15 ? "cierto" : "sin"} cortocircuito térmico.`);
      add("ok", `Campo de velocidades: máximo ${fmt(m.velMax, 2)} m/s · caudal de diseño ${fmt(geo.caudal, 0)} m³/h con ${geo.nVentiladores} ventilador(es).`);
    }
    if (geo.equiposFuera > 0) add("warn", `${geo.equiposFuera} evaporador(es) quedan fuera de la planta: no se simulan.`);
    const html = items.map((it) =>
      `<div class="diag ${it.tipo}"><span class="diag-ico">${it.tipo === "ok" ? "✓" : it.tipo === "warn" ? "⚠" : "✕"}</span><span>${it.txt}</span></div>`
    ).join("");
    if (diag.dataset.firma !== html) { diag.innerHTML = html; diag.dataset.firma = html; }
  }
}

function actualizarDetalleFlujo() {
  const geo = flujo.geo;
  if (!geo) return;
  const g = geo.g, G = flujo.grid, m = flujo.metricas, cfg = flujo.config;
  const set = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
  const eq0 = geo.equipos[0] ? geo.equipos[0].eq : null;
  set("flTagDims", `L ${fmt(g.largo, 2)} m × W ${fmt(g.ancho, 2)} m × H ${fmt(geo.H, 2)} m`);
  set("flTagArea", `Área ${fmt(g.area, 1)} m² · Perím. ${fmt(g.perimetro, 1)} m`);
  set("flTagEquip", `${geo.equipos.length} × ${eq0 ? eq0.corto : geo.etiqTipo}${G ? ` · malla ${G.cols}×${G.rows}` : ""}`);
  const res = document.getElementById("flujoResumen");
  if (res) {
    res.textContent = flujo.geoDirty
      ? "La planta cambió: pulsa «Ajustar a la planta actual»."
      : `Simulación ajustada a la planta actual (${fmt(g.largo, 2)} × ${fmt(g.ancho, 2)} m · H ${fmt(geo.H, 2)} m).`;
  }
  const cont = document.getElementById("flDetalle");
  if (cont) {
    const fila = (k, v) => `<div class="result-item"><span>${k}</span><span>${v}</span></div>`;
    const puTxt = geo.puertas.length
      ? geo.puertas.map((pu, i) => `P${i + 1} lado ${pu.lado + 1} (${fmt(pu.ancho, 2)} m)`).join(" · ")
      : "Sin puertas";
    const eqTxt = eq0 ? `${fmt(eq0.L, 2)} × ${fmt(eq0.A, 2)} × ${fmt(eq0.P, 2)} m (L×A×F)` : "—";
    const html = [
      fila("Forma de la planta", `${geo.forma} · ${g.nLados} lados`),
      fila("Huella (L × W)", `${fmt(g.largo, 2)} × ${fmt(g.ancho, 2)} m`),
      fila("Área · Perímetro", `${fmt(g.area, 2)} m² · ${fmt(g.perimetro, 2)} m`),
      fila("Altura · Volumen", `${fmt(geo.H, 2)} m · ${fmt(g.area * geo.H, 1)} m³`),
      fila("Evaporadores en planta", `${geo.equipos.length}${geo.equiposFuera ? ` (+${geo.equiposFuera} fuera)` : ""} · ${geo.nVentiladores} vent.`),
      fila("Modelo", eq0 ? eq0.corto : geo.etiqTipo),
      fila("Medidas por equipo", eqTxt),
      fila("Caudal de diseño", `${fmt(geo.caudal, 0)} m³/h`),
      fila("Puertas de la planta", puTxt),
      fila("Puertas (simulación)", !cfg.doorOpen ? "cerradas" : cfg.airCurtain ? "abiertas + cortina de aire" : "abiertas sin cortina"),
      fila("Carga / pallets", `${flujo.pallets.length} bloques · ${cfg.palletsMode === "bloqueados" ? "hasta el techo" : "espaciados"}`),
      fila("Malla CFD", G ? `${G.cols} × ${G.rows} · celda ${fmt(G.cell * 100, 0)} cm` : "—"),
      fila("Velocidad máx. del campo", `${fmt(m.velMax, 2)} m/s`),
      fila("Aire de retorno", `${fmt(m.retorno, 1)}°C`),
      fila("Temperatura de impulsión", `${fmt(geo.Tsup, 1)}°C`),
    ].join("");
    if (cont.dataset.firma !== html) { cont.innerHTML = html; cont.dataset.firma = html; }
  }
  // leyenda térmica con marcas en su posición real
  const span = Math.max(1, geo.Text - geo.Tsup);
  const pct = (T) => clamp(((T - geo.Tsup) / span) * 100, 0, 100);
  const setLeg = (id, txt, left) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = txt;
    el.style.left = left;
  };
  setLeg("flLegendMin", `${fmt(geo.Tsup, 1)}°C impulsión`, "0%");
  setLeg("flLegendMid", `${fmt(geo.Tint, 1)}°C interior`, `${pct(geo.Tint).toFixed(1)}%`);
  setLeg("flLegendMax", `${fmt(geo.Text, 1)}°C exterior`, "100%");
}

/* ---------- controles ---------- */
function marcarBotonesFlujo(ids, activoId) {
  ids.forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.toggle("activo", id === activoId);
    el.setAttribute("aria-pressed", id === activoId ? "true" : "false");
  });
}

function aplicarEscenarioFlujo(regenPallets, pasos) {
  if (!flujo.geo || !flujo.grid) { dibujarFlujo(); return; }
  if (regenPallets) {
    flujo.pallets = generarPalletsFlujo();
    reiniciarParticulasFlujo();
  }
  actualizarMapasFlujo();
  recalcularCampoVelocidad();
  trazarLineasFlujo();
  const n = pasos === undefined ? 8 : pasos;
  for (let k = 0; k < n; k++) pasoFlujo();
  calcularMetricasFlujo();
  actualizarDetalleFlujo();
  actualizarHUD();
  dibujarFlujo();
}

function actualizarHintAngulo(v) {
  const lbl = document.getElementById("flAngleLabel");
  if (lbl) lbl.textContent = `${v}°`;
  const hint = document.getElementById("flAngleHint");
  if (hint) {
    hint.textContent = v <= 8
      ? "Hasta 8°: descarga a ras de techo (efecto Coanda)."
      : v <= 15
        ? "9° a 15°: transición; el chorro empieza a despegarse del techo."
        : "Más de 15°: riesgo de cortocircuito (el aire frío retorna a la succión).";
  }
}

function restablecerFlujo() {
  if (!flujo.geo || !flujo.grid) return;
  iniciarCampoTermicoFlujo();
  reiniciarParticulasFlujo();
  for (let k = 0; k < 200; k++) pasoFlujo();
  calcularMetricasFlujo();
  actualizarHUD();
  dibujarFlujo();
}

function fijarModoPausaFlujo(pausado) {
  flujo.pausado = !!pausado;
  const btn = document.getElementById("flPlay");
  if (!btn) return;
  btn.textContent = flujo.pausado ? "▶ Reanudar" : "⏸ Pausar";
  btn.setAttribute("aria-pressed", flujo.pausado ? "true" : "false");
}

/* ---------- bucle de animación y pestaña ---------- */
function iniciarBucleFlujo() {
  if (flujo.corriendo) return;
  flujo.corriendo = true;
  flujo.raf = requestAnimationFrame(tickFlujo);
}

function detenerBucleFlujo() {
  flujo.corriendo = false;
  if (flujo.raf) cancelAnimationFrame(flujo.raf);
  flujo.raf = 0;
}

function tickFlujo() {
  if (!flujo.corriendo) return;
  if (!flujo.visible) { flujo.corriendo = false; flujo.raf = 0; return; }
  if (!flujo.pausado) {
    pasoFlujo();
    flujo.frame++;
    if (flujo.frame % 5 === 0) calcularMetricasFlujo();
    dibujarFlujo();
    if (flujo.frame % 12 === 0) actualizarHUD();
  }
  flujo.raf = requestAnimationFrame(tickFlujo);
}

/** Se llama al mostrar/ocultar la sección de flujo. */
function activarFlujo(visible) {
  flujo.visible = !!visible;
  if (!flujo.canvas) return;
  if (visible) {
    redimensionarFlujo(true);
    if (!flujo.ajustado || flujo.geoDirty) {
      try {
        ajustarFlujo(geometriaTermica(), estado.alto, false);
      } catch (err) {
        console.error("No se pudo ajustar la simulación de flujo:", err);
      }
    } else {
      calcularVistaFlujo();
      dibujarFlujo();
      actualizarHUD();
    }
    iniciarBucleFlujo();
  } else {
    detenerBucleFlujo();
  }
}

/* ---------- inicialización y eventos ---------- */
function initFlujo() {
  flujo.canvas = document.getElementById("flujoCanvas");
  if (!flujo.canvas) return;
  flujo.ctx = flujo.canvas.getContext("2d");
  redimensionarFlujo(true);

  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(() => {
      redimensionarFlujo();
      if (flujo.visible && flujo.geo) { calcularVistaFlujo(); dibujarFlujo(); }
    }).observe(flujo.canvas);
  }

  const click = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("click", fn);
  };

  click("flPalletsEsp", () => {
    flujo.config.palletsMode = "espaciados";
    marcarBotonesFlujo(["flPalletsEsp", "flPalletsBloq"], "flPalletsEsp");
    aplicarEscenarioFlujo(true, 70);
  });
  click("flPalletsBloq", () => {
    flujo.config.palletsMode = "bloqueados";
    marcarBotonesFlujo(["flPalletsEsp", "flPalletsBloq"], "flPalletsBloq");
    aplicarEscenarioFlujo(true, 70);
  });
  click("flDoorOpen", () => {
    flujo.config.doorOpen = true;
    marcarBotonesFlujo(["flDoorOpen", "flDoorClosed"], "flDoorOpen");
    aplicarEscenarioFlujo(false, 70);
  });
  click("flDoorClosed", () => {
    flujo.config.doorOpen = false;
    marcarBotonesFlujo(["flDoorOpen", "flDoorClosed"], "flDoorClosed");
    aplicarEscenarioFlujo(false, 70);
  });
  click("flCurtainOn", () => {
    flujo.config.airCurtain = true;
    marcarBotonesFlujo(["flCurtainOn", "flCurtainOff"], "flCurtainOn");
    aplicarEscenarioFlujo(false, 70);
  });
  click("flCurtainOff", () => {
    flujo.config.airCurtain = false;
    marcarBotonesFlujo(["flCurtainOn", "flCurtainOff"], "flCurtainOff");
    aplicarEscenarioFlujo(false, 70);
  });
  const fans = { flFanLow: [0.6, "60 %"], flFanMed: [1.0, "100 %"], flFanHigh: [1.45, "145 %"] };
  Object.keys(fans).forEach((id) => {
    click(id, () => {
      flujo.config.fanSpeed = fans[id][0];
      marcarBotonesFlujo(Object.keys(fans), id);
      const lbl = document.getElementById("flFanLabel");
      if (lbl) lbl.textContent = fans[id][1];
      aplicarEscenarioFlujo(false, 60);
    });
  });

  const rango = document.getElementById("flAngle");
  if (rango) {
    const v0 = clamp(parseInt(rango.value, 10) || 0, -10, 35);
    flujo.config.fanAngle = v0;
    actualizarHintAngulo(v0);
    rango.addEventListener("input", () => {
      const v = clamp(parseInt(rango.value, 10) || 0, -10, 35);
      flujo.config.fanAngle = v;
      actualizarHintAngulo(v);
      aplicarEscenarioFlujo(false, 24);
    });
  }

  const capasIds = {
    flHeat: "heat", flParticles: "particles", flStream: "stream",
    flArrows: "arrows", flLabels: "labels", flPalletsLayer: "pallets",
  };
  Object.keys(capasIds).forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    flujo.capas[capasIds[id]] = el.checked;
    el.addEventListener("change", () => {
      flujo.capas[capasIds[id]] = el.checked;
      dibujarFlujo();
    });
  });

  click("flPlay", () => {
    fijarModoPausaFlujo(!flujo.pausado);
    if (flujo.visible && flujo.geo) dibujarFlujo();
  });
  click("flReset", restablecerFlujo);
  click("btnAjustarFlujo", () => {
    try {
      ajustarFlujo(geometriaTermica(), estado.alto, true);
    } catch (err) {
      console.error("No se pudo ajustar la simulación de flujo:", err);
    }
    if (flujo.visible) iniciarBucleFlujo();
  });

  marcarBotonesFlujo(["flPalletsEsp", "flPalletsBloq"], "flPalletsBloq");
  marcarBotonesFlujo(["flDoorOpen", "flDoorClosed"], "flDoorOpen");
  marcarBotonesFlujo(["flCurtainOn", "flCurtainOff"], "flCurtainOff");
  marcarBotonesFlujo(["flFanLow", "flFanMed", "flFanHigh"], "flFanMed");
}
