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
  vistaLat: null, offLat: null, clusters: [],
  visible: false, pausado: false, corriendo: false, raf: 0,
  modo3d: false, geoDirty: true, ajustado: false, frame: 0, t: 0,
  avisoAjuste: "", avisoHasta: 0,
  config: {
    palletsMode: "bloqueados", doorOpen: true, curtain: "ninguna",
    fanSpeed: 1.0, fanAngle: 10, cargaTipo: "pallet", cargaCantidad: 2, vista: "perspectiva",
  },
  capas: { heat: true, particles: true, stream: true, arrows: true, labels: true, pallets: true },
  geo: null, grid: null, off: null, carga: null,
  pallets: [], salidas: [], succiones: [], frentes: [], particles: [], lineas: [],
  metricas: { tempMedia: 0, uniformidad: 90, cortocircuito: 0, zonasMuertas: 0, velMax: 0, retorno: 0, retornoRef: 0 },
};

const VEL_BASE = 0.55;
const VEL_JET = 2.4;
const VEL_SUCC = 0.9;
const DT_ADV = 0.10;
const DT_PART = 0.055;

/* ---------- catálogo de carga estándar ----------
   Cada unidad tiene su huella real (L×A en metros) y su altura apilada.
   La altura de carga = cantidad × hUnidad; si la pila alcanza el techo
   (pct ≥ 82 % de H) bloquea el barrido superior del evaporador. */
const CARGAS_FLUJO = {
  pallet: {
    nombre: "Pallet EUR cargado", corto: "Pallet EUR", detalle: "1.20 × 0.80 m",
    L: 1.20, A: 0.80, hUnidad: 1.05, nota: "pallet 0.14 m + carga 0.90 m = 1.05 m por pallet",
  },
  cesta6040: {
    nombre: "Cesta apilable 600×400×180", corto: "Cesta 600×400", detalle: "0.60 × 0.40 m",
    L: 0.60, A: 0.40, hUnidad: 0.18, nota: "cesta de 180 mm: 0.18 m por cesta apilada",
  },
  cesta4030: {
    nombre: "Cesta apilable 400×300×150", corto: "Cesta 400×300", detalle: "0.40 × 0.30 m",
    L: 0.40, A: 0.30, hUnidad: 0.15, nota: "cesta de 150 mm: 0.15 m por cesta apilada",
  },
  caja6040: {
    nombre: "Caja apilable 600×400×300", corto: "Caja 600×400", detalle: "0.60 × 0.40 m",
    L: 0.60, A: 0.40, hUnidad: 0.30, nota: "caja encajable de 300 mm: 0.30 m por caja",
  },
};
const CARGA_TIPO_DEF = "pallet";
const CARGA_CANT_DEF = 2;
const CARGA_TAPA_PCT = 0.82; // a partir de aquí la carga tapa el barrido superior

/* ---------- cortinas de puerta: efecto térmico ----------
   "ninguna": puerta abierta sin barrera (≈85 % de la infiltración del umbral).
   "aire": cortina de aire direccional; corta ≈90 % (queda ≈10 %), pero el
           motor aporta ≈+0,25 kW (≈+5 % del calor base junto a la puerta).
   "pvc": cortina de láminas flexibles; corta ≈60–65 % (queda ≈32 %), sin
          consumo; frena el penacho cálido y deja pasar un resto. */
const CORTINAS_FLUJO = {
  ninguna: { etiqueta: "Sin cortina", fraccion: 0.85, motor: 0, probCaliente: 0.22, textura: "ninguna" },
  aire: { etiqueta: "Cortina de aire", fraccion: 0.10, motor: 0.05, probCaliente: 0.05, textura: "aire" },
  pvc: { etiqueta: "Cortina de PVC", fraccion: 0.32, motor: 0, probCaliente: 0.10, textura: "pvc" },
};

function cortinaFlujo() {
  const c = flujo.config.curtain;
  return CORTINAS_FLUJO[c] ? c : "ninguna";
}

function infoCortinaFlujo(c) {
  return CORTINAS_FLUJO[c || cortinaFlujo()] || CORTINAS_FLUJO.ninguna;
}

function textoCortinaFlujo(c) {
  const k = c || cortinaFlujo();
  if (!flujo.config.doorOpen) return "Puerta cerrada: la cortina no interviene y no hay infiltración.";
  if (k === "aire") return "Cortina de aire: corta ~90 % de la infiltración (queda ~10 %) y aporta ~+0,25 kW de calor de motor en el umbral.";
  if (k === "pvc") return "Cortina de PVC: corta ~60–65 % de la infiltración (queda ~32 %), sin consumo; frena el penacho cálido.";
  return "Puerta abierta sin cortina: entra ~85 % del aire cálido del exterior por el umbral.";
}

function textoEstadoPuertaFlujo() {
  const cfg = flujo.config;
  if (!cfg.doorOpen) return "cerrada";
  const c = cortinaFlujo();
  return c === "aire" ? "cortina de aire" : c === "pvc" ? "cortina de PVC" : "abierta sin cortina";
}

function tipoCargaFlujo() {
  return CARGAS_FLUJO[flujo.config.cargaTipo] || CARGAS_FLUJO[CARGA_TIPO_DEF];
}

/** Cantidad estándar para llenar la altura libre con ese tipo de unidad. */
function cantidadEstandarFlujo(tipo) {
  const H = (flujo.geo && flujo.geo.H) || estado.alto || 2.10;
  return clamp(Math.floor(H / tipo.hUnidad + 1e-6), 1, 20);
}

/** Calcula y guarda la altura de carga apilada (tipo × cantidad) frente a H. */
function calcularCargaFlujo() {
  const tipo = tipoCargaFlujo();
  const H = (flujo.geo && flujo.geo.H) || estado.alto || 2.10;
  const cantidad = clamp(Math.round(flujo.config.cargaCantidad) || 1, 1, 20);
  const hNominal = cantidad * tipo.hUnidad;
  const h = Math.min(hNominal, H);
  const pct = clamp(h / H, 0, 1);
  const excede = hNominal > H + 1e-6;
  const tapaTecho = pct >= CARGA_TAPA_PCT;
  // obstrucción del barrido superior: 0 con carga baja (≤25 % H) → 1 al tapar el techo
  const obstr = clamp((pct - 0.25) / (CARGA_TAPA_PCT - 0.25), 0, 1);
  flujo.carga = { tipo, cantidad, hNominal, h, pct, excede, tapaTecho, obstr };
  return flujo.carga;
}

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

/** Mezcla lineal de dos colores RGB (k = 0 → a, k = 1 → b). */
function mezclarRGBFlujo(a, b, k) {
  const f = clamp(k, 0, 1);
  return [
    Math.round(a[0] + (b[0] - a[0]) * f),
    Math.round(a[1] + (b[1] - a[1]) * f),
    Math.round(a[2] + (b[2] - a[2]) * f),
  ];
}

/* Escala térmica del mapa: azul (más oscuro = más frío) → azul claro
   (menos frío) → naranja (calor). Puntos [t, r, g, b] con t normalizado 0..1
   entre la impulsión (0) y el exterior (1). */
const PALETA_TERMICA_FLUJO = [
  [0.00, 12, 28, 92],
  [0.14, 20, 66, 170],
  [0.30, 30, 112, 224],
  [0.48, 62, 160, 240],
  [0.62, 132, 202, 248],
  [0.72, 253, 216, 158],
  [0.84, 249, 130, 30],
  [1.00, 208, 56, 18],
];

/** Color RGB de la escala térmica para un valor normalizado 0..1. */
function tempFlujoRGB(t) {
  const v = clamp(t, 0, 1);
  for (let k = 1; k < PALETA_TERMICA_FLUJO.length; k++) {
    const a = PALETA_TERMICA_FLUJO[k - 1], b = PALETA_TERMICA_FLUJO[k];
    if (v <= b[0] + 1e-9) {
      return mezclarRGBFlujo(a.slice(1), b.slice(1), (v - a[0]) / (b[0] - a[0] || 1));
    }
  }
  const last = PALETA_TERMICA_FLUJO[PALETA_TERMICA_FLUJO.length - 1];
  return [last[1], last[2], last[3]];
}

/* Colores vivos para líneas, flechas y partículas de aire (se leen mejor
   sobre el mapa): azul intenso (aire más frío) → azul claro (menos frío) →
   naranja (aire cálido). Mismos tramos que la escala térmica. */
const PALETA_FLUJO_VIVO = [
  [0.00, 18, 52, 168],
  [0.35, 0, 102, 214],
  [0.55, 0, 132, 190],
  [0.70, 214, 128, 0],
  [0.86, 230, 84, 12],
  [1.00, 190, 30, 24],
];
function colorFlujoRGB(t) {
  const v = clamp(t, 0, 1);
  for (let k = 1; k < PALETA_FLUJO_VIVO.length; k++) {
    const a = PALETA_FLUJO_VIVO[k - 1], b = PALETA_FLUJO_VIVO[k];
    if (v <= b[0] + 1e-9) {
      return mezclarRGBFlujo(a.slice(1), b.slice(1), (v - a[0]) / (b[0] - a[0] || 1));
    }
  }
  const last = PALETA_FLUJO_VIVO[PALETA_FLUJO_VIVO.length - 1];
  return [last[1], last[2], last[3]];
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
    const off = clamp(pu.pos || 0, -(len / 2 - 0.45), len / 2 - 0.45);
    // contáiner / reefer: puerta frontal de 0,90 m de catálogo
    const wPuerta = estado.recinto.tipo !== "aislado"
      ? Math.min(0.90, len - 0.1)
      : Math.min(1.0, len * 0.35);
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
function rectoSolapaPoligonoFlujo(cx, cy, w, d, poligono, margen) {
  const hw = w / 2, hd = d / 2;
  const pts = [
    [cx, cy], [cx - hw, cy - hd], [cx + hw, cy - hd], [cx + hw, cy + hd], [cx - hw, cy + hd],
    [cx, cy - hd], [cx, cy + hd], [cx - hw, cy], [cx + hw, cy],
  ];
  for (const [x, y] of pts) {
    if (!puntoDentroPoligono(x, y, poligono)) return false;
    if (distanciaAParedFlujo(x, y, poligono) < margen) return false;
  }
  return true;
}

/** AABB local del bloque (w×d) respecto al equipo (marco girado por yaw). */
function palletEnMarcoEquipo(cx, cy, w, d, u) {
  const cs = Math.cos(u.yaw), sn = Math.sin(u.yaw);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const hw = w / 2, hd = d / 2;
  [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd], [0, 0]].forEach(([ox, oy]) => {
    const dx = cx + ox - u.x, dy = cy + oy - u.z;
    const lx = cs * dx - sn * dy;
    const lz = sn * dx + cs * dy;
    if (lx < minX) minX = lx; if (lx > maxX) maxX = lx;
    if (lz < minZ) minZ = lz; if (lz > maxZ) maxZ = lz;
  });
  return { minX, maxX, minZ, maxZ };
}

function palletChocaEquipoFlujo(cx, cy, w, d, u, clear) {
  const eq = u.eq;
  if (eq.tipo === "tobera" || eq.tipo === "piso") {
    const R = (eq.tipo === "tobera" ? eq.D * 0.62 : eq.L * 0.5) + clear;
    return Math.hypot(cx - u.x, cy - u.z) < R + Math.max(w, d) * 0.62;
  }
  const b = palletEnMarcoEquipo(cx, cy, w, d, u);
  return b.maxX > -(eq.L / 2 + clear) && b.minX < (eq.L / 2 + clear) &&
    b.maxZ > -(eq.P / 2 + clear) && b.minZ < (eq.P / 2 + clear);
}

/** ¿El bloque invade la franja de descarga que hay justo delante del equipo? */
function palletEnFranjaEquipoFlujo(cx, cy, w, d, u, largo, extraAncho) {
  const eq = u.eq, hw = w / 2, hd = d / 2;
  if (eq.tipo === "tobera" || eq.tipo === "piso") {
    const R = (eq.tipo === "tobera" ? eq.D * 0.62 : eq.L * 0.45) + largo * 0.5;
    return Math.hypot(cx - u.x, cy - u.z) < R + Math.max(w, d) * 0.5;
  }
  const sn = Math.sin(u.yaw), cs = Math.cos(u.yaw);
  const frentes = eq.tipo === "biflujo" ? [[sn, cs], [-sn, -cs]] : [[sn, cs]];
  const frontOff = eq.P * 0.42;
  const halfW = eq.L / 2 + extraAncho;
  for (const [fx, fy] of frentes) {
    const ox = u.x + fx * frontOff, oy = u.z + fy * frontOff;
    let aMax = -Infinity, aMin = Infinity, lMax = 0;
    for (const [sx, sy] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) {
      const rx = cx + sx - ox, ry = cy + sy - oy;
      const a = rx * fx + ry * fy;
      const l = Math.abs(rx * (-fy) + ry * fx);
      if (a > aMax) aMax = a;
      if (a < aMin) aMin = a;
      if (l > lMax) lMax = l;
    }
    if (aMax > 0 && lMax < halfW && aMin < largo) return true;
  }
  return false;
}

/** Zona de barrido de la puerta: rectángulo alineado con la normal hacia adentro. */
function palletEnZonaPuertaFlujo(cx, cy, w, d, pu, alcance) {
  const rx = cx - pu.mx, ry = cy - pu.my;
  const along = rx * pu.nx + ry * pu.ny;
  const lat = Math.abs(rx * pu.ux + ry * pu.uy);
  const hw = w / 2, hd = d / 2;
  const halfAlong = hw * Math.abs(pu.nx) + hd * Math.abs(pu.ny);
  const halfLat = hw * Math.abs(pu.ux) + hd * Math.abs(pu.uy);
  return along > -halfAlong && along < alcance + halfAlong && lat < pu.ancho / 2 + 0.10 + halfLat;
}

