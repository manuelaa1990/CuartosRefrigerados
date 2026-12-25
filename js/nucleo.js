/* ============================================================
   nucleo.js — constantes, estado, formas de cuarto y geometría
   ============================================================ */

/* ---------- constantes físicas ---------- */
const RHO_AIRE = 1.2;           // kg/m³
const CP_AIRE = 1.005;          // kJ/(kg·K)
const H_LV = 2501;              // kJ/kg (calor latente de vaporización)
const CALOR_PERSONA = 270;      // W por persona
const ACH_INFILTRACION = 0.5;   // renovaciones de aire por hora (asumido)
const Q_MAX_PARED = 9;          // W/m² objetivo para espesor recomendado

const THROW_K = { bajoperfil: 10, dj: 9, biflujo: 8, pared: 10, piso: 7, tobera: 12 };
const ETIQ_DIFUSOR = {
  bajoperfil: "Unit cooler techo DD · catálogo Lanxicool (PDF)",
  dj: "Unit cooler techo DJ · baja temperatura (PDF Lanxicool)",
  biflujo: "Unit cooler techo · doble descarga",
  pared: "Unit cooler de pared",
  piso: "Evaporador de piso",
  tobera: "Tobera rotacional de techo",
};

/* ---------- formas estándar de cuarto (dimensiones en metros) ---------- */
const FORMAS_CUARTO = {
  rect: "Rectángulo",
  trapecio: "Trapecio",
  L: "Forma en L",
};

const DIMS_AISLADO_DEF = {
  forma: "rect",
  variante: "20",
  largo: 7.10, ancho: 3.30, anchoMenor: 2.60,
  brazoH: 1.80, brazoV: 2.20, alto: 2.10,
  material: "0.025", espesor: 150,
};

/* Recintos estándar: al elegirlos se asumen dimensiones interiores,
   aislamiento y puerta frontal (lado 3) de catálogo. */
