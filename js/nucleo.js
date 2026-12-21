/* ============================================================
   nucleo.js — constantes, estado, geometría y solver de lados
   ============================================================ */

/* ---------- constantes físicas ---------- */
const RHO_AIRE = 1.2;           // kg/m³
const CP_AIRE = 1.005;          // kJ/(kg·K)
const H_LV = 2501;              // kJ/kg (calor latente de vaporización)
const CALOR_PERSONA = 270;      // W por persona
const ACH_INFILTRACION = 0.5;   // renovaciones de aire por hora (asumido)
const Q_MAX_PARED = 9;          // W/m² objetivo para espesor recomendado

const THROW_K = { bajoperfil: 10, biflujo: 8, pared: 10, piso: 7, tobera: 12 };
const ETIQ_DIFUSOR = {
  bajoperfil: "Unit cooler bajo perfil · techo",
  biflujo: "Unit cooler techo · doble descarga",
  pared: "Unit cooler de pared",
  piso: "Evaporador de piso",
  tobera: "Tobera rotacional de techo",
};

/* ---------- utilidades ---------- */
function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

/** Lee un número de un input/select. Acepta coma decimal y nunca devuelve NaN. */
function num(id, def, min = -Infinity, max = Infinity) {
  const el = document.getElementById(id);
  if (!el) return def;
  const v = parseFloat(String(el.value).trim().replace(",", "."));
  if (!Number.isFinite(v)) return def;
  return clamp(v, min, max);
}

function fmt(v, d = 2) {
  return Number.isFinite(v) ? v.toFixed(d) : "—";
}

function textoOpcion(id) {
  const el = document.getElementById(id);
  if (!el || !el.selectedOptions || !el.selectedOptions[0]) return "";
  return el.selectedOptions[0].textContent.trim();
}

/* ---------- psicrometría ---------- */
function psat(T) { return 0.61078 * Math.exp((17.27 * T) / (T + 237.3)); }

function humedadAbs(T, HR) {
  const P = 101.325;
  const pv = clamp(HR, 0, 100) / 100 * psat(T);
  if (P - pv <= 0) return 0;
  return (0.62198 * pv) / (P - pv);
}

/* ---------- plantas predefinidas (coordenadas en metros, Y hacia abajo) ---------- */
const PLANTA_TRAPECIO = [
  { x: -3.55, y: 1.65 },
  { x: 3.55, y: 0.90 },
  { x: 3.55, y: -0.90 },
  { x: -3.55, y: -1.65 },
];
const PLANTA_RECTANGULO = [
  { x: -3.55, y: 1.65 },
  { x: 3.55, y: 1.65 },
  { x: 3.55, y: -1.65 },
  { x: -3.55, y: -1.65 },
];
const PLANTA_L = [
  { x: -3.55, y: 1.65 },
  { x: 0.50, y: 1.65 },
  { x: 0.50, y: -0.20 },
  { x: 3.55, y: -0.20 },
  { x: 3.55, y: -1.65 },
  { x: -3.55, y: -1.65 },
];

/* ---------- estado ---------- */
const estado = {
  planta: {
    puntos: PLANTA_TRAPECIO.map((p) => ({ ...p })),
    lados: [], // distancias reales escritas por el usuario (objetivos)
  },
  alto: 2.10,
  puertas: [
    { lado: 3, pos: 0 },
    { lado: 1, pos: 0 },
  ],
  difusores: [
    { x: -1.5, y: 0 },
    { x: 1.5, y: 0 },
    { x: 0, y: -0.75 },
    { x: 0, y: 0.75 },
  ],
};

let avisoPlanta = "";

/* ---------- geometría ---------- */
function ladosDesdePuntos(puntos) {
  const n = puntos.length;
  return puntos.map((p, i) => {
    const q = puntos[(i + 1) % n];
    return Math.hypot(q.x - p.x, q.y - p.y);
  });
}

function centroideDe(puntos) {
  const n = puntos.length;
  let a2 = 0, cx = 0, cy = 0;
  for (let i = 0; i < n; i++) {
    const a = puntos[i], b = puntos[(i + 1) % n];
    const cr = a.x * b.y - b.x * a.y;
    a2 += cr;
    cx += (a.x + b.x) * cr;
    cy += (a.y + b.y) * cr;
  }
  if (Math.abs(a2) < 1e-9) {
    return {
      x: puntos.reduce((s, p) => s + p.x, 0) / n,
      y: puntos.reduce((s, p) => s + p.y, 0) / n,
    };
  }
  return { x: cx / (3 * a2), y: cy / (3 * a2) };
}