function generarPalletsFlujo() {
  const geo = flujo.geo;
  if (!geo) return [];
  const g = geo.g, pol = g.puntos, bb = g.bbox;
  const carga = calcularCargaFlujo();
  const tipo = carga.tipo;
  const bloq = flujo.config.palletsMode === "bloqueados";
  // huella real de la unidad (lado largo × lado corto)
  const ladoL = Math.max(tipo.L, tipo.A), ladoA = Math.min(tipo.L, tipo.A);
  // pasillo entre bloques: estrecho si la carga está bloqueada, holgado si está espaciada
  const gap = bloq ? clamp(ladoA * 0.10, 0.04, 0.10) : clamp(ladoA * 0.72, 0.45, 0.70);
  const margen = bloq ? clamp(ladoA * 0.045, 0.03, 0.05) : clamp(ladoA * 0.22, 0.12, 0.20);
  const clearEq = bloq ? 0.12 : 0.20;
  const franjaLargo = bloq ? 0.05 : 0.45;
  const franjaAncho = bloq ? 0.08 : 0.22;
  const doorZona = bloq ? 0.50 : 0.65;
  const maxP = bloq ? 80 : 40;

  const cabe = (cx, cy, w, d) => {
    if (!rectoSolapaPoligonoFlujo(cx, cy, w, d, pol, margen)) return false;
    for (const u of geo.equipos) {
      if (palletChocaEquipoFlujo(cx, cy, w, d, u, clearEq) ||
          palletEnFranjaEquipoFlujo(cx, cy, w, d, u, franjaLargo, franjaAncho)) return false;
    }
    for (const pu of geo.puertas) {
      if (palletEnZonaPuertaFlujo(cx, cy, w, d, pu, doorZona)) return false;
    }
    return true;
  };

  const intentar = (w, d, offX, offY) => {
    const out = [];
    const pasoX = w + gap, pasoY = d + gap;
    const x0 = bb.minX + margen + w / 2 + offX;
    const y0 = bb.minY + margen + d / 2 + offY;
    for (let cy = y0; cy <= bb.maxY - margen - d / 2 + 1e-9; cy += pasoY) {
      for (let cx = x0; cx <= bb.maxX - margen - w / 2 + 1e-9; cx += pasoX) {
        if (out.length >= maxP) return out;
        if (!cabe(cx, cy, w, d)) continue;
        out.push({
          x: cx - w / 2, y: cy - d / 2, w, h: d, cx, cy,
          bloqueado: bloq, etiqueta: "",
        });
      }
    }
    return out;
  };

  // Se prueba la orientación lógica (lado largo en el eje más largo del
  // recinto) y la girada, con varias alineaciones de retícula, y se elige la
  // que más bloques encaja (a igualdad, la más centrada). Así se adapta a
  // trapecios, plantas en L y polígonos libres sin desperdiciar espacio útil.
  const largoEnX = g.largo >= g.ancho;
  const orientaciones = largoEnX ? [[ladoL, ladoA], [ladoA, ladoL]] : [[ladoA, ladoL], [ladoL, ladoA]];
  if (Math.abs(ladoL - ladoA) < 1e-6) orientaciones.length = 1;
  const fracs = [0.5, 0.25, 0.75, 0, 0.125, 0.375, 0.625, 0.875];
  let mejor = [], mejorScore = -Infinity;
  const cxMid = (bb.minX + bb.maxX) / 2, cyMid = (bb.minY + bb.maxY) / 2;
  for (const [w, d] of orientaciones) {
    const pasoX = w + gap, pasoY = d + gap;
    for (const fx of fracs) {
      for (const fy of fracs) {
        const cand = intentar(w, d, fx * pasoX, fy * pasoY);
        let sx = 0, sy = 0;
        for (const c of cand) { sx += c.cx; sy += c.cy; }
        const dist = cand.length ? Math.hypot(sx / cand.length - cxMid, sy / cand.length - cyMid) : 0;
        const score = cand.length * 10 - dist * 0.35;
        if (score > mejorScore) { mejorScore = score; mejor = cand; }
      }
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
  const tapaTecho = flujo.carga ? flujo.carga.tapaTecho : false;
  const coanda = ang <= 8 && cfg.palletsMode === "espaciados" && !tapaTecho;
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

  // 3) puertas: infiltración o barrera de cortina (aire direccional / PVC)
  if (cfg.doorOpen) {
    const cortina = cortinaFlujo();
    for (const pu of geo.puertas) {
      const rx = x - pu.mx, ry = y - pu.my;
      const along = rx * pu.nx + ry * pu.ny;
      const lat = rx * pu.ux + ry * pu.uy;
      const halfW = pu.ancho / 2;
      if (along <= -0.1) continue;
      if (cortina === "aire") {
        // chorro tangencial de la cortina de aire que desvía el penacho cálido
        if (along < 0.7 && Math.abs(lat) < halfW + 0.25) {
          const w = Math.exp(-along / 0.3) * Math.exp(-Math.pow(Math.max(0, Math.abs(lat) - halfW) / 0.3, 2));
          const dir = lat >= 0 ? 1 : -1;
          vx += (pu.ux * dir * 1.1 + pu.nx * 0.25) * w * fan;
          vy += (pu.uy * dir * 1.1 + pu.ny * 0.25) * w * fan;
        }
      } else {
        // sin cortina: penacho cálido completo; PVC: resto frenado por las láminas
        const atenua = cortina === "pvc" ? 0.38 : 1;
        const len = cortina === "pvc" ? 1.55 : 2.1;
        if (along < len && Math.abs(lat) < halfW + 0.45) {
          const w = Math.exp(-Math.pow(along / len, 1.5)) *
            Math.exp(-Math.pow(Math.max(0, Math.abs(lat) - halfW) / (0.35 + along * 0.22), 2));
          vx += pu.nx * w * 0.85 * atenua;
          vy += pu.ny * w * 0.85 * atenua;
          if (cortina === "pvc" && along < 0.30) {
            // las láminas dejan un pequeño remolino lateral en el umbral
            const dir = lat >= 0 ? 1 : -1;
            vx += pu.ux * dir * 0.26 * w;
            vy += pu.uy * dir * 0.26 * w;
          }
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
  const carga = calcularCargaFlujo();
  const tapaTecho = carga.tapaTecho, obstr = carga.obstr;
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
      const coanda = cfg.fanAngle <= 8 && bloq === false && !tapaTecho;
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

  // chorros fríos: alcance real de cada frente de descarga (la carga que
  // llega al techo bloquea el barrido y corta el chorro en el primer bloque;
  // si la pila es más baja, el aire frío pasa por encima)
  flujo.jets = [];
  {
    const ang = cfg.fanAngle;
    const coanda = ang <= 8 && !bloq && !tapaTecho;
    const angFactor = ang <= 8 ? (coanda ? 1.25 : 1.05) : Math.max(0.32, 1 - (ang - 8) / 32);
    for (const f of flujo.frentes) {
      const qmil = clamp(f.u.eq.qFanReal / 1000, 0.3, 2.2);
      let L = clamp(1.0 + 2.5 * qmil * Math.sqrt(cfg.fanSpeed), 1.0, Math.max(geo.g.largo, geo.g.ancho) * 0.98) * angFactor;
      if (tapaTecho) {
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

  // puertas abiertas: peso de infiltración por celda según la cortina
  const cortina = cortinaFlujo();
  if (cfg.doorOpen) {
    for (const pu of geo.puertas) {
      const halfW = pu.ancho / 2;
      const reachN = cortina === "aire" ? 0.8 : cortina === "pvc" ? 1.6 : 2.3;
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
          if (cortina === "aire") {
            if (along > -0.05 && along < 0.42 && Math.abs(lat) < halfW + 0.10) {
              inf = Math.exp(-along / 0.20);
            }
          } else {
            // sin cortina: penacho completo; con PVC entra un resto frenado (~0,35)
            const len = cortina === "pvc" ? 1.30 : 1.15;
            if (along > -0.05 && along < len && Math.abs(lat) < halfW + 0.22 + along * 0.28) {
              const latAbs = Math.abs(lat);
              const wl = Math.exp(-Math.pow(Math.max(0, latAbs - halfW) / (0.22 + along * 0.24), 2));
              const amp = cortina === "pvc" ? 0.35 : 1;
              inf = amp * Math.exp(-Math.pow(along / 0.72, 1.5)) * wl;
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
  const infoCt = infoCortinaFlujo();
  // la cortina de aire aporta el calor de su motor (~+5 % del calor base)
  const motorExtra = cfg.doorOpen ? (infoCt.motor || 0) : 0;
  const baseTotal = nAct * 0.00052 * (1 + motorExtra);
  // la carga fría aporta más calor cuando la pila es alta (más producto)
  const fracPallet = nPallet ? (bloq ? 0.55 : 0.30) * (0.50 + 0.50 * obstr) : 0;
  const fracPuerta = cfg.doorOpen ? infoCt.fraccion : 0;
  G.calorBase = 0.00052;
  G.calorBorde = nBorde ? (0.22 * baseTotal) / nBorde : 0;
  G.calorPallet = nPallet ? (fracPallet * baseTotal) / nPallet : 0;
  G.calorPuerta = sumDoor > 0.01 ? (fracPuerta * baseTotal) / sumDoor : 0;
  G.modoBloq = bloq;
  G.obstr = obstr;
  G.tapaTecho = tapaTecho;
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
  const coanda = ang <= 8 && !bloq && !tapaTecho;
  const fanE = Math.pow(cfg.fanSpeed, 0.8);
  const angE = ang <= 8 ? (coanda ? 1.10 : 1.05) : Math.max(0.55, 1 - (ang - 8) / 60);
  // la carga obstruye el barrido según su altura (obstr 0..1)
  const bloqE = 1 - 0.12 * obstr;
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
  const Hgeo = geo.H || estado.alto || 2.10;
  if (cfg.doorOpen && geo.puertas.length && Math.random() < infoCortinaFlujo().probCaliente) {
    const pu = geo.puertas[Math.floor(Math.random() * geo.puertas.length)];
    const lat = (Math.random() - 0.5) * pu.ancho * 0.9;
    const x = pu.mx + pu.ux * lat + pu.nx * 0.05;
    const y = pu.my + pu.uy * lat + pu.ny * 0.05;
    const z = 0.12 + Math.random() * Math.min(0.55, Hgeo * 0.28);
    return {
      x, y, z, vx: pu.nx * 0.25, vy: pu.ny * 0.25, vz: 0.04,
      life: inicial ? Math.floor(Math.random() * 60) : 0,
      maxLife: 170 + Math.random() * 90, type: "hot", t: 0.9, seed: Math.random() * 6.28,
      trail: [{ x, y, z }],
    };
  }
  let x = null, y = null, z = null;
  if (flujo.salidas.length && Math.random() < 0.8) {
    const s = flujo.salidas[Math.floor(Math.random() * flujo.salidas.length)];
    const jx = (Math.random() - 0.5) * 0.25, jy = (Math.random() - 0.5) * 0.25;
    x = s.x + jx; y = s.y + jy;
    if (s.frente) { x = s.frente.x + s.frente.fx * 0.18 + jx * 0.5; y = s.frente.y + s.frente.fy * 0.18 + jy * 0.5; }
    // el aire nace a la altura de la boca de descarga del evaporador
    z = s.u ? clamp(s.u.bottomY + s.u.eq.A * 0.5, 0.15, Hgeo - 0.12) : null;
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
  if (z === null || !Number.isFinite(z)) z = 0.3 + Math.random() * Math.max(0.2, Hgeo - 0.6);
  z = clamp(z, 0.10, Hgeo - 0.10);
  return {
    x, y, z, vx: 0, vy: 0, vz: 0,
    life: inicial ? Math.floor(Math.random() * 140) : 0,
    maxLife: 300 + Math.random() * 160, type: "cold", t: 0.12, seed: Math.random() * 6.28,
    trail: [{ x, y, z }],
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
  // proyección del corte vertical (vista lateral) a lo largo del eje mayor
  const Hroom = flujo.geo.H || estado.alto || 2.10;
  const spanL = Math.max(0.8, g.largo >= g.ancho ? g.largo : g.ancho);
  const mLat = Math.min(64, Math.max(24, W * 0.05));
  const mSup = Math.max(42, H * 0.09), mInf = Math.max(52, H * 0.11);
  const escLat = Math.max(4, Math.min((W - 2 * mLat) / spanL, (H - mSup - mInf) / Hroom));
  flujo.vistaLat = {
    escala: escLat, ox: W / 2, oy: (mSup + (H - mInf)) / 2 + 4,
    cx: spanL / 2, cz: Hroom / 2, span: spanL, H: Hroom,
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
  if (typeof redimensionarFlujo3D === "function") redimensionarFlujo3D(forzar);
  if (!flujo.canvas) return;
  const r = flujo.canvas.getBoundingClientRect();
  if (r.width < 20 || r.height < 20) {
    // canvas 2D oculto (modo 3D activo): la vista 2D no se usa
    if (flujo.modo3d) return;
  }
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
  const G = flujo.grid;
  const Hgeo = geo.H || estado.alto || 2.10;
  const ps = flujo.particles;
  // altura de la pila de carga en la celda (el aire visual pasa por encima)
  const techoCargaEn = (x, y) => {
    if (!G || !flujo.carga) return 0;
    const c = Math.floor((x - G.x0) / G.cell), r = Math.floor((y - G.y0) / G.cell);
    if (c < 0 || r < 0 || c >= G.cols || r >= G.rows) return 0;
    return G.pallet[r * G.cols + c] >= 0 ? Math.min(flujo.carga.h, Hgeo - 0.05) : 0;
  };
  for (let k = 0; k < ps.length; k++) {
    const p = ps[k];
    p.life++;
    if (p.type === "hot") {
      const v = velEn(p.x, p.y);
      const cortina = cortinaFlujo();
      if (cortina === "aire") {
        p.vx = p.vx * 0.7 + v.vx * 0.3;
        p.vy = p.vy * 0.7 + v.vy * 0.3;
        p.life += 3.4;
      } else if (cortina === "pvc") {
        // las láminas frenan el penacho cálido: se queda en el umbral y se disipa
        p.vx = p.vx * 0.55 + v.vx * 0.10;
        p.vy = p.vy * 0.55 + v.vy * 0.10;
        p.life += 2.1;
      } else {
        p.vx = p.vx * 0.86 + v.vx * 0.14;
        p.vy = p.vy * 0.86 + v.vy * 0.14;
      }
      p.x += p.vx * DT_PART; p.y += p.vy * DT_PART;
      // el aire cálido del umbral asciende suavemente (flotación)
      const zc = clamp(p.z || 0.2, 0.06, Hgeo - 0.08);
      const vz = (p.vz || 0) * 0.96 + (p.warmRise === undefined ? 0.035 : 0.0015);
      p.vz = clamp(vz, -0.05, 0.09);
      p.z = clamp(zc + p.vz * DT_PART, 0.06, Math.max(0.2, Hgeo * 0.72));
      if (p.life > p.maxLife || !puntoDentroPoligono(p.x, p.y, pol) ||
          (cortina === "aire" && p.life > 46) || (cortina === "pvc" && p.life > 60)) {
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
      // altura visual (3D): nace en la boca de descarga, se acerca a la boca de
      // retorno y serpentea en la zona ocupada; nunca atraviesa la carga apilada
      let zTar = clamp(Hgeo * 0.42 + 0.16 * Math.sin(p.life * 0.021 + (p.seed || 0)), 0.2, Hgeo - 0.2);
      for (const s of flujo.salidas) {
        if (s.u && Math.hypot(p.x - s.x, p.y - s.y) < s.r * 1.9) {
          zTar = s.u.bottomY + s.u.eq.A * 0.5;
          break;
        }
      }
      for (const s of flujo.succiones) {
        if (Math.hypot(p.x - s.x, p.y - s.y) < Math.max(0.55, s.r * 1.7)) {
          // la succión tira del aire hacia la altura del equipo
          const uCerca = geo.equipos.reduce((best, u) => {
            const d = Math.hypot(u.x - s.x, u.z - s.y);
            return !best || d < best.d ? { u, d } : best;
          }, null);
          if (uCerca && uCerca.d < 0.9) zTar = uCerca.u.bottomY + 0.10;
          break;
        }
      }
      const z0 = p.z === undefined ? zTar : p.z;
      p.vz = (p.vz || 0) * 0.93 + (zTar - z0) * 0.018 + (Math.random() - 0.5) * 0.012;
      p.vz = clamp(p.vz, -0.11, 0.11);
      let z1 = z0 + p.vz * DT_PART;
      const topCarga = techoCargaEn(p.x, p.y);
      if (topCarga > 0 && z1 < topCarga + 0.04) { z1 = topCarga + 0.04; p.vz = Math.max(0, p.vz); }
      p.z = clamp(z1, 0.06, Hgeo - 0.08);
      if (p.life > 40 && flujo.succiones.length) {
        let reciclar = false;
        for (const s of flujo.succiones) {
          if (Math.hypot(p.x - s.x, p.y - s.y) < s.r) { reciclar = true; break; }
        }
        if (reciclar) { ps[k] = crearParticulaFlujo(false); continue; }
      }
      if (p.life > p.maxLife) { ps[k] = crearParticulaFlujo(false); continue; }
    }
    // color según la temperatura local del aire: azul (frío) → naranja (calor)
    p.t = clamp(muestrearTempFlujo(p.x, p.y, flujo.grid.temp, 0), 0, 1);
    const tr = p.trail;
    tr.push({ x: p.x, y: p.y, z: p.z === undefined ? 0.5 : p.z });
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
  const carga = flujo.carga || calcularCargaFlujo();
  const vDead = 0.28 * (0.7 + 0.3 * cfg.fanSpeed);
  // en disposición bloqueada la carga tapa su volumen según la altura: con
  // una pila baja el aire pasa por encima y deja de contar como zona muerta
  const pPallet = G.modoBloq ? clamp((carga.obstr - 0.30) / 0.70, 0, 1) : 0;
  let sum = 0, sum2 = 0, n = 0, dead = 0, total = 0;
  for (let i = 0; i < G.n; i++) {
    if (!G.activo[i] || G.coil[i]) continue;
    const t = G.temp[i];
    const enPallet = G.pallet[i] >= 0;
    sum += t; sum2 += t * t; n++;
    total++;
    let pDead = 0;
    if (G.vel[i] < vDead) pDead = 1;
    if (enPallet && pPallet > pDead) pDead = pPallet;
    if (t > 0.60) pDead = 1;
    dead += pDead;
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
  if (bloq) heur += 12 + 18 * carga.obstr;
  if (carga.tapaTecho && !bloq) heur += 10;
  if (cfg.fanSpeed < 0.85) heur += 18;
  if (!geo.equipos.length) heur += 45;
  if (cfg.doorOpen) {
    const ct = cortinaFlujo();
    if (ct === "ninguna") heur += 8;
    else if (ct === "pvc") heur += 4;
  }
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

/* Traduce los colores vivos de las capas a tintas legibles sobre el lienzo claro. */
function tintaFlujo(color) {
  const mapa = {
    "#38bdf8": "#0369a1", "#7dd3fc": "#0369a1", "#0ea5e9": "#0369a1",
    "#c084fc": "#6d28d9", "#c4b5fd": "#6d28d9", "#f5d0fe": "#6d28d9", "#a855f7": "#6d28d9",
    "#34d399": "#047857", "#a7f3d0": "#047857", "#22c55e": "#15803d",
    "#fb923c": "#c2410c", "#fdba74": "#c2410c", "#f59e0b": "#b45309", "#fbbf24": "#b45309",
    "#fcd34d": "#92400e", "#fde68a": "#92400e", "#f87171": "#b91c1c",
      "#94a3b8": "#475569", "#cbd5e1": "#475569", "#e2e8f0": "#334155",
    "#f8fafc": "#1e293b", "#f1f5f9": "#1e293b", "#e0f2fe": "#0c4a6e",
    "#fcd34d": "#92400e", "#d97706": "#b45309", "#0284c7": "#0369a1",
  };
  return mapa[String(color).toLowerCase()] || color;
}

function etiquetaFlujo(ctx, x, y, texto, color) {
  const W = flujo.w, H = flujo.h;
  const tinta = tintaFlujo(color);
  ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
  const tw = ctx.measureText(texto).width;
  const bw = tw + 16, bh = 20;
  const bx = clamp(x - bw / 2, 6, Math.max(6, W - bw - 6));
  const by = clamp(y - bh / 2, 6, Math.max(6, H - bh - 6));
  ctx.fillStyle = "rgba(255,255,255,0.94)";
  rectRedondeadoFlujo(ctx, bx, by, bw, bh, 5);
  ctx.fill();
  ctx.strokeStyle = tinta; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.fillStyle = tinta;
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

/**
 * Chorro de impulsión (expulsión) de cada evaporador: penacho azul que nace
 * azul oscuro en la boca (aire más frío) y se aclara al mezclarse y avanzar,
 * con pulsos de aire frío viajando a lo largo del alcance.
 */
function dibujarPlumasFlujo(ctx) {
  const cap = flujo.capas;
  if (!flujo.frentes.length) return;
  const esc = flujo.vista.escala, t = flujo.t;
  const fan = clamp(flujo.config.fanSpeed, 0.5, 1.6);
  ctx.save();
  rutaPoligonoFlujo(ctx);
  ctx.clip();
  for (let fi = 0; fi < flujo.frentes.length; fi++) {
    const f = flujo.frentes[fi];
    const jet = flujo.jets ? flujo.jets[fi] : null;
    const len = Math.max(0.35, (jet ? jet.L : f.alcance) * 0.94);
    const px = -f.fy, py = f.fx;
    const hw = f.ancho / 2 + 0.1;
    const P = (lx, lz) => aPantallaFlujo({ x: f.ox + f.fx * lz + px * lx, y: f.oy + f.fy * lz + py * lx });
    const p0 = P(-hw, 0), p1 = P(hw, 0), p2 = P(hw * 2.1, len), p3 = P(-hw * 2.1, len);
    const o0 = P(0, 0), o1 = P(0, len);
    const a0 = cap.heat ? 0.46 : 0.36;
    // penacho exterior: azul en la boca (lo más frío) → azul claro al mezclarse
    const gr = ctx.createLinearGradient(o0.x, o0.y, o1.x, o1.y);
    gr.addColorStop(0, `rgba(29,78,216,${Math.min(0.52, a0 + 0.1)})`);
    gr.addColorStop(0.3, "rgba(37,99,235,0.24)");
    gr.addColorStop(0.68, "rgba(59,130,246,0.10)");
    gr.addColorStop(1, "rgba(147,197,253,0)");
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y);
    ctx.closePath();
    ctx.fillStyle = gr; ctx.fill();
    // núcleo más frío y estrecho
    const c0 = P(-hw * 0.5, 0), c1 = P(hw * 0.5, 0), c2 = P(hw * 1.15, len * 0.72), c3 = P(-hw * 1.15, len * 0.72);
    const grC = ctx.createLinearGradient(o0.x, o0.y, o1.x, o1.y);
    grC.addColorStop(0, `rgba(30,64,175,${Math.min(0.56, a0 + 0.14)})`);
    grC.addColorStop(0.42, "rgba(37,99,235,0.20)");
    grC.addColorStop(1, "rgba(96,165,250,0)");
    ctx.beginPath();
    ctx.moveTo(c0.x, c0.y); ctx.lineTo(c1.x, c1.y); ctx.lineTo(c2.x, c2.y); ctx.lineTo(c3.x, c3.y);
    ctx.closePath();
    ctx.fillStyle = grC; ctx.fill();
    // bordes del penacho (de azul a azul claro)
    const grB = ctx.createLinearGradient(o0.x, o0.y, o1.x, o1.y);
    grB.addColorStop(0, "rgba(29,78,216,0.42)");
    grB.addColorStop(1, "rgba(147,197,253,0)");
    ctx.strokeStyle = grB; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p3.x, p3.y); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
    // pulsos de aire frío viajando por el chorro (azul oscuro → azul claro)
    const nP = Math.max(2, Math.round(len * 2.2));
    for (let k = 0; k < nP; k++) {
      const u = ((t * 0.55 * fan + k / nP) % 1 + 1) % 1;
      const pos = P(0, u * len);
      const r = Math.max(2, (0.15 + 0.34 * u) * esc);
      const c = colorFlujoRGB(u * 0.42);
      const alfa = (1 - u) * 0.50 + 0.12;
      const gg = ctx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, r);
      gg.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${alfa})`);
      gg.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
      ctx.fillStyle = gg;
      ctx.beginPath(); ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2); ctx.fill();
    }
    // flechas de dirección: más oscuras cerca de la boca, claras al final
    if (esc > 8) {
      const tramos = [[0.42, 0.78, 0.55], [0.8, 1.0, 0.72]];
      for (const [a, b, alfa] of tramos) {
        if (b > 0.55 && len < 0.55) continue;
        const pa = P(0, len * a), pb = P(0, len * b);
        const c = colorFlujoRGB(0.1 + 0.34 * b);
        dibujarFlechaFlujo(ctx, pa.x, pa.y, pb.x, pb.y, `rgba(${c[0]},${c[1]},${c[2]},${alfa})`, 1.4, 5.5);
      }
    }
  }
  ctx.restore();
}

/**
 * Líneas de corriente coloreadas por la temperatura local del aire:
 * salen azul intenso del evaporador (frío), pasan a azul claro al mezclarse
 * y viran a naranja cuando atraviesan aire cálido antes de volver a la succión.
 */
function dibujarLineasFlujo(ctx) {
  if (!flujo.lineas.length) return;
  const cap = flujo.capas, G = flujo.grid;
  if (!G) return;
  const dash = (flujo.t * 46) % 14;
  const NB = 18; // tramos de color a lo largo de la trayectoria
  const cubetas = new Array(NB).fill(null);
  const bucketDe = (p) => Math.min(NB - 1, Math.floor(clamp(muestrearTempFlujo(p.x, p.y, G.temp, 0), 0, 1) * NB));
  for (const pts of flujo.lineas) {
    let prev = null, prevB = -1;
    for (let i = 0; i < pts.length; i++) {
      const s = aPantallaFlujo(pts[i]);
      const b = bucketDe(pts[i]);
      if (prev) {
        const path = cubetas[b] || (cubetas[b] = new Path2D());
        if (b !== prevB) path.moveTo(prev.x, prev.y);
        path.lineTo(s.x, s.y);
      }
      prev = s; prevB = b;
    }
  }
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  ctx.setLineDash([7, 7]);
  ctx.lineDashOffset = -dash;
  ctx.lineWidth = 1.4;
  for (let b = 0; b < NB; b++) {
    if (!cubetas[b]) continue;
    const c = colorFlujoRGB((b + 0.5) / NB);
    ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},0.74)`;
    ctx.stroke(cubetas[b]);
  }
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;
  if (cap.arrows) {
    for (const pts of flujo.lineas) {
      for (const frac of [0.38, 0.76]) {
        const idx = Math.floor(pts.length * frac);
        if (idx < 1 || idx >= pts.length - 1) continue;
        const p1 = aPantallaFlujo(pts[idx - 1]);
        const p2 = aPantallaFlujo(pts[idx + 1]);
        const h = aPantallaFlujo(pts[idx]);
        const ang = Math.atan2(p2.y - p1.y, p2.x - p1.x);
        const c = colorFlujoRGB(clamp(muestrearTempFlujo(pts[idx].x, pts[idx].y, G.temp, 0), 0, 1));
        ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},0.92)`;
        ctx.beginPath();
        ctx.moveTo(h.x + Math.cos(ang) * 6.5, h.y + Math.sin(ang) * 6.5);
        ctx.lineTo(h.x + Math.cos(ang + 2.5) * 5.5, h.y + Math.sin(ang + 2.5) * 5.5);
        ctx.lineTo(h.x + Math.cos(ang - 2.5) * 5.5, h.y + Math.sin(ang - 2.5) * 5.5);
        ctx.closePath(); ctx.fill();
      }
    }
  }
  ctx.lineCap = "butt";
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
      const f = Math.min(1, m / 2.4);
      const L = 7 + f * 9;
      const ax = s.x + ux * L * 0.55, ay = s.y + uy * L * 0.55;
      // el color de la flecha sigue la temperatura del aire en ese punto
      const color = colorFlujoRGB(G.temp[i]);
      const col = `rgba(${color[0]},${color[1]},${color[2]},${(0.52 + 0.40 * f).toFixed(2)})`;
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.15 + 0.35 * f;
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

/**
 * Succión (aspiración) de los evaporadores: halo cálido y filetes naranjas
 * que convergen en espiral hacia la boca de retorno, con la intensidad
 * creciendo a medida que el aire se acerca. El retorno lleva el aire más
 * cálido del circuito, de ahí el naranja.
 */
function dibujarSuccionFlujo(ctx) {
  if (!flujo.succiones.length) return;
  const esc = flujo.vista.escala, t = flujo.t;
  ctx.save();
  rutaPoligonoFlujo(ctx);
  ctx.clip();
  ctx.lineCap = "round";
  flujo.succiones.forEach((s, idx) => {
    const c = aPantallaFlujo({ x: s.x, y: s.y });
    const R = Math.max(0.42, s.r * 1.9 + 0.28) * esc;
    const rBoca = Math.max(2.5, s.r * esc * 0.8);
    // halo cálido alrededor de la boca de retorno
    const halo = ctx.createRadialGradient(c.x, c.y, rBoca * 0.3, c.x, c.y, R);
    halo.addColorStop(0, "rgba(234,88,12,0.28)");
    halo.addColorStop(0.55, "rgba(234,88,12,0.10)");
    halo.addColorStop(1, "rgba(234,88,12,0)");
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(c.x, c.y, R, 0, Math.PI * 2); ctx.fill();
    // filetes que convergen hacia la boca (animados hacia dentro)
    const n = 6;
    for (let j = 0; j < n; j++) {
      const u = ((t * 0.34 + j / n + (idx % 3) * 0.21) % 1 + 1) % 1;
      const a = (j / n) * Math.PI * 2 + idx * 0.8 + 0.28 * Math.sin(t * 0.6 + j + idx);
      const r1 = R * (1 - u * 0.84);
      const r2 = Math.max(rBoca * 0.55, r1 - R * 0.2);
      const x1 = c.x + Math.cos(a) * r1, y1 = c.y + Math.sin(a) * r1;
      const x2 = c.x + Math.cos(a + 0.24) * r2, y2 = c.y + Math.sin(a + 0.24) * r2;
      const alfa = 0.22 + 0.58 * Math.pow(1 - u, 0.7);
      const gr = Math.round(120 - 40 * (1 - u)), bl = Math.round(40 - 26 * (1 - u));
      const mx = (x1 + x2) / 2 + Math.cos(a + 1.57) * 5, my = (y1 + y2) / 2 + Math.sin(a + 1.57) * 5;
      ctx.strokeStyle = `rgba(226,${gr},${bl},${alfa.toFixed(3)})`;
      ctx.lineWidth = 1.9;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo(mx, my, x2, y2); ctx.stroke();
      // punta de flecha hacia la boca de retorno
      const ang = Math.atan2(c.y - y2, c.x - x2);
      ctx.fillStyle = `rgba(194,65,12,${Math.min(0.95, alfa + 0.2).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(x2 + Math.cos(ang) * 5, y2 + Math.sin(ang) * 5);
      ctx.lineTo(x2 + Math.cos(ang + 2.4) * 3.6, y2 + Math.sin(ang + 2.4) * 3.6);
      ctx.lineTo(x2 + Math.cos(ang - 2.4) * 3.6, y2 + Math.sin(ang - 2.4) * 3.6);
      ctx.closePath(); ctx.fill();
    }
    // aro de la boca de retorno
    ctx.strokeStyle = "rgba(194,65,12,0.68)";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(c.x, c.y, rBoca, 0, Math.PI * 2); ctx.stroke();
  });
  ctx.restore();
  ctx.lineCap = "butt";
}

function dibujarPalletsFlujo(ctx) {
  const carga = flujo.carga || calcularCargaFlujo();
  const pct = clamp(carga.pct, 0.04, 1);
  const lleno = carga.tapaTecho;
  const niveles = Math.min(carga.cantidad || 0, 14);
  const txtAltura = `${fmt(carga.h, 2)} m`;
  for (const p of flujo.pallets) {
    const s0 = aPantallaFlujo({ x: p.x, y: p.y });
    const s1 = aPantallaFlujo({ x: p.x + p.w, y: p.y + p.h });
    const w = s1.x - s0.x, h = s1.y - s0.y;
    const r = Math.min(4, Math.min(w, h) * 0.16);
    // cuerpo del bloque
    rectRedondeadoFlujo(ctx, s0.x, s0.y, w, h, r);
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.fill();
    // columna de altura: relleno proporcional desde la base del bloque
    const hf = Math.max(2, (h - 3) * pct);
    rectRedondeadoFlujo(ctx, s0.x + 1.5, s1.y - 1.5 - hf, w - 3, hf, Math.min(3, hf / 2));
    ctx.fillStyle = lleno ? "rgba(251,146,60,0.46)" : "rgba(253,224,71,0.44)";
    ctx.fill();
    // niveles apilados dentro del relleno
    if (niveles >= 2 && niveles <= 14 && hf >= 9 && w >= 12) {
      ctx.strokeStyle = "rgba(180,83,9,0.36)"; ctx.lineWidth = 0.8;
      ctx.beginPath();
      for (let k = 1; k < niveles; k++) {
        const ly = s1.y - 1.5 - (hf * k) / niveles;
        if (ly > s0.y + 2.5) { ctx.moveTo(s0.x + 3, ly); ctx.lineTo(s1.x - 3, ly); }
      }
      ctx.stroke();
    }
    // carga que llega al techo: trama vertical como obstrucción
    if (lleno && w > 16) {
      ctx.strokeStyle = "rgba(180,83,9,0.26)"; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let k = 1; k < 3; k++) {
        const lx = s0.x + (w * k) / 3;
        ctx.moveTo(lx, s0.y + 3); ctx.lineTo(lx, s1.y - 3);
      }
      ctx.stroke();
    }
    // borde
    rectRedondeadoFlujo(ctx, s0.x, s0.y, w, h, r);
    ctx.strokeStyle = lleno || p.bloqueado ? "#d97706" : "#64748b";
    ctx.lineWidth = lleno ? 1.8 : 1.4; ctx.stroke();
    // altura acotada en cada bloque si hay sitio
    if (w >= 34 && h >= 16) {
      ctx.font = "600 9px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const tx = (s0.x + s1.x) / 2, ty = (s0.y + s1.y) / 2 + 0.5;
      ctx.fillStyle = "rgba(255,255,255,0.72)";
      ctx.fillText(txtAltura, tx + 0.7, ty + 0.8);
      ctx.fillStyle = "#92400e";
      ctx.fillText(txtAltura, tx, ty);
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
      ctx.fillStyle = "rgba(255,255,255,0.96)"; ctx.fill();
      ctx.strokeStyle = "#6d28d9"; ctx.lineWidth = 1.6; ctx.stroke();
      const ang = t * 11 * cfg.fanSpeed * ((u.indice % 2) ? -1 : 1);
      ctx.strokeStyle = "#0369a1"; ctx.lineWidth = 1.4; ctx.beginPath();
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
      ctx.fillStyle = "rgba(255,255,255,0.96)"; ctx.fill();
      ctx.strokeStyle = "#6d28d9"; ctx.lineWidth = 1.6; ctx.stroke();
      const frentes = eq.tipo === "biflujo" ? [0.40, -0.40] : [0.40];
      const rFan = Math.max(2.2, eq.D * 0.42 * esc);
      frentes.forEach((fz) => {
        for (let j = 0; j < eq.nFans; j++) {
          const lx = -hx + (eq.L * (j + 0.5)) / eq.nFans;
          const p = pt(lx, eq.P * fz);
          ctx.beginPath(); ctx.arc(p.x, p.y, rFan, 0, Math.PI * 2);
          ctx.fillStyle = "#eef2f7"; ctx.fill();
          ctx.strokeStyle = "#0369a1"; ctx.lineWidth = 1.2; ctx.stroke();
          const a0 = t * 13 * cfg.fanSpeed * (((j + (u.indice || 0)) % 2) ? -1 : 1);
          ctx.beginPath();
          ctx.moveTo(p.x - Math.cos(a0) * rFan * 0.8, p.y - Math.sin(a0) * rFan * 0.8);
          ctx.lineTo(p.x + Math.cos(a0) * rFan * 0.8, p.y + Math.sin(a0) * rFan * 0.8);
          ctx.stroke();
        }
      });
      // boca de retorno (aspiración) en la cara trasera o lateral (biflujo)
      const inset = 2.4 / esc;
      ctx.save();
      ctx.strokeStyle = "rgba(194,65,12,0.88)";
      ctx.lineWidth = Math.max(1.5, Math.min(3, esc * 0.055));
      ctx.setLineDash([Math.max(2.5, esc * 0.075), Math.max(2, esc * 0.06)]);
      ctx.beginPath();
      if (eq.tipo === "biflujo") {
        for (const sgn of [-1, 1]) {
          const a = pt(sgn * (hx - inset), -hz * 0.72), b = pt(sgn * (hx - inset), hz * 0.72);
          ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
        }
      } else {
        const a = pt(-hx * 0.78, -hz + inset), b = pt(hx * 0.78, -hz + inset);
        ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();
      ctx.restore();
    }
    if (flujo.capas.labels) {
      const c = pt(0, 0);
      ctx.font = "bold 9px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.lineWidth = 3; ctx.strokeStyle = "rgba(255,255,255,0.92)";
      ctx.strokeText(`E${(u.indice ?? 0) + 1}`, c.x, c.y);
      ctx.fillStyle = "#6d28d9";
      ctx.fillText(`E${(u.indice ?? 0) + 1}`, c.x, c.y);
    }
  }
}

function dibujarParticulasFlujo(ctx) {
  const ps = flujo.particles;
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i], tr = p.trail;
    // cada partícula toma el color del aire que la rodea: azul (frío) → naranja (calor)
    const tLoc = p.t === undefined ? (p.type === "hot" ? 0.9 : 0.12) : p.t;
    const c = colorFlujoRGB(tLoc);
    const rgb = `${c[0]},${c[1]},${c[2]}`;
    if (tr.length >= 2) {
      ctx.beginPath();
      const s0 = aPantallaFlujo(tr[0]);
      ctx.moveTo(s0.x, s0.y);
      for (let k = 1; k < tr.length; k++) {
        const s = aPantallaFlujo(tr[k]);
        ctx.lineTo(s.x, s.y);
      }
      ctx.strokeStyle = `rgba(${rgb},${p.type === "hot" ? 0.55 : 0.40})`;
      ctx.lineWidth = p.type === "hot" ? 2.1 : 1.6;
      ctx.stroke();
    }
    const h = aPantallaFlujo({ x: p.x, y: p.y });
    ctx.beginPath();
    ctx.arc(h.x, h.y, p.type === "hot" ? 2.3 : 2, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${rgb},0.95)`;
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
    ctx.strokeStyle = "#f2f6fb"; ctx.lineWidth = wallPx + 1; ctx.lineCap = "butt";
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    if (cfg.doorOpen) {
      const cortina = cortinaFlujo();
      if (cortina === "aire") {
        const o = aPantallaFlujo({ x: pu.mx + pu.nx * 0.12 - pu.ux * pu.ancho / 2, y: pu.my + pu.ny * 0.12 - pu.uy * pu.ancho / 2 });
        const e = aPantallaFlujo({ x: pu.mx + pu.nx * 0.12 + pu.ux * pu.ancho / 2, y: pu.my + pu.ny * 0.12 + pu.uy * pu.ancho / 2 });
        const gr = ctx.createLinearGradient(o.x, o.y, e.x, e.y);
        gr.addColorStop(0, "rgba(5,150,105,0.18)");
        gr.addColorStop(0.5, "rgba(5,150,105,0.92)");
        gr.addColorStop(1, "rgba(5,150,105,0.18)");
        ctx.strokeStyle = gr; ctx.lineWidth = Math.max(4, Math.min(9, esc * 0.16)); ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(e.x, e.y); ctx.stroke();
        ctx.lineCap = "butt";
      } else if (cortina === "pvc") {
        // cortina de PVC: banda de láminas flexibles en el umbral que frena el penacho
        const o = aPantallaFlujo({ x: pu.mx + pu.nx * 0.14 - pu.ux * pu.ancho / 2, y: pu.my + pu.ny * 0.14 - pu.uy * pu.ancho / 2 });
        const e = aPantallaFlujo({ x: pu.mx + pu.nx * 0.14 + pu.ux * pu.ancho / 2, y: pu.my + pu.ny * 0.14 + pu.uy * pu.ancho / 2 });
        const gr = ctx.createLinearGradient(o.x, o.y, e.x, e.y);
        gr.addColorStop(0, "rgba(124,58,237,0.20)");
        gr.addColorStop(0.5, "rgba(124,58,237,0.86)");
        gr.addColorStop(1, "rgba(124,58,237,0.20)");
        ctx.strokeStyle = gr; ctx.lineWidth = Math.max(4, Math.min(8, esc * 0.15)); ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(e.x, e.y); ctx.stroke();
        ctx.lineCap = "butt";
        ctx.strokeStyle = "rgba(76,29,149,0.60)"; ctx.lineWidth = 1;
        const nLam = 7;
        for (let k = 1; k < nLam; k++) {
          const f = k / nLam;
          const bx = pu.mx + pu.ux * (f - 0.5) * pu.ancho;
          const by = pu.my + pu.uy * (f - 0.5) * pu.ancho;
          const p0 = aPantallaFlujo({ x: bx + pu.nx * 0.04, y: by + pu.ny * 0.04 });
          const p1 = aPantallaFlujo({ x: bx + pu.nx * 0.26, y: by + pu.ny * 0.26 });
          ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
        }
        const m = aPantallaFlujo({ x: pu.mx, y: pu.my });
        const m2 = aPantallaFlujo({ x: pu.mx + pu.nx * 0.42, y: pu.my + pu.ny * 0.42 });
        dibujarFlechaFlujo(ctx, m.x, m.y, m2.x, m2.y, "rgba(194,65,12,0.62)", 1.6, 5);
      } else {
        ctx.strokeStyle = "rgba(234,88,12,0.92)"; ctx.lineWidth = Math.max(3.5, wallPx * 0.55);
        ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        ctx.setLineDash([]);
        const m = aPantallaFlujo({ x: pu.mx, y: pu.my });
        const m2 = aPantallaFlujo({ x: pu.mx + pu.nx * 0.75, y: pu.my + pu.ny * 0.75 });
        dibujarFlechaFlujo(ctx, m.x, m.y, m2.x, m2.y, "rgba(194,65,12,0.95)", 2, 7);
      }
    } else {
      ctx.strokeStyle = "#334155"; ctx.lineWidth = wallPx + 1;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.strokeStyle = "#0369a1"; ctx.lineWidth = 2.2;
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
    ctx.fillStyle = "rgba(255,255,255,0.86)";
    ctx.fillRect(lx - tw / 2 - 3, ly - 7, tw + 6, 14);
    ctx.fillStyle = "#0369a1"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(txt, lx, ly);
  }

  // etiqueta de cada evaporador (evita solapes entre equipos contiguos)
  const puestasEq = [];
  ctx.font = "600 11px system-ui, sans-serif";
  for (const u of geo.equipos) {
    const eq = u.eq;
    const c = aPantallaFlujo({ x: u.x, y: u.z });
    const cs = Math.cos(u.yaw), sn = Math.sin(u.yaw);
    const fz = eq.tipo === "tobera" ? 0.5 : eq.tipo === "biflujo" ? 0.2 : 0.3;
    const top = aPantallaFlujo({ x: u.x + (-sn) * 0 + sn * fz, y: u.z + cs * fz });
    const sep = Math.max(16, (eq.P / 2) * esc + 14);
    const dir = c.y > flujo.h * 0.42 ? -1 : 1;
    const txt = `E${(u.indice ?? 0) + 1} · ${eq.corto} · ${fmt(eq.qUnidad, 0)} m³/h`;
    const tw = ctx.measureText(txt).width, bw = tw + 16, bh = 20;
    let ty = clamp(top.y + dir * sep, 16, flujo.h - 16);
    for (let intento = 0; intento < 6; intento++) {
      const choca = puestasEq.some((r) =>
        Math.abs((ty - bh / 2) - r.by) < bh + 2 &&
        Math.abs(c.x - (r.bx + r.bw / 2)) < (bw + r.bw) / 2 + 2);
      if (!choca) break;
      const n = Math.floor(intento / 2) + 1;
      ty = clamp(ty + dir * (bh + 3) * n * (intento % 2 === 0 ? 1 : -1), 16, flujo.h - 16);
    }
    puestasEq.push(etiquetaFlujo(ctx, c.x, ty, txt, "#c084fc"));
  }

  // etiqueta de puertas
  const cortinaEt = cortinaFlujo();
  geo.puertas.forEach((pu, k) => {
    const p = aPantallaFlujo({ x: pu.mx - pu.nx * 0.42, y: pu.my - pu.ny * 0.42 });
    const estado = !cfg.doorOpen ? "cerrada"
      : cortinaEt === "aire" ? "cortina de aire"
      : cortinaEt === "pvc" ? "cortina PVC" : "abierta";
    const col = !cfg.doorOpen ? "#38bdf8"
      : cortinaEt === "aire" ? "#34d399"
      : cortinaEt === "pvc" ? "#c4b5fd" : "#fb923c";
    etiquetaFlujo(ctx, p.x, p.y, `Puerta ${k + 1} · ${estado}`, col);
  });

  // llamada inferior según escenario
  const bloqueada = cfg.palletsMode === "bloqueados";
  const carga = flujo.carga || calcularCargaFlujo();
  const pctCarga = Math.round(carga.pct * 100);
  let callout, col = "#38bdf8";
  if (!geo.equipos.length) {
    callout = "⚠️ Sin evaporadores dentro de la planta: ajusta nº de equipos o separación en el cálculo";
    col = "#f59e0b";
  } else if (cfg.fanAngle > 15) {
    callout = "⚠️ Descarga inclinada: el chorro cae y retorna a la succión (cortocircuito)";
    col = "#f87171";
  } else if (cfg.fanAngle <= 8 && !bloqueada && !carga.tapaTecho) {
    callout = "Efecto Coanda: chorro frío a ras de techo recorriendo el perímetro";
    col = "#38bdf8";
  } else if (carga.tapaTecho) {
    callout = `Carga hasta el techo (${fmt(carga.h, 2)} m): el barrido superior queda bloqueado`;
    col = "#f59e0b";
  } else if (bloqueada) {
    callout = `Carga al ${pctCarga} % de H: el aire pasa arriba, pero los pasillos estrechos frenan el retorno`;
    col = "#fbbf24";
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
  ctx.strokeStyle = "#64748b"; ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x, y); ctx.lineTo(x + len, y);
  ctx.moveTo(x, y - 4); ctx.lineTo(x, y + 4);
  ctx.moveTo(x + len, y - 4); ctx.lineTo(x + len, y + 4);
  ctx.stroke();
  ctx.fillStyle = "#475569"; ctx.font = "10px 'Segoe UI', system-ui, sans-serif";
  ctx.textAlign = "left"; ctx.textBaseline = "bottom";
  ctx.fillText(`${m} m`, x, y - 6);
}

/** Escala vertical de altura: H libre frente a la pila de carga elegida. */
function dibujarEscalaAlturaFlujo(ctx) {
  const carga = flujo.carga, geo = flujo.geo;
  if (!carga || !geo || !flujo.pallets.length) return;
  const W = flujo.w, Hp = flujo.h;
  const barX = W - 24, barW = 12;
  const y1 = Hp - 92, y0 = y1 - 70;
  const panelW = 148, panelH = 130;
  const panelX = W - panelW - 8, panelY = y1 + 16 - panelH;
  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,0.94)";
  rectRedondeadoFlujo(ctx, panelX, panelY, panelW, panelH, 8);
  ctx.fill();
  ctx.strokeStyle = "rgba(203,213,225,0.95)"; ctx.lineWidth = 1; ctx.stroke();
  // cabecera con el tipo de unidad elegido
  ctx.font = "700 8px 'Segoe UI', system-ui, sans-serif";
  ctx.textAlign = "left"; ctx.textBaseline = "middle";
  ctx.fillStyle = "#64748b";
  ctx.fillText("ALTURA DE CARGA", panelX + 9, panelY + 12);
  ctx.font = "600 9px 'Segoe UI', system-ui, sans-serif";
  ctx.fillStyle = "#0f172a";
  ctx.fillText(`${carga.cantidad} × ${carga.tipo.corto}`, panelX + 9, panelY + 27);

  // barra vertical H
  rectRedondeadoFlujo(ctx, barX, y0, barW, y1 - y0, 3);
  ctx.fillStyle = "#e2e8f0"; ctx.fill();
  const pct = clamp(carga.pct, 0, 1);
  const hf = pct > 0 ? Math.max(2, (y1 - y0) * pct) : 0;
  if (hf > 0) {
    const gr = ctx.createLinearGradient(0, y1, 0, y1 - hf);
    gr.addColorStop(0, "#0284c7");
    gr.addColorStop(1, carga.tapaTecho ? "#d97706" : "#60a5fa");
    ctx.fillStyle = gr;
    rectRedondeadoFlujo(ctx, barX + 1.5, y1 - hf, barW - 3, hf, 1.5); ctx.fill();
  }
  // marcas de cuarto de altura y techo
  ctx.strokeStyle = "rgba(100,116,139,0.55)"; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let k = 1; k < 4; k++) {
    const ty = y1 - (y1 - y0) * (k / 4);
    ctx.moveTo(barX + barW + 1, ty); ctx.lineTo(barX + barW + 4, ty);
  }
  ctx.stroke();
  ctx.strokeStyle = carga.tapaTecho ? "#d97706" : "#475569"; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(barX - 4, y0); ctx.lineTo(barX + barW + 4, y0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(barX - 4, y1); ctx.lineTo(barX + barW + 4, y1); ctx.stroke();

  // etiquetas
  ctx.textAlign = "right";
  ctx.font = "600 10px 'Segoe UI', system-ui, sans-serif";
  ctx.fillStyle = "#334155";
  ctx.fillText(`H ${fmt(geo.H, 2)} m`, barX - 9, y0 + 2);
  const yFill = y1 - hf;
  const ly = clamp(yFill, y0 + 18, y1 - 6);
  ctx.fillStyle = carga.tapaTecho ? "#b45309" : "#0369a1";
  ctx.fillText(`${fmt(carga.h, 2)} m`, barX - 9, ly - 5);
  ctx.font = "600 9px 'Segoe UI', system-ui, sans-serif";
  ctx.fillStyle = carga.tapaTecho ? "#92400e" : "#64748b";
  ctx.fillText(`${Math.round(pct * 100)} % de H`, barX - 9, ly + 9);
  ctx.restore();
}

/* ============================================================
   VISTA LATERAL: corte vertical a lo largo del eje mayor del recinto
   Muestra la altura real de la mercancía, el chorro frío a techo, el paso
   de aire sobre la carga, el descenso por la pared opuesta y el retorno.
   ============================================================ */
function textoPieVistaFlujo() {
  if (flujo.config.vista === "lateral") {
    if (flujo.modo3d) {
      return "Vista 3D lateral (corte vertical a lo largo del eje mayor) · arrastra para orbitar · chorro frío a techo, paso sobre la carga, descenso y retorno · azul = frío · naranja = calor.";
    }
    return "Vista lateral (corte vertical) · altura real de la mercancía y reparto del aire en altura: chorro frío a techo, paso sobre la carga, descenso y retorno · azul = frío · naranja = calor.";
  }
  if (flujo.config.vista === "planta") {
    return flujo.modo3d
      ? "Vista 3D desde arriba a escala real · bloque = huella real y altura de carga apilada · azul = frío (oscuro más frío) · naranja = calor."
      : "Vista en planta a escala real · azul = frío (oscuro más frío) · naranja = calor · bloque = huella real, relleno = altura de carga.";
  }
  return flujo.modo3d
    ? "Vista 3D en perspectiva a escala real · arrastra para orbitar, rueda para zoom · azul = frío · naranja = calor · bloque = carga real apilada."
    : "Vista en planta a escala real (3D no disponible en este navegador) · azul = frío (oscuro más frío) · naranja = calor · bloque = huella real, relleno = altura de carga.";
}

function datosLateralesFlujo() {
  const geo = flujo.geo, g = geo.g, bb = g.bbox;
  const axisX = g.largo >= g.ancho;
  const minS = axisX ? bb.minX : bb.minY;
  const span = Math.max(0.8, axisX ? g.largo : g.ancho);
  return { axisX, minS, span, H: geo.H || estado.alto || 2.10 };
}

function sEnEjeFlujo(p, d) {
  return (d.axisX ? p.x : p.y) - d.minS;
}

/** Datos proyectados al corte vertical: equipos, puertas, bandas de carga y perfil térmico. */
function infoLateralFlujo(d) {
  const geo = flujo.geo, g = geo.g;
  const equipos = [];
  for (const u of geo.equipos) {
    const eq = u.eq;
    const cs = Math.cos(u.yaw), sn = Math.sin(u.yaw);
    const fx = Math.sin(u.yaw), fy = Math.cos(u.yaw);
    const ext = d.axisX ? Math.abs(cs) * eq.L + Math.abs(sn) * eq.P : Math.abs(sn) * eq.L + Math.abs(cs) * eq.P;
    const s = (d.axisX ? u.x : u.z) - d.minS;
    const y0 = u.bottomY !== undefined ? u.bottomY : Math.max(0.05, d.H - 0.14 - eq.A);
    const alto = eq.tipo === "tobera" ? eq.A * 0.55 : eq.A;
    const esTecho = eq.tipo === "bajoperfil" || eq.tipo === "dj" || eq.tipo === "biflujo";
    const dir = eq.tipo === "tobera" || eq.tipo === "piso" ? 0 : ((d.axisX ? fx : fy) >= 0 ? 1 : -1);
    equipos.push({ s, dir, ext, y0, alto, u, eq, techo: esTecho });
  }
  const puertas = geo.puertas.map((pu) => ({
    s: (d.axisX ? pu.mx : pu.my) - d.minS,
    ancho: pu.ancho, abierta: flujo.config.doorOpen,
  }));
  // bandas de mercancía proyectadas sobre el eje y fusionadas
  const crudas = [];
  for (const p of flujo.pallets) {
    const s0 = (d.axisX ? p.x : p.y) - d.minS;
    const s1 = s0 + (d.axisX ? p.w : p.h);
    if (s1 > s0) crudas.push({ s0: clamp(s0, 0, d.span), s1: clamp(s1, 0, d.span) });
  }
  crudas.sort((a, b) => a.s0 - b.s0);
  const bandas = [];
  for (const b of crudas) {
    const ult = bandas[bandas.length - 1];
    if (ult && b.s0 <= ult.s1 + 0.10) ult.s1 = Math.max(ult.s1, b.s1);
    else bandas.push({ s0: b.s0, s1: b.s1 });
  }
  // perfil térmico del plano a lo largo del eje (media en el ancho)
  const bb = g.bbox;
  const N = 40, perfil = new Float32Array(N);
  const midP = (d.axisX ? (bb.minY + bb.maxY) : (bb.minX + bb.maxX)) / 2;
  const halfP = (d.axisX ? (bb.maxY - bb.minY) : (bb.maxX - bb.minX)) / 2;
  for (let i = 0; i < N; i++) {
    const s = ((i + 0.5) / N) * d.span + d.minS;
    let suma = 0, cnt = 0;
    for (const f of [0.3, 0.5, 0.7]) {
      const x = d.axisX ? s : midP + (f - 0.5) * 2 * halfP;
      const y = d.axisX ? midP + (f - 0.5) * 2 * halfP : s;
      const t = tempEnPuntoFlujo(x, y);
      if (t !== null) { suma += t; cnt++; }
    }
    perfil[i] = cnt ? suma / cnt : 0.25;
  }
  return { ...d, equipos, puertas, bandas, perfil, N };
}

/** Temperatura normalizada (0..1) del aire en el corte lateral (s, z). */
function tempLateralEn(s, z, info) {
  const carga = flujo.carga || calcularCargaFlujo();
  const cfg = flujo.config;
  const H = info.H, span = info.span;
  const hn = clamp(z / H, 0, 1);
  const i = clamp(Math.floor((s / span) * info.N), 0, info.N - 1);
  const tPlan = info.perfil[i];
  const techo = Math.exp(-Math.pow((H - z) / (0.14 * H + 0.14), 1.5));
  // frío procedente de los evaporadores de techo
  let dEq = span;
  for (const e of info.equipos) dEq = Math.min(dEq, Math.abs(s - e.s));
  const fanM = clamp(cfg.fanSpeed || 1, 0.4, 1.6);
  const frio = Math.exp(-dEq / (0.55 * span + 0.9)) * techo * clamp(0.55 + 0.28 * fanM, 0, 1);
  // descenso del chorro por la pared opuesta
  let pared = 0;
  for (const e of info.equipos) {
    if (!e.dir) continue;
    const ds = e.dir > 0 ? (span - s) : s;
    pared = Math.max(pared, Math.exp(-Math.pow(ds / (0.10 * span + 0.25), 2)));
  }
  pared *= (1 - 0.78 * hn) * (carga.tapaTecho ? 0.22 : 1) * (0.45 + 0.55 * (1 - carga.obstr));
  // aire cálido en el suelo y en el umbral de la puerta
  const suelo = Math.exp(-z / (0.14 * H + 0.08));
  let puertaCerca = 0;
  for (const pu of info.puertas) {
    puertaCerca = Math.max(puertaCerca, Math.exp(-Math.pow((s - pu.s) / (0.09 * span + 0.30), 2)));
  }
  const inf = infoCortinaFlujo();
  const frac = cfg.doorOpen ? inf.fraccion : 0;
  const motor = cfg.doorOpen ? inf.motor : 0;
  const calPuerta = puertaCerca * Math.exp(-z / (0.50 * H + 0.25)) * (0.30 + 0.70 * frac) * (1 + motor * 3);
  // zona de mercancía
  let enCarga = false;
  for (const b of info.bandas) if (s >= b.s0 && s <= b.s1) { enCarga = true; break; }
  const sobreCarga = enCarga && z <= carga.h + 0.04;
  const calCarga = sobreCarga ? 1 : (enCarga ? Math.exp(-(z - carga.h) / 0.22) : 0);
  // mezcla vertical: capa alta más fría, suelo más cálido
  let t = tPlan * 0.52 + 0.14;
  t -= 0.42 * frio;
  t -= 0.26 * pared;
  t += 0.20 * suelo * (0.55 + 0.45 * (1 - frio));
  t += 0.22 * calCarga * (0.45 + 0.55 * carga.obstr);
  t += 0.40 * calPuerta;
  t += 0.05 * (1 - hn) * (1 - pared);
  if (carga.tapaTecho) {
    if (z < carga.h) t += 0.10; else t -= 0.04;
  }
  return clamp(t, 0.03, 1);
}

function actualizarMapaLateral(info) {
  const cols = 128, rows = Math.max(36, Math.round(128 * (info.H / info.span)));
  if (!flujo.offLat) {
    flujo.offLat = { canvas: document.createElement("canvas"), ctx: null, img: null, cols: 0, rows: 0 };
  }
  const O = flujo.offLat;
  if (O.cols !== cols || O.rows !== rows) {
    O.cols = cols; O.rows = rows;
    O.canvas.width = cols; O.canvas.height = rows;
    O.ctx = O.canvas.getContext("2d");
    O.img = O.ctx.createImageData(cols, rows);
  }
  const data = O.img.data;
  for (let r = 0; r < rows; r++) {
    const z = (1 - (r + 0.5) / rows) * info.H;
    for (let c = 0; c < cols; c++) {
      const s = ((c + 0.5) / cols) * info.span;
      const rgb = tempFlujoRGB(tempLateralEn(s, z, info));
      const k = (r * cols + c) * 4;
      data[k] = rgb[0]; data[k + 1] = rgb[1]; data[k + 2] = rgb[2]; data[k + 3] = 250;
    }
  }
  O.ctx.putImageData(O.img, 0, 0);
  return O.canvas;
}

function dibujarFlujoLateral(ctx, W, Hp) {
  const geo = flujo.geo, cfg = flujo.config, cap = flujo.capas;
  const carga = flujo.carga || calcularCargaFlujo();
  if (!flujo.vistaLat) calcularVistaFlujo();
  const v = flujo.vistaLat;
  const info = infoLateralFlujo(datosLateralesFlujo());
  const P = (s, z) => ({ x: v.ox + (s - v.cx) * v.escala, y: v.oy + (v.cz - z) * v.escala });
  const H = info.H, span = info.span, esc = v.escala, t = flujo.t;
  const fan = clamp(cfg.fanSpeed, 0.5, 1.6);
  const tl = P(0, H), br = P(span, 0);
  const x0 = tl.x, x1 = br.x, y0 = tl.y, y1 = br.y;
  const rw = x1 - x0, rh = y1 - y0;

  const textoCota = (txt, x, y, col, align) => {
    const tinta = tintaFlujo(col);
    ctx.font = "700 10px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = align || "center"; ctx.textBaseline = "middle";
    ctx.lineWidth = 3.5; ctx.strokeStyle = "rgba(255,255,255,0.92)";
    ctx.strokeText(txt, x, y); ctx.fillStyle = tinta; ctx.fillText(txt, x, y);
  };

  // rejilla métrica de fondo
  ctx.save();
  ctx.strokeStyle = "rgba(100,116,139,0.14)"; ctx.lineWidth = 1;
  const paso = esc >= 46 ? 0.5 : 1;
  ctx.beginPath();
  for (let s = 0; s <= span + 1e-6; s += paso) { const p = P(s, 0); ctx.moveTo(p.x, y0 - 16); ctx.lineTo(p.x, y1 + 10); }
  for (let z = 0; z <= H + 1e-6; z += paso) { const p = P(0, z); ctx.moveTo(x0 - 12, p.y); ctx.lineTo(x1 + 12, p.y); }
  ctx.stroke();
  ctx.restore();

  /* ---------- interior del recinto (recortado) ---------- */
  ctx.save();
  ctx.beginPath(); ctx.rect(x0, y0, rw, rh); ctx.clip();
  ctx.fillStyle = "#eef2f8"; ctx.fillRect(x0, y0, rw, rh);
  if (cap.heat) {
    const mapa = actualizarMapaLateral(info);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ctx.globalAlpha = 0.92;
    ctx.drawImage(mapa, x0, y0, rw, rh);
    ctx.globalAlpha = 1;
  }

  // chorro frío a ras de techo desde cada evaporador de techo
  for (const e of info.equipos) {
    if (!e.techo || !e.dir) continue;
    const sFront = e.s + e.dir * (e.ext / 2 + 0.05);
    const sEnd = e.dir > 0 ? span : 0;
    let len = Math.abs(sEnd - sFront);
    if (carga.tapaTecho) {
      for (const b of info.bandas) {
        if (e.dir > 0 && b.s0 > sFront) len = Math.min(len, b.s0 - sFront);
        if (e.dir < 0 && b.s1 < sFront) len = Math.min(len, sFront - b.s1);
      }
    }
    if (len < 0.12) continue;
    const zc = H - Math.min(0.15, H * 0.065);
    const zTop = Math.min(H - 0.02, zc + 0.13);
    const zBot = Math.max(0.05, zc - 0.16);
    const p0 = P(sFront, zTop), p1 = P(sFront, zBot);
    const p2 = P(sFront + e.dir * len, zBot), p3 = P(sFront + e.dir * len, zTop);
    const c0 = P(sFront, zc), c1 = P(sFront + e.dir * len, zc);
    const gr = ctx.createLinearGradient(c0.x, c0.y, c1.x, c1.y);
    gr.addColorStop(0, "rgba(29,78,216,0.46)");
    gr.addColorStop(0.35, "rgba(37,99,235,0.24)");
    gr.addColorStop(1, "rgba(96,165,250,0.05)");
    ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p3.x, p3.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p1.x, p1.y); ctx.closePath();
    ctx.fillStyle = gr; ctx.fill();
    // flechas de dirección del chorro
    if (cap.arrows) {
      const nA = Math.max(1, Math.round(len / 1.15));
      for (let k = 0; k < nA; k++) {
        const f0 = (k + 0.15) / nA, f1 = (k + 0.70) / nA;
        const a = P(sFront + e.dir * len * f0, zc), b = P(sFront + e.dir * len * f1, zc);
        const cc = colorFlujoRGB(0.10 + 0.22 * f0);
        dibujarFlechaFlujo(ctx, a.x, a.y, b.x, b.y, `rgba(${cc[0]},${cc[1]},${cc[2]},0.92)`, 1.6, 6);
      }
    }
    // pulsos animados de aire frío viajando por el techo
    if (cap.particles || cap.stream) {
      const nP = Math.max(2, Math.round(len * 2.2));
      for (let k = 0; k < nP; k++) {
        const u = ((t * 0.5 * fan + k / nP) % 1 + 1) % 1;
        const pos = P(sFront + e.dir * len * u, zc);
        const r = Math.max(2, (0.05 + 0.11 * u) * esc);
        const cc = colorFlujoRGB(u * 0.38);
        const gg = ctx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, r);
        gg.addColorStop(0, `rgba(${cc[0]},${cc[1]},${cc[2]},${0.6 * (1 - u * 0.7)})`);
        gg.addColorStop(1, `rgba(${cc[0]},${cc[1]},${cc[2]},0)`);
        ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (cap.arrows && !carga.tapaTecho) {
      // descenso del aire frío por la pared opuesta
      const sWall = e.dir > 0 ? span - 0.10 : 0.10;
      [[0.93, 0.68], [0.66, 0.42], [0.40, 0.14]].forEach(([za, zb], idx) => {
        const a = P(sWall - e.dir * 0.02, H * za), b = P(sWall - e.dir * 0.02, H * zb);
        dibujarFlechaFlujo(ctx, a.x, a.y, b.x, b.y, `rgba(3,105,161,${0.85 - idx * 0.2})`, 1.5, 5.5);
      });
      // retorno cálido por el suelo hacia el evaporador
      const nR = 4;
      for (let k = 0; k < nR; k++) {
        const fa = (k + 0.15) / nR, fb = (k + 0.65) / nR;
        const s0r = sWall - e.dir * len * fa * 0.86;
        const s1r = sWall - e.dir * len * fb * 0.86;
        const a = P(s0r, 0.16), b = P(s1r, 0.16);
        const cc = colorFlujoRGB(0.62);
        dibujarFlechaFlujo(ctx, a.x, a.y, b.x, b.y, `rgba(${cc[0]},${cc[1]},${cc[2]},0.72)`, 1.3, 5);
      }
    } else if (cap.arrows && carga.tapaTecho) {
      // chorro bloqueado: se frena contra la carga que tapa el techo
      const sBlock = sFront + e.dir * len;
      const a = P(sBlock, H - 0.10), b = P(sBlock, Math.max(0.1, Math.min(H - 0.04, carga.h + 0.35)));
      dibujarFlechaFlujo(ctx, a.x, a.y, b.x, b.y, "rgba(217,119,6,0.92)", 1.6, 6);
    }
  }

  // mercancía: silueta de los bloques proyectados con su altura real
  if (cap.pallets) {
    let etiqPuesta = false;
    for (const b of info.bandas) {
      const a = P(b.s0, 0), c = P(b.s1, carga.h);
      const bw = c.x - a.x, bh = a.y - c.y;
      if (bw < 2 || bh < 1) continue;
      ctx.fillStyle = carga.tapaTecho ? "rgba(254,243,199,0.96)" : "rgba(255,255,255,0.94)";
      ctx.fillRect(a.x, c.y, bw, bh);
      const nv = Math.min(carga.cantidad || 1, 14);
      const grL = ctx.createLinearGradient(0, c.y, 0, a.y);
      grL.addColorStop(0, carga.tapaTecho ? "rgba(245,158,11,0.42)" : "rgba(251,191,36,0.30)");
      grL.addColorStop(1, "rgba(245,158,11,0.10)");
      ctx.fillStyle = grL; ctx.fillRect(a.x + 1.5, c.y + 1.5, Math.max(0, bw - 3), Math.max(0, bh - 3));
      if (nv >= 2 && bh >= 10) {
        ctx.strokeStyle = "rgba(180,83,9,0.38)"; ctx.lineWidth = 0.8;
        ctx.beginPath();
        for (let k = 1; k < nv; k++) {
          const ly = a.y - (bh * k) / nv;
          if (ly > c.y + 2) { ctx.moveTo(a.x + 3, ly); ctx.lineTo(a.x + bw - 3, ly); }
        }
        ctx.stroke();
      }
      ctx.strokeStyle = carga.tapaTecho ? "#d97706" : "#b45309";
      ctx.lineWidth = carga.tapaTecho ? 1.8 : 1.3;
      ctx.strokeRect(a.x + 0.5, c.y + 0.5, bw - 1, bh - 1);
      if (!etiqPuesta && bw >= 60 && bh >= 20) {
        etiqPuesta = true;
        const tx = a.x + bw / 2, ty = c.y + bh / 2;
        textoCota(`Mercancía ${fmt(carga.h, 2)} m`, tx, ty, "#fde68a");
      }
    }
  }

  // partículas de aire proyectadas al corte
  if (cap.particles) {
    for (const p of flujo.particles) {
      const s = clamp(sEnEjeFlujo(p, info), 0, span);
      const tp = clamp(p.t === undefined ? (p.type === "hot" ? 0.9 : 0.14) : p.t, 0, 1);
      const z = p.type === "hot"
        ? clamp(H * (0.30 + 0.18 * Math.sin(p.life * 0.11 + p.x * 3)), 0.05, H - 0.05)
        : clamp(H * (0.92 - 0.66 * tp), 0.06, H - 0.06);
      const pt = P(s, z);
      const cc = colorFlujoRGB(tp);
      if (p.trail && p.trail.length >= 2) {
        ctx.beginPath();
        let first = true;
        for (let k = 0; k < p.trail.length; k += 2) {
          const q = p.trail[k];
          const qs = clamp(sEnEjeFlujo(q, info), 0, span);
          const sp = P(qs, z);
          if (first) { ctx.moveTo(sp.x, sp.y); first = false; } else ctx.lineTo(sp.x, sp.y);
        }
        ctx.strokeStyle = `rgba(${cc[0]},${cc[1]},${cc[2]},${p.type === "hot" ? 0.42 : 0.34})`;
        ctx.lineWidth = p.type === "hot" ? 2 : 1.6; ctx.lineCap = "round"; ctx.stroke(); ctx.lineCap = "butt";
      }
      ctx.beginPath(); ctx.arc(pt.x, pt.y, p.type === "hot" ? 2.4 : 2.1, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${cc[0]},${cc[1]},${cc[2]},0.95)`; ctx.fill();
    }
  }
  ctx.restore(); // fin del recorte interior

  /* ---------- muros, techo y suelo del corte ---------- */
  ctx.save();
  ctx.lineJoin = "miter";
  ctx.strokeStyle = "#334155"; ctx.lineWidth = clamp(esc * 0.16, 5, 10);
  ctx.strokeRect(x0, y0, rw, rh);
  ctx.strokeStyle = "#64748b"; ctx.lineWidth = 2;
  ctx.strokeRect(x0, y0, rw, rh);
  ctx.strokeStyle = "#475569"; ctx.lineWidth = Math.max(3, esc * 0.06);
  ctx.beginPath(); ctx.moveTo(x0, y1); ctx.lineTo(x1, y1); ctx.stroke();
  ctx.restore();

  /* ---------- puertas proyectadas en el corte ---------- */
  for (let k = 0; k < info.puertas.length; k++) {
    const pu = info.puertas[k];
    const pH = Math.min(2.05, H * 0.86);
    const a = P(pu.s - pu.ancho / 2, pH), b = P(pu.s + pu.ancho / 2, 0);
    const bw = Math.max(9, b.x - a.x), bh = Math.max(9, b.y - a.y);
    ctx.save();
    ctx.fillStyle = pu.abierta ? "rgba(234,88,12,0.10)" : "rgba(3,105,161,0.08)";
    ctx.fillRect(a.x, a.y, bw, bh);
    ctx.strokeStyle = pu.abierta ? "#c2410c" : "#0369a1";
    ctx.lineWidth = 2; ctx.setLineDash(pu.abierta ? [5, 4] : []); ctx.strokeRect(a.x, a.y, bw, bh);
    ctx.setLineDash([]);
    if (pu.abierta) {
      const ct = cortinaFlujo();
      if (ct === "aire") {
        // cortina de aire: lámina horizontal en la parte alta del hueco
        const yA = a.y + bh * 0.30;
        const grC = ctx.createLinearGradient(a.x, yA, b.x, yA);
        grC.addColorStop(0, "rgba(5,150,105,0.18)"); grC.addColorStop(0.5, "rgba(5,150,105,0.92)"); grC.addColorStop(1, "rgba(5,150,105,0.18)");
        ctx.strokeStyle = grC; ctx.lineWidth = Math.max(4, Math.min(8, esc * 0.14)); ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(a.x + 3, yA); ctx.lineTo(b.x - 3, yA); ctx.stroke(); ctx.lineCap = "butt";
        const f = (t * 1.6) % 1;
        const fx = a.x + 4 + (bw - 8) * (f < 0.5 ? f * 2 : 2 - f * 2);
        dibujarFlechaFlujo(ctx, fx - 8, yA, fx + 8, yA, "rgba(4,120,87,0.95)", 1.4, 5);
        textoCota("Cortina de aire", (a.x + b.x) / 2, a.y - 9, "#34d399");
      } else if (ct === "pvc") {
        // láminas de PVC colgando del dintel
        const nL = Math.max(3, Math.round(bw / 9));
        ctx.strokeStyle = "rgba(109,40,217,0.85)"; ctx.lineWidth = Math.max(1.4, Math.min(3, bw / (nL * 2.6)));
        for (let i = 0; i < nL; i++) {
          const lx = a.x + (bw * (i + 0.5)) / nL;
          const largo = bh * (0.88 + 0.07 * Math.sin(t * 2.2 + i));
          ctx.beginPath(); ctx.moveTo(lx, a.y + 2);
          ctx.lineTo(lx + Math.sin(t * 1.7 + i) * 1.2, a.y + 2 + largo); ctx.stroke();
        }
        ctx.strokeStyle = "rgba(109,40,217,0.9)"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, a.y); ctx.stroke();
        textoCota("Cortina PVC", (a.x + b.x) / 2, a.y - 9, "#c4b5fd");
      } else {
        // infiltración: flecha cálida entrando por el umbral
        const fa = (t * 1.3) % 1;
        const mx = (a.x + b.x) / 2, my = a.y + bh * (0.35 + 0.3 * fa);
        dibujarFlechaFlujo(ctx, mx - 10, my, mx + 12, my, "rgba(194,65,12,0.9)", 1.8, 6);
        textoCota("Sin cortina", (a.x + b.x) / 2, a.y - 9, "#fb923c");
      }
    }
    if (cap.labels) textoCota(`Puerta ${k + 1}`, (a.x + b.x) / 2, b.y - 10, pu.abierta ? "#fdba74" : "#7dd3fc");
    ctx.restore();
  }

  /* ---------- evaporadores en el corte ---------- */
  const puestasLat = [];
  ctx.font = "600 11px system-ui, sans-serif";
  for (const e of info.equipos) {
    const eq = e.eq;
    const a = P(e.s - e.ext / 2, e.y0 + e.alto);
    const b = P(e.s + e.ext / 2, e.y0);
    const bw = Math.max(6, b.x - a.x), bh = Math.max(5, b.y - a.y);
    rectRedondeadoFlujo(ctx, a.x, a.y, bw, bh, 4);
    ctx.fillStyle = "rgba(255,255,255,0.96)"; ctx.fill();
    ctx.strokeStyle = "#6d28d9"; ctx.lineWidth = 1.6; ctx.stroke();
    const rFan = clamp((eq.D / 2) * esc, 2.5, Math.min(bh * 0.42, bw / (eq.nFans * 2.4)));
    for (let j = 0; j < eq.nFans; j++) {
      const fx = a.x + (bw * (j + 0.5)) / eq.nFans;
      const fy = a.y + bh * 0.5;
      ctx.beginPath(); ctx.arc(fx, fy, rFan, 0, Math.PI * 2);
      ctx.fillStyle = "#eef2f7"; ctx.fill();
      ctx.strokeStyle = "#0369a1"; ctx.lineWidth = 1.2; ctx.stroke();
      const a0 = t * 12 * fan * (((j + (e.u.indice || 0)) % 2) ? -1 : 1);
      ctx.beginPath();
      for (let k = 0; k < 4; k++) {
        const ang = a0 + (k * Math.PI) / 2;
        ctx.moveTo(fx, fy);
        ctx.lineTo(fx + Math.cos(ang) * rFan * 0.82, fy + Math.sin(ang) * rFan * 0.82);
      }
      ctx.stroke();
    }
    if (cap.labels) {
      const txt = `E${(e.u.indice ?? 0) + 1} · ${eq.corto} · ${eq.nFans} vent.`;
      const tw = ctx.measureText(txt).width + 16, bh = 20;
      const lx = clamp(a.x + bw / 2, 80, W - 80);
      let ly = Math.max(18, a.y - 14);
      for (let intento = 0; intento < 5; intento++) {
        const choca = puestasLat.some((r) =>
          Math.abs(ly - r.y) < bh + 2 &&
          Math.abs(lx - r.x) < (tw + r.w) / 2 + 2);
        if (!choca) break;
        ly = Math.max(14, ly - (bh + 3));
      }
      puestasLat.push({ x: lx, y: ly, w: tw });
      etiquetaFlujo(ctx, lx, ly, txt, "#c084fc");
    }
  }

  /* ---------- cotas de altura: carga y paso libre ---------- */
  const sDim = span * 0.955;
  const dF = P(sDim, 0), dL = P(sDim, Math.max(0, carga.h)), dT = P(sDim, H);
  ctx.save();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = "#b45309";
  ctx.beginPath(); ctx.moveTo(dF.x, dF.y); ctx.lineTo(dL.x, dL.y); ctx.stroke();
  [dF, dL, dT].forEach((p) => { ctx.beginPath(); ctx.moveTo(p.x - 4, p.y); ctx.lineTo(p.x + 4, p.y); ctx.stroke(); });
  textoCota(`Carga ${fmt(carga.h, 2)} m`, dL.x - 7, (dF.y + dL.y) / 2, "#fbbf24", "right");
  const pasoLibre = Math.max(0, H - carga.h);
  if (pasoLibre > 0.10) {
    ctx.strokeStyle = "#0369a1";
    ctx.beginPath(); ctx.moveTo(dL.x, dL.y); ctx.lineTo(dT.x, dT.y); ctx.stroke();
    textoCota(`Paso ${fmt(pasoLibre, 2)} m`, dT.x - 7, (dL.y + dT.y) / 2, "#7dd3fc", "right");
  } else {
    textoCota("Tapa el techo", dT.x - 7, dT.y + 14, "#fbbf24", "right");
  }
  ctx.restore();

  // cota de altura total y escala
  etiquetaFlujo(ctx, x0 + 54, y0 - 16, `H ${fmt(H, 2)} m`, "#7dd3fc");
  {
    const m = esc >= 36 ? 2 : 1;
    const len = m * esc, bx = 14, by = Math.min(y1 + 24, Hp - 108);
    ctx.strokeStyle = "#64748b"; ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(bx, by); ctx.lineTo(bx + len, by);
    ctx.moveTo(bx, by - 4); ctx.lineTo(bx, by + 4);
    ctx.moveTo(bx + len, by - 4); ctx.lineTo(bx + len, by + 4);
    ctx.stroke();
    ctx.fillStyle = "#475569"; ctx.font = "10px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "left"; ctx.textBaseline = "bottom";
    ctx.fillText(`${m} m`, bx, by - 6);
  }

  /* ---------- llamada inferior ---------- */
  const pctCarga = Math.round(clamp(carga.pct, 0, 1) * 100);
  let callout, colC = "#38bdf8";
  if (!geo.equipos.length) {
    callout = "⚠️ Sin evaporadores dentro del recinto: ajusta nº de equipos o separación";
    colC = "#f59e0b";
  } else if (carga.tapaTecho) {
    callout = `Mercancía hasta el techo (${fmt(carga.h, 2)} m · ${pctCarga} % H): el chorro no barre la carga y el retorno se cortocircuita`;
    colC = "#fbbf24";
  } else if (carga.h > 0.05) {
    callout = `Mercancía ${fmt(carga.h, 2)} m (${pctCarga} % H) · paso libre ${fmt(pasoLibre, 2)} m · chorro a techo, descenso y retorno`;
    colC = "#7dd3fc";
  } else {
    callout = "Sin mercancía: el chorro frío recorre el techo, desciende por la pared opuesta y retorna por el suelo";
    colC = "#7dd3fc";
  }
  etiquetaFlujo(ctx, W / 2, Hp - 92, callout, colC);
}

function dibujarFlujo() {
  // Simulación representada en 3D real (Three.js) cuando WebGL está disponible
  if (flujo.modo3d && typeof dibujarFlujo3D === "function") {
    dibujarFlujo3D();
    return;
  }
  const ctx = flujo.ctx, W = flujo.w, H = flujo.h;
  if (!ctx || !W || !H) return;
  ctx.setTransform(flujo.dpr, 0, 0, flujo.dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const bg = ctx.createRadialGradient(W / 2, H * 0.45, 40, W / 2, H * 0.45, Math.max(W, H) * 0.72);
  bg.addColorStop(0, "#ffffff"); bg.addColorStop(1, "#e8eef7");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

  const geo = flujo.geo, G = flujo.grid;
  if (!flujo.ajustado || !geo || !G) {
    ctx.fillStyle = "#64748b"; ctx.font = "13px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("Pulsa «Ajustar a la planta actual» para iniciar la simulación", W / 2, H / 2);
    return;
  }
  if (flujo.config.vista === "lateral" && !flujo.modo3d) {
    dibujarFlujoLateral(ctx, W, H);
    return;
  }
  const cap = flujo.capas, esc = flujo.vista.escala;

  // grilla métrica de fondo
  const w0 = aMundoFlujo(0, 0), w1 = aMundoFlujo(W, H);
  const paso = esc >= 46 ? 0.5 : esc >= 16 ? 1 : 2;
  ctx.strokeStyle = "rgba(100,116,139,0.14)"; ctx.lineWidth = 1; ctx.beginPath();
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
  ctx.fillStyle = "#edf2f8";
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
  dibujarSuccionFlujo(ctx);
  if (cap.pallets) dibujarPalletsFlujo(ctx);
  dibujarEquiposFlujo(ctx);
  if (cap.particles) dibujarParticulasFlujo(ctx);

  // muros del recinto (banda oscura + filo)
  const wallPx = clamp(esc * 0.17, 5, 11);
  rutaPoligonoFlujo(ctx);
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#334155"; ctx.lineWidth = wallPx + 3; ctx.stroke();
  rutaPoligonoFlujo(ctx);
  ctx.strokeStyle = "#64748b"; ctx.lineWidth = 2; ctx.stroke();
  ctx.lineJoin = "miter";

  dibujarPuertasFlujo(ctx, wallPx);
  if (cap.labels) dibujarEtiquetasFlujo(ctx);
  dibujarEscalaFlujo(ctx);
  if (cap.pallets) dibujarEscalaAlturaFlujo(ctx);
}

/* ---------- HUD, diagnóstico y detalle ---------- */
function actualizarHUD() {
  if (!flujo.geo) return;
  const m = flujo.metricas, geo = flujo.geo, cfg = flujo.config;
  const carga = flujo.carga || calcularCargaFlujo();
  const pctCarga = Math.round(carga.pct * 100);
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
      texto = "Alerta: no hay evaporadores dentro de la planta; ajusta el nº de equipos o la separación en el cálculo térmico.";
      tipo = "bad";
    } else {
      const ct = cortinaFlujo();
      const malos = [], buenos = [];
      if (carga.tapaTecho) malos.push(`carga hasta el techo (${fmt(carga.h, 2)} m = ${pctCarga} % H)`);
      else if (cfg.palletsMode === "bloqueados") malos.push("pasillos estrechos por carga bloqueada");
      if (cfg.fanAngle > 15) malos.push("cortocircuito por descarga inclinada");
      if (cfg.doorOpen && ct === "ninguna") malos.push("infiltración por puerta abierta sin cortina");
      if (cfg.fanSpeed < 0.85) malos.push("baja velocidad del ventilador");
      if (cfg.doorOpen && ct === "aire") buenos.push("cortina de aire activa");
      if (cfg.doorOpen && ct === "pvc") buenos.push("cortina de PVC frenando la infiltración");
      if (cfg.palletsMode === "espaciados" && cfg.fanAngle <= 8 && !carga.tapaTecho) buenos.push("efecto Coanda con pasillos libres");
      if (cfg.fanSpeed > 1.15) buenos.push("ventilador a alta velocidad");
      if (malos.length) {
        const grave = carga.tapaTecho || cfg.fanAngle > 15 || (cfg.doorOpen && ct === "ninguna");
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
  const hintCt = document.getElementById("flCurtainHint");
  if (hintCt) {
    const txtCt = textoCortinaFlujo();
    if (hintCt.textContent !== txtCt) hintCt.textContent = txtCt;
  }

  // diagnóstico razonado
  const diag = document.getElementById("flDiagList");
  if (diag) {
    const items = [];
    const add = (tipo, txt) => items.push({ tipo, txt });
    const ang = cfg.fanAngle;
    if (ang <= 8) {
      if (cfg.palletsMode === "espaciados" && !carga.tapaTecho) add("ok", `Efecto Coanda (${ang}°): descarga a ras de techo con pasillos libres y carga al ${pctCarga} % H; el aire recorre el perímetro antes de descender.`);
      else if (carga.tapaTecho) add("warn", `Descarga a ras de techo (${ang}°), pero la carga hasta el techo bloquea el barrido superior.`);
      else add("warn", `Descarga a ras de techo (${ang}°), pero la carga al ${pctCarga} % H está en disposición bloqueada: los pasillos estrechos frenan el retorno.`);
    } else if (ang <= 15) {
      add("warn", `Ángulo de ${ang}°: transición; el chorro empieza a separarse del techo.`);
    } else {
      add("bad", `Ángulo de ${ang}°: el chorro cae antes de recorrer el cuarto y regresa a la succión (cortocircuito).`);
    }
    if (carga.excede) add("warn", `Altura de carga ${fmt(carga.hNominal, 2)} m (${carga.cantidad} × ${fmt(carga.tipo.hUnidad, 2)} m) supera la altura libre de ${fmt(geo.H, 2)} m: se limita a ${fmt(carga.h, 2)} m (${pctCarga} % de H).`);
    if (carga.tapaTecho) add("bad", `Carga hasta el techo (${carga.cantidad} × ${carga.tipo.corto} = ${fmt(carga.h, 2)} m, ${pctCarga} % de H, ${flujo.pallets.length} bloques): obstruye el barrido y genera zonas muertas (${m.zonasMuertas}% del área).`);
    else if (cfg.palletsMode === "bloqueados") add("warn", `Carga al ${pctCarga} % de H (${fmt(carga.h, 2)} m, ${flujo.pallets.length} bloques) en disposición bloqueada: el aire pasa por encima, pero los pasillos estrechos limitan el retorno.`);
    else add("ok", `Carga al ${pctCarga} % de H (${fmt(carga.h, 2)} m, ${flujo.pallets.length} bloques) con pasillos libres: el aire rodea los bloques y barre por encima.`);
    const ctDiag = cortinaFlujo();
    if (!cfg.doorOpen) add("ok", "Puertas cerradas: sin infiltración por la puerta.");
    else if (ctDiag === "aire") add("ok", "Cortina de aire activa: contiene ~90 % de la infiltración en el umbral, con ~+5 % de calor de motor.");
    else if (ctDiag === "pvc") add("warn", "Cortina de PVC: frena el penacho cálido y corta ~60–65 % de la infiltración, sin consumo; deja pasar un resto.");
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

function actualizarControlesCargaFlujo(carga) {
  const c = carga || calcularCargaFlujo();
  const tipo = c.tipo;
  const sel = document.getElementById("flCargaTipo");
  if (sel && sel.value !== flujo.config.cargaTipo) sel.value = flujo.config.cargaTipo;
  const inp = document.getElementById("flCargaCantidad");
  if (inp && document.activeElement !== inp) inp.value = c.cantidad;
  const info = document.getElementById("flCargaInfo");
  if (info) {
    const pct = Math.round(c.pct * 100);
    const H = flujo.geo ? flujo.geo.H : (estado.alto || 2.10);
    let cola;
    if (c.excede) cola = `supera la altura libre: se limita a ${fmt(c.h, 2)} m`;
    else if (c.tapaTecho) cola = "tapa el techo y bloquea el barrido";
    else cola = `paso libre encima: ${fmt(Math.max(0, H - c.h), 2)} m`;
    const html = `${c.cantidad} × ${fmt(tipo.hUnidad, 2)} m = <b>${fmt(c.hNominal, 2)} m</b> · ${pct} % de H · ${cola}`;
    if (info.innerHTML !== html) info.innerHTML = html;
    info.className = "carga-altura" + (c.tapaTecho || c.excede ? " es-lleno" : "");
  }
  const bar = document.getElementById("flCargaBarra");
  if (bar) {
    bar.style.width = `${Math.round(c.pct * 100)}%`;
    bar.className = c.tapaTecho ? "lleno" : "";
  }
  const nota = document.getElementById("flCargaNota");
  if (nota) {
    const txt = `Huella ${tipo.detalle} · ${tipo.nota}.`;
    if (nota.textContent !== txt) nota.textContent = txt;
  }
  const uni = document.getElementById("flCargaUnidad");
  if (uni) uni.textContent = `${fmt(tipo.hUnidad, 2)} m / unidad`;
}

function actualizarDetalleFlujo() {
  const geo = flujo.geo;
  if (!geo) return;
  const g = geo.g, G = flujo.grid, m = flujo.metricas, cfg = flujo.config;
  const set = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
  const eq0 = geo.equipos[0] ? geo.equipos[0].eq : null;
  const carga = calcularCargaFlujo();
  const pctCarga = Math.round(carga.pct * 100);
  set("flTagDims", `L ${fmt(g.largo, 2)} m × W ${fmt(g.ancho, 2)} m × H ${fmt(geo.H, 2)} m`);
  set("flTagArea", `Área ${fmt(g.area, 1)} m² · Perím. ${fmt(g.perimetro, 1)} m`);
  set("flTagEquip", `${geo.equipos.length} × ${eq0 ? eq0.corto : geo.etiqTipo}${G ? ` · malla ${G.cols}×${G.rows}` : ""}`);
  set("flTagCarga", `Carga ${fmt(carga.h, 2)} m · ${pctCarga} % H · ${carga.tapaTecho ? "tapa el techo" : "paso superior libre"}`);
  const tagCarga = document.getElementById("flTagCarga");
  if (tagCarga) tagCarga.className = `tag ${carga.tapaTecho ? "tag-h" : "tag-l"}`;
  actualizarControlesCargaFlujo(carga);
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
    const c0 = geo.equipos[0] ? geo.equipos[0].colocacion : null;
    const colParedTxt = !c0
      ? "—"
      : !c0.cabe
        ? "no cabe en la planta"
        : `${fmt(c0.sepPared, 2)} m mínimo real${c0.excedePared ? ` (pedido ${fmt(c0.sepParedPedida, 2)} m)` : ""}`;
    const colLatTxt = !c0
      ? "—"
      : !c0.cabe
        ? "no cabe en la planta"
        : `${fmt(c0.sepLados, 2)} m real${c0.lateralReducida ? " (reducida)" : ""}`;
    const colDispTxt = c0
      ? (c0.disposicion === "muro" ? `adosado a la pared (lado ${c0.pared + 1})` : c0.disposicion === "pared-larga" ? "fila adosada a una pared larga (eje mayor)" : "fila centrada (sin holgura para la separación pedida)")
      : "—";
    const html = [
      fila("Forma de la planta", `${geo.forma} · ${g.nLados} lados`),
      fila("Huella (L × W)", `${fmt(g.largo, 2)} × ${fmt(g.ancho, 2)} m`),
      fila("Área · Perímetro", `${fmt(g.area, 2)} m² · ${fmt(g.perimetro, 2)} m`),
      fila("Altura · Volumen", `${fmt(geo.H, 2)} m · ${fmt(g.area * geo.H, 1)} m³`),
      fila("Evaporadores en planta", `${geo.equipos.length}${geo.equiposFuera ? ` (+${geo.equiposFuera} fuera)` : ""} · ${geo.nVentiladores} vent.`),
      fila("Modelo", eq0 ? eq0.corto : geo.etiqTipo),
      fila("Medidas por equipo", eqTxt),
      fila("Separación a pared", colParedTxt),
      fila("Separación lateral / equipos", colLatTxt),
      fila("Disposición en planta", colDispTxt),
      fila("Caudal de diseño", `${fmt(geo.caudal, 0)} m³/h`),
      fila("Puertas de la planta", puTxt),
      fila("Puertas (simulación)", !cfg.doorOpen ? "cerradas" : textoEstadoPuertaFlujo()),
      fila("Carga apilada", `${carga.tipo.nombre} × ${carga.cantidad}`),
      fila("Altura de carga", `${fmt(carga.h, 2)} m · ${pctCarga} % de H${carga.excede ? " · se limita a H" : carga.tapaTecho ? " · tapa el techo" : " · paso superior libre"}`),
      fila("Bloques en planta", `${flujo.pallets.length} · ${cfg.palletsMode === "bloqueados" ? "pasillos estrechos" : "pasillos libres"} · huella ${carga.tipo.detalle}`),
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
  } else if (flujo.modo3d && typeof renderFlujo3D === "function") {
    // en pausa la física no avanza, pero la órbita 3D y los ventiladores siguen vivos
    renderFlujo3D();
  }
  flujo.raf = requestAnimationFrame(tickFlujo);
}

/** Se llama al mostrar/ocultar la sección de flujo. */
function activarFlujo(visible) {
  flujo.visible = !!visible;
  if (!flujo.canvas) return;
  if (visible) {
    if (typeof redimensionarFlujo3D === "function") redimensionarFlujo3D(true);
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
  // Simulación 3D real con Three.js (si WebGL no está disponible queda el respaldo 2D)
  if (typeof initFlujo3D === "function") initFlujo3D();
  redimensionarFlujo(true);

  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(() => {
      if (flujo.modo3d) { redimensionarFlujo3D(); return; }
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
  const cortinas = { flCurtainNone: "ninguna", flCurtainAir: "aire", flCurtainPvc: "pvc" };
  Object.keys(cortinas).forEach((id) => {
    click(id, () => {
      flujo.config.curtain = cortinas[id];
      marcarBotonesFlujo(Object.keys(cortinas), id);
      const hint = document.getElementById("flCurtainHint");
      if (hint) hint.textContent = textoCortinaFlujo(flujo.config.curtain);
      aplicarEscenarioFlujo(false, 70);
    });
  });

  // Vistas del simulador: 3D en perspectiva (principal), planta cenital y corte lateral.
  const vistas = { flVista3D: "perspectiva", flVistaPlanta: "planta", flVistaLateral: "lateral" };
  const pistasVista = {
    perspectiva: "3D: vista en perspectiva a escala real (arrastra para orbitar, rueda para hacer zoom).",
    planta: "Planta 3D: vista cenital a escala real del recinto, los evaporadores y la carga.",
    lateral: "Lateral 3D: corte vertical a lo largo del eje mayor con la altura real de la carga y del flujo.",
  };
  Object.keys(vistas).forEach((id) => {
    click(id, () => {
      const yaActiva = flujo.config.vista === vistas[id];
      flujo.config.vista = vistas[id];
      marcarBotonesFlujo(Object.keys(vistas), id);
      const hintV = document.getElementById("flVistaHint");
      if (hintV && flujo.modo3d) hintV.textContent = pistasVista[vistas[id]] || "";
      // en 3D volver a pulsar la vista activa reencuadra la cámara (deshace la órbita)
      if (flujo.modo3d && typeof setVistaFlujo3D === "function") setVistaFlujo3D(vistas[id]);
      const foot = document.getElementById("flujoFoot");
      if (foot) foot.textContent = textoPieVistaFlujo();
      if (yaActiva) return;
      calcularVistaFlujo();
      if (flujo.visible) { dibujarFlujo(); actualizarHUD(); }
    });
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

  // --- tipo de carga estándar y cantidad apilada → altura de carga ---
  const selTipo = document.getElementById("flCargaTipo");
  if (selTipo) {
    if (!CARGAS_FLUJO[flujo.config.cargaTipo]) flujo.config.cargaTipo = CARGA_TIPO_DEF;
    selTipo.value = flujo.config.cargaTipo;
    selTipo.addEventListener("change", () => {
      const id = selTipo.value;
      if (!CARGAS_FLUJO[id]) return;
      flujo.config.cargaTipo = id;
      // al cambiar de tipo se propone la pila estándar que llena la altura
      flujo.config.cargaCantidad = cantidadEstandarFlujo(CARGAS_FLUJO[id]);
      aplicarEscenarioFlujo(true, 70);
    });
  }
  const inpCant = document.getElementById("flCargaCantidad");
  const fijarCantidadCarga = (v, pasos) => {
    const n = clamp(Math.round(v) || 1, 1, 20);
    flujo.config.cargaCantidad = n;
    if (inpCant) inpCant.value = n;
    aplicarEscenarioFlujo(false, pasos === undefined ? 70 : pasos);
  };
  if (inpCant) {
    flujo.config.cargaCantidad = clamp(Math.round(flujo.config.cargaCantidad) || CARGA_CANT_DEF, 1, 20);
    inpCant.value = flujo.config.cargaCantidad;
    inpCant.addEventListener("change", () => {
      const n = clamp(Math.round(parseInt(inpCant.value, 10)) || 1, 1, 20);
      if (n === flujo.config.cargaCantidad) { inpCant.value = n; return; }
      fijarCantidadCarga(n, 70);
    });
    inpCant.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        fijarCantidadCarga(parseInt(inpCant.value, 10), 70);
        inpCant.blur(); // el «change» posterior no repite el trabajo
      }
    });
  }
  click("flCargaMenos", () => fijarCantidadCarga((flujo.config.cargaCantidad || 1) - 1, 60));
  click("flCargaMas", () => fijarCantidadCarga((flujo.config.cargaCantidad || 1) + 1, 60));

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
  marcarBotonesFlujo(Object.keys(cortinas), "flCurtainNone");
  {
    const activaVista = flujo.config.vista === "lateral" ? "flVistaLateral"
      : (flujo.config.vista === "perspectiva" ? "flVista3D" : "flVistaPlanta");
    marcarBotonesFlujo(Object.keys(vistas), activaVista);
    const hintV = document.getElementById("flVistaHint");
    if (hintV && !flujo.modo3d) {
      hintV.textContent = "3D no disponible: se muestra la simulación 2D a escala real en planta y corte lateral.";
    }
  }
  marcarBotonesFlujo(["flFanLow", "flFanMed", "flFanHigh"], "flFanMed");
  {
    const hint = document.getElementById("flCurtainHint");
    if (hint) hint.textContent = textoCortinaFlujo();
    const foot = document.getElementById("flujoFoot");
    if (foot) foot.textContent = textoPieVistaFlujo();
  }
  if (selTipo) selTipo.value = flujo.config.cargaTipo;
  if (inpCant) inpCant.value = flujo.config.cargaCantidad;
  actualizarControlesCargaFlujo();
}