const RECINTOS_ESTANDAR = {
  contenedor: {
    etiqueta: "Contáiner frigorífico",
    nota: "Contáiner frigorífico estándar: medidas interiores de catálogo, paneles de poliuretano inyectado de 100 mm (λ 0,022 W/m·K) y una puerta frontal de 0,90 m.",
    material: "0.022", espesor: 100,
    variantes: {
      "20": { etiqueta: "20 pies", largo: 5.80, ancho: 2.30, alto: 2.26 },
      "40": { etiqueta: "40 pies HC", largo: 11.98, ancho: 2.30, alto: 2.55 },
    },
  },
  reefer: {
    etiqueta: "Contáiner Reefer",
    nota: "Contáiner Reefer estándar: aislamiento de poliuretano inyectado de 120 mm (λ 0,022 W/m·K), una puerta frontal y equipo de frío autónomo en la pared delantera.",
    material: "0.022", espesor: 120,
    variantes: {
      "20": { etiqueta: "20 pies", largo: 5.44, ancho: 2.29, alto: 2.27 },
      "40": { etiqueta: "40 pies HC", largo: 11.57, ancho: 2.28, alto: 2.54 },
    },
  },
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

/* ---------- estado ---------- */
const estado = {
  planta: {
    puntos: [],
    lados: [],
  },
  alto: 2.10,
  // tipo de recinto: "aislado" | "contenedor" | "reefer"
  recinto: { tipo: "aislado", variante: "20", forma: "rect" },
  // valores guardados del cuarto aislado para volver desde contáiner/reefer
  aislado: { ...DIMS_AISLADO_DEF },
  // separaciones de equipos: pared en pasos de 10 cm, entre equipos en pasos de 20 cm
  equipos: { sepPared: 0.30, sepLados: 0.60 },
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

/* ---------- formas estándar ---------- */
function sanearDimsForma(forma, d) {
  const dims = {
    largo: clamp(Number(d.largo) || 1, 0.3, 60),
    ancho: clamp(Number(d.ancho) || 1, 0.3, 60),
    anchoMenor: clamp(Number(d.anchoMenor) || 1, 0.2, 60),
    brazoH: clamp(Number(d.brazoH) || 1, 0.2, 60),
    brazoV: clamp(Number(d.brazoV) || 1, 0.2, 60),
    alto: clamp(Number(d.alto) || 2.1, 0.5, 15),
  };
  if (forma === "trapecio") {
    dims.anchoMenor = clamp(dims.anchoMenor, Math.min(dims.ancho, dims.largo) * 0.15, dims.ancho);
  } else if (forma === "L") {
    dims.brazoH = clamp(dims.brazoH, 0.2, Math.max(0.21, dims.ancho - 0.2));
    dims.brazoV = clamp(dims.brazoV, 0.2, Math.max(0.21, dims.largo - 0.2));
  }
  return dims;
}

/** Devuelve los vértices (metros) de la forma estándar elegida, centrados en el origen. */
function puntosDeForma(forma, dims) {
  const d = sanearDimsForma(forma, dims);
  const L = d.largo / 2, W = d.ancho / 2;
  if (forma === "trapecio") {
    const wm = d.anchoMenor / 2;
    return [
      { x: -L, y: wm }, { x: L, y: W }, { x: L, y: -W }, { x: -L, y: -wm },
    ];
  }
  if (forma === "L") {
    const a = d.brazoH, b = d.brazoV;
    return [
      { x: -L, y: W }, { x: L, y: W }, { x: L, y: W - a },
      { x: -L + b, y: W - a }, { x: -L + b, y: -W }, { x: -L, y: -W },
    ];
  }
  return [
    { x: -L, y: W }, { x: L, y: W }, { x: L, y: -W }, { x: -L, y: -W },
  ];
}

/** Recalcula puntos y lados de la planta según el recinto y sus dimensiones actuales. */
function aplicarFormaEstado() {
  let forma = "rect";
  let d = { ...DIMS_AISLADO_DEF };
  if (estado.recinto.tipo === "aislado") {
    forma = estado.aislado.forma || "rect";
    d = estado.aislado;
  } else {
    const rec = RECINTOS_ESTANDAR[estado.recinto.tipo];
    const v = rec.variantes[estado.recinto.variante] || rec.variantes["20"];
    d = { ...DIMS_AISLADO_DEF, largo: v.largo, ancho: v.ancho, alto: v.alto };
  }
  d = sanearDimsForma(forma, d);
  estado.alto = d.alto;
  estado.planta.puntos = puntosDeForma(forma, d);
  estado.planta.lados = ladosDesdePuntos(estado.planta.puntos);
  return { forma, dims: d };
}

/** Recinto estándar activo (o null si es cuarto aislado). */
function recintoEstandarActual() {
  const r = estado.recinto;
  if (r.tipo === "aislado") return null;
  const rec = RECINTOS_ESTANDAR[r.tipo];
  if (!rec) return null;
  const v = rec.variantes[r.variante] || rec.variantes["20"];
  return { tipo: r.tipo, ...rec, variante: v, varianteId: r.variante };
}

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
      return Math.abs(e.x * f.x + e.y * f.y) < 0.012;
    });
    const parOpuestos = Math.abs(u[0].x * u[2].x + u[0].y * u[2].y) > 0.995 ||
      Math.abs(u[1].x * u[3].x + u[1].y * u[3].y) > 0.995;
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

function etiquetaFormaActual(g) {
  if (estado.recinto.tipo !== "aislado") {
    const r = recintoEstandarActual();
    return r ? `${r.etiqueta} ${r.variante.etiqueta}` : "Rectángulo";
  }
  if (g && g.nLados === 6) return FORMAS_CUARTO.L;
  if (g && g.esTrapecio) return FORMAS_CUARTO.trapecio;
  if (g && g.esRect) return FORMAS_CUARTO.rect;
  return `Polígono de ${g ? g.nLados : 0} lados`;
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