function geometriaTermica() {
  const puntos = estado.planta.puntos;
  const n = puntos.length;
  const lados = ladosDesdePuntos(puntos);
  const perimetro = lados.reduce((s, v) => s + v, 0);

  let area2 = 0;
  for (let i = 0; i < n; i++) {
    const a = puntos[i], b = puntos[(i + 1) % n];
    area2 += a.x * b.y - b.x * a.y;
  }
  const area = Math.abs(area2) / 2;

  const c = centroideDe(puntos);
  const xs = puntos.map((p) => p.x);
  const ys = puntos.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);

  const objetivos = estado.planta.lados.length === n ? estado.planta.lados : lados;
  const desvioMax = Math.max(
    0,
    ...objetivos.map((t, i) => (t > 0.05 ? Math.abs(lados[i] - t) / t : 0))
  );

  let esRect = false;
  let esTrapecio = false;
  if (n === 4) {
    const u = [];
    for (let i = 0; i < 4; i++) {
      const a = puntos[i], b = puntos[(i + 1) % 4];
      const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      u.push({ x: (b.x - a.x) / L, y: (b.y - a.y) / L });
    }
    esRect = u.every((e, i) => {
      const f = u[(i + 1) % 4];
      return Math.abs(e.x * f.x + e.y * f.y) < 0.06;
    });
    const parOpuestos = Math.abs(u[0].x * u[2].x + u[0].y * u[2].y) > 0.98 ||
      Math.abs(u[1].x * u[3].x + u[1].y * u[3].y) > 0.98;
    esTrapecio = !esRect && parOpuestos;
  }

  return {
    puntos, lados, objetivos, desvioMax, perimetro, area,
    centroide: [c.x, c.y],
    bbox: { minX, maxX, minY, maxY },
    nLados: n,
    esRect,
    esTrapecio,
    largo: maxX - minX,
    ancho: maxY - minY,
  };
}

function puntoDentroPoligono(x, y, puntos) {
  let inside = false;
  for (let i = 0, j = puntos.length - 1; i < puntos.length; j = i++) {
    const xi = puntos[i].x, yi = puntos[i].y;
    const xj = puntos[j].x, yj = puntos[j].y;
    const cruza = (yi > y) !== (yj > y) &&
      x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (cruza) inside = !inside;
  }
  return inside;
}

function orient(a, b, c) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function segmentosSeCruzan(a, b, c, d) {
  const d1 = orient(c, d, a), d2 = orient(c, d, b);
  const d3 = orient(a, b, c), d4 = orient(a, b, d);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
}

function esPoligonoSimple(puntos) {
  const n = puntos.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (i === j) continue;
      if ((i + 1) % n === j || (j + 1) % n === i) continue;
      if (segmentosSeCruzan(puntos[i], puntos[(i + 1) % n], puntos[j], puntos[(j + 1) % n])) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Ajusta el dibujo para que cada lado mida exactamente lo escrito.
 * La forma (ángulos) sale del dibujo; las distancias mandan.
 * Relajación de resortes + verificación de que la planta siga siendo válida.
 */
function resolverPlanta(objetivos) {
  const n = estado.planta.puntos.length;
  avisoPlanta = "";

  const target = objetivos.map((v) => (Number.isFinite(v) && v > 0.05 ? v : null));
  if (target.some((v) => v === null)) {
    avisoPlanta = "Completa todas las distancias (mayores que 0).";
    return;
  }

  const suma = target.reduce((a, b) => a + b, 0);
  const mayor = Math.max(...target);
  if (mayor >= suma - mayor - 1e-6) {
    avisoPlanta = "Una pared es más larga que la suma del resto: no se puede cerrar la planta.";
    return;
  }

  const c0 = centroideDe(estado.planta.puntos);
  let p = estado.planta.puntos.map((q) => ({ ...q }));

  // Arranque: escalar por perímetro para acercarse a los objetivos.
  const actual = ladosDesdePuntos(p).reduce((a, b) => a + b, 0);
  if (actual > 1e-6) {
    const s = suma / actual;
    const c = centroideDe(p);
    p = p.map((q) => ({ x: c.x + (q.x - c.x) * s, y: c.y + (q.y - c.y) * s }));
  }

  // Relajación: cada lado empuja sus extremos hasta medir lo pedido.
  for (let it = 0; it < 240; it++) {
    for (let i = 0; i < n; i++) {
      const a = p[i], b = p[(i + 1) % n];
      const dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1e-9;
      const err = len - target[i];
      const ux = dx / len, uy = dy / len;
      const paso = err * 0.25;
      a.x += ux * paso; a.y += uy * paso;
      b.x -= ux * paso; b.y -= uy * paso;
    }
  }

  // Mantener el centro para que los difusores no se muevan.
  const c1 = centroideDe(p);
  p = p.map((q) => ({ x: q.x - c1.x + c0.x, y: q.y - c1.y + c0.y }));

  if (!esPoligonoSimple(p)) {
    avisoPlanta = "Esas distancias cruzan paredes. Ajusta los valores o redibuja la forma.";
    return;
  }

  const logrados = ladosDesdePuntos(p);
  const desvio = Math.max(...logrados.map((v, i) => Math.abs(v - target[i]) / target[i]));
  if (desvio > 0.03) {
    avisoPlanta = "Las distancias no cierran exactamente: revisa la forma o los valores.";
  }

  estado.planta.puntos = p;
  estado.planta.lados = target.slice();
}
