/* ============================================================
   difusores.js — evaporadores de catálogo Lanxicool (series DD / DJ) y
   series genéricas DDJ / DL / DLF / tobera con referencia en HP, en gamas
   LBP / MBP / HBP. El dimensionamiento elige el modelo que cubre caudal y
   carga, y la ubicación dentro del cuarto respeta separaciones a pared
   (10 cm) y laterales (20 cm).
   ============================================================ */

const FAMILIAS_EVAPORADOR = {
  bajoperfil: {
    etiqueta: "Unit cooler techo DD · bajo perfil (descarga frontal)",
    corto: "DD techo",
    serie: "DD",
    throwK: 7.5,
  },
  dj: {
    etiqueta: "Unit cooler techo DJ · baja temperatura (PDF Lanxicool)",
    corto: "DJ techo",
    serie: "DJ",
    throwK: 9,
  },
  biflujo: {
    etiqueta: "Unit cooler techo DDJ · doble descarga",
    corto: "DDJ doble descarga",
    serie: "DDJ",
    throwK: 6.5,
  },
  pared: {
    etiqueta: "Unit cooler pared DL · descarga frontal",
    corto: "DL pared",
    serie: "DL",
    throwK: 8,
  },
  piso: {
    etiqueta: "Evaporador de piso DLF · 2 a 4 ventiladores",
    corto: "DLF piso",
    serie: "DLF",
    throwK: 6,
  },
  tobera: {
    etiqueta: "Tobera rotacional de techo (HP genérico)",
    corto: "Tobera rotacional",
    serie: "TR",
    throwK: 9,
  },
};
// Alias histórico usado por otros módulos
const MODELOS_DIFUSOR = FAMILIAS_EVAPORADOR;

/* Gamas de temperatura de evaporación / cámara (estándar internacional) */
const GAMAS_FRIO = {
  HBP: {
    etiqueta: "HBP · alta temperatura (0 a +10 °C)",
    corto: "HBP",
    tMin: 0, tMax: 10,
    capFactor: 1.30, caudalFactor: 1.0, profFactor: 1.0,
  },
  MBP: {
    etiqueta: "MBP · media temperatura (−10 a 0 °C)",
    corto: "MBP",
    tMin: -10, tMax: 0,
    capFactor: 1.0, caudalFactor: 1.0, profFactor: 1.0,
  },
  LBP: {
    etiqueta: "LBP · baja temperatura (−25 a −15 °C)",
    corto: "LBP",
    tMin: -25, tMax: -15,
    capFactor: 0.58, caudalFactor: 0.80, profFactor: 1.12,
  },
};

/* ------------------------------------------------------------------
   Catálogo real de evaporadores Lanxicool (tablas PDF adjuntas)
   - ddMbp:   «TABLA EVAPORADORES SERIE DD (MBP)» (29 modelos, 1,4–105 kW)
   - ddMedia: «Serie DD (Media Temperatura)» a −18 °C (16 modelos)
   - djBaja:  «Serie DJ (Baja Temperatura)» a −25 °C (15 modelos)
   Campos: ref, cap (kW), area (m²), fans, D (mm), caudal (m³/h total),
   presion (Pa), motorW (W total), descBob/descBan (kW), tiro (m), perfil.
   Las columnas de caudal con erratas del PDF (p. ej. «2*600» en DD-12/60
   o «4*12000» con 3 ventiladores en DD-68.4/380) se normalizaron a
   ventiladores × caudal por ventilador coherente.
   ------------------------------------------------------------------ */
function filaEvapLanxi(ref, cap, area, fans, Dmm, caudal, o) {
  const d = o || {};
  return {
    ref, cap, area, fans, Dmm, caudal,
    presion: d.presion || 0,
    motorW: d.motorW || 0,
    descBob: d.descBob || 0,
    descBan: d.descBan || 0,
    tiro: d.tiro || 0,
    perfil: d.perfil || "",
  };
}

const CATALOGO_LANXICOOL = {
  ddMbp: {
    etiqueta: "DD · MBP (Lanxicool · tabla PDF)",
    corto: "DD MBP",
    gamaTabla: "MBP",
    aletas: "6 mm (4,23 FPI)",
    rango: "−18 a −5 °C · 7 a 600 m² · 1,4 a 105 kW",
    fuente: "TABLA EVAPORADORES SERIE DD (MBP).pdf",
    modelos: [
      filaEvapLanxi("DD-1.4/7", 1.4, 7, 1, 300, 1700, { presion: 98, motorW: 90, descBob: 0.5, descBan: 0.5 }),
      filaEvapLanxi("DD-2.35/12", 2.35, 12, 2, 300, 3400, { presion: 98, motorW: 180, descBob: 0.7, descBan: 0.7 }),
      filaEvapLanxi("DD-3.0/15", 3.0, 15, 2, 300, 3400, { presion: 98, motorW: 180, descBob: 0.8, descBan: 0.8 }),
      filaEvapLanxi("DD-4.0/22", 4.0, 22, 2, 350, 4400, { presion: 98, motorW: 280, descBob: 1.0, descBan: 1.0 }),
      filaEvapLanxi("DD-6.0/30", 6.0, 30, 2, 400, 6800, { presion: 118, motorW: 360, descBob: 2.2, descBan: 1.1 }),
      filaEvapLanxi("DD-8.0/40", 8.0, 40, 2, 400, 6800, { presion: 118, motorW: 360, descBob: 2.2, descBan: 1.1 }),
      filaEvapLanxi("DD-12.0/60", 12.0, 60, 2, 500, 12000, { presion: 167, motorW: 1100, descBob: 2.7, descBan: 1.35 }),
      filaEvapLanxi("DD-15.9/80", 15.9, 80, 2, 500, 12000, { presion: 167, motorW: 1100, descBob: 4.0, descBan: 1.35 }),
      filaEvapLanxi("DD-20.0/100", 20.0, 100, 3, 500, 18000, { presion: 167, motorW: 1650, descBob: 7.2, descBan: 1.8 }),
      filaEvapLanxi("DD-24.0/120", 24.0, 120, 3, 500, 18000, { presion: 167, motorW: 1650, descBob: 8.8, descBan: 2.2 }),
      filaEvapLanxi("DD-28.0/140", 28.0, 140, 4, 500, 24000, { presion: 167, motorW: 2200, descBob: 10.0, descBan: 2.5 }),
      filaEvapLanxi("DD-32.1/160", 32.1, 160, 4, 500, 24000, { presion: 167, motorW: 2200, descBob: 11.2, descBan: 2.8 }),
      filaEvapLanxi("DD-37.4/200(A)", 37.4, 200, 4, 500, 24000, { presion: 167, motorW: 2200, descBob: 14.0, descBan: 2.8 }),
      filaEvapLanxi("DD-37.4/200(B)", 37.4, 200, 2, 600, 20000, { presion: 200, motorW: 2200, descBob: 12.6, descBan: 1.8 }),
      filaEvapLanxi("DD-46.8/250(A)", 46.8, 250, 4, 550, 30000, { presion: 180, motorW: 3000, descBob: 16.8, descBan: 2.8 }),
      filaEvapLanxi("DD-46.8/250(B)", 46.8, 250, 3, 600, 30000, { presion: 200, motorW: 3300, descBob: 15.5, descBan: 2.2 }),
      filaEvapLanxi("DD-56.2/310", 56.2, 310, 3, 600, 30000, { presion: 200, motorW: 3300, descBob: 18.2, descBan: 2.6 }),
      filaEvapLanxi("DD-59.4/330", 59.4, 330, 3, 600, 30000, { presion: 200, motorW: 3300, descBob: 19.6, descBan: 2.8 }),
      filaEvapLanxi("DD-64.7/350", 64.7, 350, 3, 650, 36000, { presion: 210, motorW: 6600, descBob: 20.8, descBan: 2.6 }),
      filaEvapLanxi("DD-68.4/380", 68.4, 380, 3, 650, 36000, { presion: 210, motorW: 6600, descBob: 22.4, descBan: 2.8 }),
      filaEvapLanxi("DD-72.0/400", 72.0, 400, 4, 600, 40000, { presion: 200, motorW: 4400, descBob: 22.4, descBan: 2.8 }),
      filaEvapLanxi("DD-76.5/425", 76.5, 425, 4, 600, 40000, { presion: 200, motorW: 4400, descBob: 22.4, descBan: 2.8 }),
      filaEvapLanxi("DD-81.0/450", 81.0, 450, 4, 650, 48000, { presion: 210, motorW: 8800, descBob: 25.2, descBan: 2.8 }),
      filaEvapLanxi("DD-86.5/480", 86.5, 480, 4, 650, 48000, { presion: 210, motorW: 8800, descBob: 25.2, descBan: 2.8 }),
      filaEvapLanxi("DD-90.0/500", 90.0, 500, 4, 650, 48000, { presion: 210, motorW: 8800, descBob: 25.2, descBan: 2.8 }),
      filaEvapLanxi("DD-93.0/530", 93.0, 530, 4, 650, 48000, { presion: 210, motorW: 8800, descBob: 28.0, descBan: 5.6 }),
      filaEvapLanxi("DD-96.0/550", 96.0, 550, 4, 650, 48000, { presion: 210, motorW: 8800, descBob: 28.0, descBan: 5.6 }),
      filaEvapLanxi("DD-101.0/580", 101.0, 580, 4, 650, 48000, { presion: 210, motorW: 8800, descBob: 33.5, descBan: 5.6 }),
      filaEvapLanxi("DD-105.0/600", 105.0, 600, 4, 650, 48000, { presion: 210, motorW: 8800, descBob: 33.5, descBan: 5.6 }),
    ],
  },
  ddMedia: {
    etiqueta: "DD · media temperatura (Lanxicool · T −18 °C)",
    corto: "DD media",
    gamaTabla: "LBP",
    aletas: "4,23 FPI · ΔT 10 °C · T −18 °C",
    rango: "1,4 a 63 kW · 7 a 360 m² · tiro 6 a 20 m",
    fuente: "tabla evap chinitos-1.pdf · Tabla 1 (Serie DD)",
    modelos: [
      filaEvapLanxi("DD-1.4/7", 1.4, 7, 1, 350, 2450, { motorW: 150, tiro: 8 }),
      filaEvapLanxi("DD-2.4/12", 2.4, 12, 2, 300, 3600, { motorW: 240, tiro: 6 }),
      filaEvapLanxi("DD-2.6/15", 2.6, 15, 2, 300, 3600, { motorW: 240, tiro: 8 }),
      filaEvapLanxi("DD-3.9/22", 3.9, 22, 2, 350, 4900, { motorW: 300, tiro: 8 }),
      filaEvapLanxi("DD-5.3/30", 5.3, 30, 2, 400, 7900, { motorW: 360, tiro: 10 }),
      filaEvapLanxi("DD-7.0/40", 7.0, 40, 2, 400, 7900, { motorW: 360, tiro: 10 }),
      filaEvapLanxi("DD-11/60", 10.5, 60, 2, 450, 10840, { motorW: 560, tiro: 15, perfil: "alto" }),
      filaEvapLanxi("DD-14/80", 14.0, 80, 2, 500, 14656, { motorW: 560, tiro: 15, perfil: "alto" }),
      filaEvapLanxi("DD-18/100", 17.5, 100, 3, 500, 16200, { motorW: 840, tiro: 15, perfil: "alto" }),
      filaEvapLanxi("DD-21/120", 21.0, 120, 3, 500, 16200, { motorW: 840, tiro: 15, perfil: "alto" }),
      filaEvapLanxi("DD-25/140", 24.5, 140, 4, 500, 21600, { motorW: 1120, tiro: 15, perfil: "alto" }),
      filaEvapLanxi("DD-28/160", 28.0, 160, 4, 500, 21600, { motorW: 1120, tiro: 15, perfil: "alto" }),
      filaEvapLanxi("DD-35/200", 35.0, 200, 2, 600, 24000, { motorW: 3000, tiro: 20, perfil: "conducto" }),
      filaEvapLanxi("DD-44/250", 43.8, 250, 3, 600, 36000, { motorW: 4500, tiro: 20, perfil: "conducto" }),
      filaEvapLanxi("DD-54/310", 54.3, 310, 3, 600, 36000, { motorW: 4500, tiro: 20, perfil: "conducto" }),
      filaEvapLanxi("DD-63/360", 63.0, 360, 3, 600, 36000, { motorW: 4500, tiro: 20, perfil: "conducto" }),
    ],
  },
  djBaja: {
    etiqueta: "DJ · baja temperatura (Lanxicool · T −25 °C)",
    corto: "DJ baja",
    gamaTabla: "LBP",
    aletas: "2,82 FPI · ΔT 10 °C · T −25 °C · descongelación eléctrica",
    rango: "1,9 a 46,5 kW · 12 a 300 m² · tiro 8 a 20 m",
    fuente: "tabla evap chinitos-1.pdf · Tabla 2 (Serie DJ)",
    modelos: [
      filaEvapLanxi("DJ-1.9/12", 1.9, 12, 2, 350, 4900, { motorW: 300, tiro: 8, descBob: 1.0, descBan: 1.0 }),
      filaEvapLanxi("DJ-2.3/15", 2.3, 15, 2, 350, 4900, { motorW: 300, tiro: 8, descBob: 2.0, descBan: 1.0 }),
      filaEvapLanxi("DJ-3.1/20", 3.1, 20, 2, 400, 7900, { motorW: 360, tiro: 10, descBob: 2.4, descBan: 1.2 }),
      filaEvapLanxi("DJ-4.7/30", 4.7, 30, 2, 400, 7900, { motorW: 360, tiro: 10, descBob: 2.4, descBan: 1.2 }),
      filaEvapLanxi("DJ-6.2/40", 6.2, 40, 2, 450, 10800, { motorW: 560, tiro: 15, descBob: 4.2, descBan: 1.4, perfil: "alto" }),
      filaEvapLanxi("DJ-8.5/55", 8.5, 55, 2, 450, 10800, { motorW: 560, tiro: 15, descBob: 7.0, descBan: 1.4, perfil: "alto" }),
      filaEvapLanxi("DJ-11/70", 10.9, 70, 3, 450, 16200, { motorW: 840, tiro: 15, descBob: 8.0, descBan: 1.6, perfil: "alto" }),
      filaEvapLanxi("DJ-13/85", 13.2, 85, 3, 450, 16200, { motorW: 840, tiro: 15, descBob: 8.5, descBan: 1.7, perfil: "alto" }),
      filaEvapLanxi("DJ-16/100", 15.5, 100, 4, 450, 21600, { motorW: 1120, tiro: 15, descBob: 10.0, descBan: 2.0, perfil: "alto" }),
      filaEvapLanxi("DJ-18/115", 17.8, 115, 4, 450, 21600, { motorW: 1120, tiro: 15, descBob: 11.0, descBan: 2.2, perfil: "alto" }),
      filaEvapLanxi("DJ-22/140", 21.7, 140, 2, 600, 24000, { motorW: 3000, tiro: 20, descBob: 12.6, descBan: 3.6, perfil: "conducto" }),
      filaEvapLanxi("DJ-26/170", 26.4, 170, 3, 600, 36000, { motorW: 4500, tiro: 20, descBob: 14.7, descBan: 4.2, perfil: "conducto" }),
      filaEvapLanxi("DJ-33/210", 32.6, 210, 3, 600, 36000, { motorW: 4500, tiro: 20, descBob: 17.6, descBan: 5.0, perfil: "conducto" }),
      filaEvapLanxi("DJ-39/250", 38.8, 250, 3, 600, 36000, { motorW: 4500, tiro: 20, descBob: 19.6, descBan: 5.6, perfil: "conducto" }),
      filaEvapLanxi("DJ-47/300", 46.5, 300, 4, 600, 48000, { motorW: 6000, tiro: 20, descBob: 22.0, descBan: 6.0, perfil: "conducto" }),
    ],
  },
};

/* Catálogo base (valores de referencia MBP, ambiente 32 °C):
   capacidad frigorífica kW, caudal m³/h, ventiladores axiales y diámetro mm. */
const CATALOGO_HP = [
  { hp: 0.5,  capMBP: 1.0,  caudal: 700,   fans: 1, D: 300 },
  { hp: 0.75, capMBP: 1.5,  caudal: 900,   fans: 1, D: 300 },
  { hp: 1,    capMBP: 2.0,  caudal: 1200,  fans: 1, D: 350 },
  { hp: 1.5,  capMBP: 3.0,  caudal: 1700,  fans: 1, D: 350 },
  { hp: 2,    capMBP: 4.0,  caudal: 2200,  fans: 1, D: 400 },
  { hp: 2.5,  capMBP: 5.0,  caudal: 2800,  fans: 2, D: 300 },
  { hp: 3,    capMBP: 6.0,  caudal: 3300,  fans: 2, D: 350 },
  { hp: 4,    capMBP: 8.0,  caudal: 4400,  fans: 2, D: 400 },
  { hp: 5,    capMBP: 10.0, caudal: 5500,  fans: 2, D: 450 },
  { hp: 6,    capMBP: 12.0, caudal: 6600,  fans: 3, D: 400 },
  { hp: 8,    capMBP: 16.0, caudal: 8800,  fans: 3, D: 450 },
  { hp: 10,   capMBP: 20.0, caudal: 11000, fans: 4, D: 450 },
  { hp: 12,   capMBP: 24.0, caudal: 13200, fans: 4, D: 500 },
];

function modeloDe(tipo) {
  return FAMILIAS_EVAPORADOR[tipo] || FAMILIAS_EVAPORADOR.bajoperfil;
}

function gamaPorTemperatura(Tint) {
  const t = Number(Tint);
  if (!Number.isFinite(t)) return "MBP";
  if (t >= 0) return "HBP";
  if (t >= -10) return "MBP";
  return "LBP";
}

function r5cm(v) { return Math.round(v * 20) / 20; }

function numEs(v, dec = 2) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString("es-ES", { maximumFractionDigits: dec, minimumFractionDigits: 0 });
}

/** Geometría estándar (m) de la familia para un ventilador y gama dados. */
function geometriaEvaporador(tipo, hpBase, gama) {
  const g = GAMAS_FRIO[gama] || GAMAS_FRIO.MBP;
  const D = hpBase.D / 1000;
  let n = hpBase.fans;
  let L, A, P;
  let Dv = D;
  const prof = g.profFactor;
  const perfil = hpBase.perfil || "";

  if (tipo === "piso") {
    n = clamp(n + 1, 2, 4);
    Dv = D * 1.08;
    L = (n * 1.18 + 0.58) * Dv;
    A = 1.32 * Dv + 0.28;
    P = (1.02 * Dv + 0.24) * prof;
  } else if (tipo === "tobera") {
    // Tobera rotacional (catálogo genérico por HP): geometría radial de techo
    n = clamp(n, 1, 4);
    Dv = D * 1.12;
    L = (n * 1.22 + 0.18) * Dv;
    A = 1.50 * Dv + 0.24;
    P = (1.38 * Dv + 0.20) * prof;
  } else if (tipo === "pared") {
    L = (n * 1.22 + 0.56) * D;
    A = 1.18 * D + 0.16;
    P = (0.62 * D + 0.22) * prof;
  } else if (tipo === "biflujo") {
    L = (n * 1.24 + 0.56) * D;
    A = 1.22 * D + 0.18;
    P = (1.82 * D + 0.26) * prof;
  } else if (perfil === "conducto") {
    // Ventiladores de conducto 600 mm: carcasa más ancha y profunda
    L = (n * 1.34 + 0.70) * D;
    A = 1.42 * D + 0.28;
    P = (1.24 * D + 0.30) * prof;
  } else if (perfil === "alto") {
    // Ventiladores altos 450/500 mm
    L = (n * 1.24 + 0.62) * D;
    A = 1.34 * D + 0.22;
    P = (1.12 * D + 0.24) * prof;
  } else {
    L = (n * 1.18 + 0.56) * D;
    A = 1.18 * D + 0.16;
    P = (1.04 * D + 0.22) * prof;
  }
  return { nFans: n, D: Dv, L: r5cm(L), A: r5cm(A), P: r5cm(P) };
}

/** Tabla PDF que corresponde a una serie y gama (null si usa el catálogo HP genérico).
 *  DD bajo perfil: serie DD (MBP) en MBP/HBP y serie DD media temperatura en LBP.
 *  DJ: serie DJ de baja temperatura (tabla 2). El resto de series usa el catálogo HP. */
function claveCatalogoPDF(tipo, gama) {
  if (tipo === "bajoperfil") return gama === "LBP" ? "ddMedia" : "ddMbp";
  if (tipo === "dj") return "djBaja";
  return null;
}

function itemCatalogoPDF(tipo, clave, g, m) {
  const tabla = CATALOGO_LANXICOOL[clave];
  const gTabla = GAMAS_FRIO[tabla.gamaTabla] || GAMAS_FRIO.MBP;
  const kCap = g.capFactor / gTabla.capFactor;
  const kCaudal = g.caudalFactor / gTabla.caudalFactor;
  const fam = modeloDe(tipo);
  const geo = geometriaEvaporador(tipo, { D: m.Dmm, fans: m.fans, perfil: m.perfil }, g.corto);
  const capacidad = Math.round(m.cap * kCap * 100) / 100;
  const caudal = Math.round(m.caudal * kCaudal);
  const descTotal = Math.round((m.descBob + m.descBan) * 100) / 100;
  const etiqueta = `${m.ref} · ${numEs(capacidad, 2)} kW · ${m.fans}×Ø${m.Dmm} mm · ${numEs(caudal, 0)} m³/h`;
  return {
    id: m.ref,
    tipo,
    gama: g.corto,
    gamaTabla: tabla.gamaTabla,
    hp: 0,
    serie: fam.serie,
    ref: m.ref,
    etiqueta,
    capacidad,
    area: m.area,
    caudal,
    nFans: geo.nFans,
    D: geo.D,
    L: geo.L,
    A: geo.A,
    P: geo.P,
    presion: m.presion,
    motorW: m.motorW,
    descongelacionKw: descTotal,
    descBobinaKw: m.descBob,
    descBandejaKw: m.descBan,
    tiroM: m.tiro,
    fpi: tabla.aletas,
    fuentePDF: tabla.fuente,
    catalogo: "lanxicool",
  };
}

/** Catálogo de la familia y gama indicadas (modelos PDF Lanxicool o HP genérico). */
function catalogoEvaporadores(tipo, gama) {
  const fam = modeloDe(tipo);
  const gc = GAMAS_FRIO[gama] ? gama : "MBP";
  const g = GAMAS_FRIO[gc];
  const clave = claveCatalogoPDF(tipo, gc);
  if (clave) {
    return CATALOGO_LANXICOOL[clave].modelos.map((m) => itemCatalogoPDF(tipo, clave, g, m));
  }
  return CATALOGO_HP.map((b) => {
    const geo = geometriaEvaporador(tipo, b, g.corto);
    return {
      id: String(b.hp),
      tipo,
      gama: g.corto,
      hp: b.hp,
      serie: fam.serie,
      ref: `${fam.serie}-${String(b.hp).replace(".", ",")} HP`,
      etiqueta: `${fam.serie}-${String(b.hp).replace(".", ",")} HP · ${numEs(Math.round(b.capMBP * g.capFactor * 100) / 100, 2)} kW · ${numEs(Math.round(b.caudal * g.caudalFactor), 0)} m³/h`,
      capacidad: Math.round(b.capMBP * g.capFactor * 100) / 100,
      area: 0,
      caudal: Math.round(b.caudal * g.caudalFactor),
      nFans: geo.nFans,
      D: geo.D,
      L: geo.L,
      A: geo.A,
      P: geo.P,
      presion: 0,
      motorW: 0,
      descongelacionKw: 0,
      descBobinaKw: 0,
      descBandejaKw: 0,
      tiroM: 0,
      fpi: "",
      fuentePDF: "",
      catalogo: "hp",
    };
  });
}

/** Elige la entrada de catálogo: modelo forzado (PDF o HP) o la menor que cubre caudal y carga. */
function seleccionarEvaporador(tipo, gama, hpSel, qReq, kWReq) {
  const lista = catalogoEvaporadores(tipo, gama);
  if (hpSel !== undefined && hpSel !== null && String(hpSel) !== "" && String(hpSel) !== "auto") {
    const clave = String(hpSel);
    const fija = lista.find((x) =>
      x.id === clave || (x.catalogo === "hp" && Math.abs(x.hp - Number(clave)) < 1e-6));
    if (fija) return { ...fija, forzado: true };
  }
  const q = Math.max(0, qReq || 0);
  const kw = Math.max(0, kWReq || 0);
  const ok = lista.find((x) => x.caudal >= q * 0.97 && x.capacidad >= kw);
  return { ...(ok || lista[lista.length - 1]), forzado: false };
}

/**
 * Dimensiona un evaporador con el catálogo (PDF Lanxicool o HP genérico).
 * opts: { gama, hp, kwUnidad }
 */
function dimensionarEquipo(tipo, qUnidad, g, H, real, opts) {
  const fam = modeloDe(tipo);
  const o = opts || {};
  const selDom = document.getElementById("gamaFrio");
  const hpDom = document.getElementById("hpEquipo");
  const gama = o.gama || (selDom && GAMAS_FRIO[selDom.value] ? selDom.value : "MBP");
  const hpSel = o.hp !== undefined ? o.hp : (hpDom ? hpDom.value : "auto");
  const q = Math.max(0, qUnidad || 0);
  const kwReq = Math.max(0, o.kwUnidad || 0);
  const gInfo = GAMAS_FRIO[gama] || GAMAS_FRIO.MBP;

  const sel = seleccionarEvaporador(tipo, gInfo.corto, hpSel, q, kwReq);
  const L = real ? real.L : sel.L;
  const A = real ? real.A : sel.A;
  const P = real ? real.P : sel.P;
  const nFans = real ? clamp(Math.round(real.nFans) || sel.nFans, 1, 8) : sel.nFans;
  const D = real ? Math.max(0.08, Math.min(P * 0.55, A * 0.55, (L / nFans) * 0.82)) : sel.D;

  const qNominal = real ? q : sel.caudal;
  const capacidad = real ? 0 : sel.capacidad;
  const qFanReal = qNominal / nFans;

  const esTobera = tipo === "tobera";
  const extLargo = esTobera ? Math.max(L, P) : L;
  const extCorto = esTobera ? Math.min(L, P) : P;
  const noCabe = extLargo > Math.max(g.largo, g.ancho) - 0.10 ||
    extCorto > Math.min(g.largo, g.ancho) - 0.10 || A > H - 0.20;

  const esPDF = sel.catalogo === "lanxicool";
  const etiqueta = real
    ? fam.etiqueta
    : `${fam.etiqueta} · ${sel.etiqueta}`;

  return {
    tipo,
    etiqueta,
    corto: fam.corto,
    serie: fam.serie,
    ref: sel.ref,
    hp: sel.hp,
    gama: sel.gama,
    gamaEtiqueta: gInfo.etiqueta,
    catalogo: sel.catalogo || "hp",
    capacidad,
    caudalNominal: qNominal,
    area: sel.area || 0,
    presion: sel.presion || 0,
    motorW: sel.motorW || 0,
    descongelacionKw: sel.descongelacionKw || 0,
    descBobinaKw: sel.descBobinaKw || 0,
    descBandejaKw: sel.descBandejaKw || 0,
    tiroM: sel.tiroM || 0,
    fpi: sel.fpi || "",
    fuentePDF: sel.fuentePDF || "",
    nFans,
    D,
    L, A, P,
    qUnidad: q,
    qFanReal,
    kwUnidad: kwReq,
    insuficiente: qNominal < q * 0.97 || capacidad + 1e-9 < kwReq,
    noCabe,
    limitada: false,
    manual: !!real,
    forzado: !!sel.forzado && !real,
    throwK: sel.tiroM > 0 ? clamp(sel.tiroM / 2.2, 3, 10) : fam.throwK,
    etiquetaCorta: esPDF ? sel.etiqueta : sel.ref,
  };
}

/** Rellena el selector #hpEquipo con el catálogo de la serie y gama activas. */
function opcionesEquipoCatalogo(tipo, gamaHtml, seleccion) {
  const gama = GAMAS_FRIO[gamaHtml] ? gamaHtml : "HBP";
  const lista = catalogoEvaporadores(tipo, gama);
  const esPDF = lista.length && lista[0].catalogo === "lanxicool";
  const clave = claveCatalogoPDF(tipo, gama);
  const tabla = clave ? CATALOGO_LANXICOOL[clave] : null;
  const fam = modeloDe(tipo);
  const partes = ['<option value="auto">Auto (según carga)</option>'];
  const grupo = esPDF
    ? `Catálogo ${tabla.etiqueta}`
    : `Referencias ${fam.serie} por HP (genérico)`;
  partes.push(`<optgroup label="${grupo}">`);
  lista.forEach((x) => {
    const sel = seleccion && seleccion === x.id ? " selected" : "";
    partes.push(`<option value="${x.id}"${sel}>${x.etiqueta}</option>`);
  });
  partes.push("</optgroup>");
  return partes.join("");
}

/** Repuebla el selector de referencia según serie y gama; conserva la elegida si existe. */
function poblarSelectEquipo(forzarAuto) {
  const sel = document.getElementById("hpEquipo");
  if (!sel) return;
  const tipo = document.getElementById("tipoDifusor")?.value || "bajoperfil";
  const gama = document.getElementById("gamaFrio")?.value || "HBP";
  const actual = forzarAuto ? "auto" : (sel.value || "auto");
  sel.innerHTML = opcionesEquipoCatalogo(tipo, gama, actual);
  if (actual !== "auto" && Array.prototype.some.call(sel.options, (o) => o.value === actual)) {
    sel.value = actual;
  } else {
    sel.value = "auto";
  }
}

/** Proyecta un punto a la pared más cercana y devuelve punto + normal hacia adentro. */
function paredMasCercana(p, puntos, centroide) {
  const n = puntos.length;
  let best = null;
  for (let i = 0; i < n; i++) {
    const a = puntos[i], b = puntos[(i + 1) % n];
    const dx = b.x - a.x, dz = b.y - a.y;
    const L = Math.hypot(dx, dz) || 1e-9;
    const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dz) / (L * L), 0, 1);
    const px = a.x + dx * t, pz = a.y + dz * t;
    const d = Math.hypot(p.x - px, p.y - pz);
    if (!best || d < best.d) {
      let nx = -dz / L, nz = dx / L;
      if ((centroide.x - px) * nx + (centroide.y - pz) * nz < 0) { nx = -nx; nz = -nz; }
      best = { d, px, pz, nx, nz, lado: i, len: L, ux: dx / L, uz: dz / L };
    }
  }
  return best;
}

/** Altura de la base del equipo en el mundo (H = altura libre). */
function ubicarEquipo(eq, pos, g, H) {
  const cen = { x: g.centroide[0], y: g.centroide[1] };
  let yaw = 0;

  if (eq.tipo === "pared") {
    const pw = paredMasCercana(pos, g.puntos, cen);
    if (pw) yaw = Math.atan2(pw.nx, pw.nz);
  } else if (eq.tipo === "piso") {
    yaw = g.largo >= g.ancho ? 0 : Math.PI / 2;
  } else {
    const sn = Math.sin(pos.yaw || 0), cs = Math.cos(pos.yaw || 0);
    yaw = pos.yaw !== undefined ? pos.yaw : 0;
    void sn; void cs;
  }

  const bottomY = eq.tipo === "piso"
    ? 0.28
    : Math.max(0.05, H - 0.14 - eq.A);
  return { x: pos.x, z: pos.y, yaw, bottomY, pared: -1 };
}

/* ---------- ayudas de ubicación con separaciones normalizadas ---------- */

function distanciaAPoligonoLocal(x, y, puntos) {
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

/** ¿Cabe la huella (w×d, eje w en X) con centro (cx,cy) dentro del polígono y a ≥ margen de las paredes? */
function huellaDentro(x, y, w, d, puntos, margen, conMargen) {
  const hw = w / 2, hd = d / 2;
  const pts = [
    [x, y], [x - hw, y - hd], [x + hw, y - hd], [x + hw, y + hd], [x - hw, y + hd],
    [x, y - hd], [x, y + hd], [x - hw, y], [x + hw, y],
  ];
  for (const [px, py] of pts) {
    if (!puntoDentroPoligono(px, py, puntos)) return false;
    if (conMargen && distanciaAPoligonoLocal(px, py, puntos) < margen) return false;
  }
  return true;
}

/** Separaciones efectivas (m) a partir del estado: pared en pasos de 10 cm, lados en pasos de 20 cm. */
function separacionesEquipos() {
  const s = (estado && estado.equipos) || { sepPared: 0.30, sepLados: 0.60 };
  const sepPared = clamp(Math.round((Number(s.sepPared) || 0.3) * 10) / 10, 0.1, 0.5);
  const sepLados = clamp(Math.round((Number(s.sepLados) || 0.6) * 5) / 5, 0.2, 2.0);
  return { sepPared, sepLados };
}

/**
 * Menor holgura entre la huella (w×d) y las paredes del polígono; 0 si se sale.
 * Se muestrean el contorno (16 puntos) para medir la separación real a pared.
 */
function holguraHuellaPoligono(x, y, w, d, puntos) {
  const hw = w / 2, hd = d / 2;
  const muestras = [
    [-1, -1], [-0.5, -1], [0, -1], [0.5, -1], [1, -1],
    [1, -0.5], [1, 0], [1, 0.5], [1, 1],
    [0.5, 1], [0, 1], [-0.5, 1], [-1, 1],
    [-1, 0.5], [-1, 0], [-1, -0.5],
  ];
  let best = Infinity;
  for (const [fx, fy] of muestras) {
    const px = x + fx * hw, py = y + fy * hd;
    if (!puntoDentroPoligono(px, py, puntos)) return 0;
    const dist = distanciaAPoligonoLocal(px, py, puntos);
    if (dist < best) best = dist;
  }
  return best;
}

/** Centros de las puertas sobre la planta, para orientar la colocación de equipos. */
function centrosPuertasEquipos(g) {
  const out = [];
  const pts = g.puntos, n = pts.length;
  const puertas = (typeof estado !== "undefined" && estado.puertas) || [];
  puertas.forEach((pu) => {
    const ia = clamp(Math.round(pu.lado) || 0, 0, n - 1);
    const a = pts[ia], b = pts[(ia + 1) % n];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1e-9;
    const ux = dx / len, uy = dy / len;
    const off = clamp(Number(pu.pos) || 0, -(len / 2 - 0.45), len / 2 - 0.45);
    out.push({ x: (a.x + b.x) / 2 + ux * off, y: (a.y + b.y) / 2 + uy * off });
  });
  return out;
}

/**
 * Busca la fila de equipos a lo largo del eje mayor:
 * - la fila se adosa a una de las dos paredes largas a `sepP` de separación
 *   (medida desde el respaldo del equipo a la pared), no se centra en el ancho;
 * - entre equipos y a los testeros se respeta `sepL` (solo se reduce si no cabe);
 * - en plantas irregulares (trapecio / L) se elige la pared y la posición que
 *   cumplen `sepP` con el menor alejamiento adicional;
 * - se prefiere la pared más alejada de las puertas.
 */
function colocarFilaEquipos(g, eqs, sepP, sepL) {
  const pol = g.puntos;
  const bb = g.bbox;
  const axisX = g.largo >= g.ancho;
  const n = eqs.length;
  const ref = eqs[0];
  // La fila corre a lo largo del eje mayor: el lado largo L del equipo queda
  // paralelo a la fila y el fondo P es la huella que se separa de la pared.
  const L = ref.L;
  const D = ref.P;
  const axisMin = axisX ? bb.minX : bb.minY;
  const axisMax = axisX ? bb.maxX : bb.maxY;
  const perpMin = axisX ? bb.minY : bb.minX;
  const perpMax = axisX ? bb.maxY : bb.maxX;
  const axisSpan = axisMax - axisMin;

  // separación lateral (entre equipos y a los testeros); se reduce solo si no cabe
  let gap = sepL;
  let margenLateral = sepL;
  let cabe = true;
  const anchoFila = (gg, mm) => n * L + (n - 1) * gg + 2 * mm;
  if (anchoFila(gap, margenLateral) > axisSpan + 1e-6) {
    margenLateral = Math.max(sepP, 0.1);
    if (anchoFila(gap, margenLateral) > axisSpan + 1e-6 && n > 1) {
      gap = Math.max(0.10, (axisSpan - 2 * margenLateral - n * L) / (n - 1));
    }
    if (anchoFila(gap, margenLateral) > axisSpan + 1e-6) {
      cabe = false;
      gap = 0.05;
      margenLateral = 0.05;
    }
  }
  const lateralEfectiva = Math.min(gap, margenLateral, sepL);
  const paso = L + gap;
  const anchoTotal = n * paso - gap;

  // candidatos a lo largo del eje, con el centrado como primera opción
  const cAxisMid = (axisMin + axisMax) / 2;
  const cPerpMid = axisX ? g.centroide[1] : g.centroide[0];
  const limA0 = axisMin + margenLateral + anchoTotal / 2;
  const limA1 = axisMax - margenLateral - anchoTotal / 2;
  const candA = [];
  if (limA0 <= limA1 + 1e-6) {
    candA.push(clamp(cAxisMid, limA0, limA1));
    for (let k = 0; k <= 16; k++) {
      const a = limA0 + ((limA1 - limA0) * k) / 16;
      if (!candA.some((v) => Math.abs(v - a) < 1e-4)) candA.push(a);
    }
  } else {
    candA.push((axisMin + axisMax) / 2);
  }

  // huella en planta de una fila centrada en (aMid, pMid)
  const posiciones = (aMid, pMid) => {
    const arr = [];
    for (let i = 0; i < n; i++) {
      const a = aMid + (i - (n - 1) / 2) * paso;
      arr.push({ x: axisX ? a : pMid, y: axisX ? pMid : a });
    }
    return arr;
  };
  const evaluar = (aMid, pMid, estricto) => {
    const arr = posiciones(aMid, pMid);
    let todas = true, minDist = Infinity, minHolgura = Infinity;
    const detalle = arr.map((q) => {
      const w = axisX ? L : D, d = axisX ? D : L;
      const holgura = holguraHuellaPoligono(q.x, q.y, w, d, pol);
      let dentro = estricto ? holgura >= sepP - 1e-4 : holgura > 1e-4;
      if (dentro) dentro = huellaDentro(q.x, q.y, w, d, pol, estricto ? sepP : 0, estricto);
      const dist = distanciaAPoligonoLocal(q.x, q.y, pol);
      if (!dentro) todas = false;
      if (dist < minDist) minDist = dist;
      if (holgura < minHolgura) minHolgura = holgura;
      return { ...q, dentro, dist };
    });
    return { detalle, todas, minDist, minHolgura };
  };

  const puertas = centrosPuertasEquipos(g);
  const distPuertas = (aMid, pMid) => {
    const rx = axisX ? aMid : pMid, ry = axisX ? pMid : aMid;
    let d = Infinity;
    for (const pu of puertas) d = Math.min(d, Math.hypot(pu.x - rx, pu.y - ry));
    return d;
  };
  const yawDe = (q) => axisX
    ? (cPerpMid >= q.y ? 0 : Math.PI)
    : (g.centroide[0] >= q.x ? Math.PI / 2 : -Math.PI / 2);

  // 1) Fila adosada a una pared larga a la separación pedida `sepP`.
  //    Se recorre la franja admisible (a `sepP` de cualquiera de las dos
  //    paredes largas) sin forzar que la fila quede centrada en el ancho.
  const limP0 = perpMin + sepP + D / 2;
  const limP1 = perpMax - sepP - D / 2;
  const pMin = perpMin + D / 2 + 0.005;
  const pMax = perpMax - D / 2 - 0.005;
  const pEstricto = [];
  if (limP0 <= limP1 + 1e-9 && pMin <= pMax) {
    const m = 48;
    for (let k = 0; k <= m; k++) pEstricto.push(limP0 + ((limP1 - limP0) * k) / m);
  }

  // la separación pedida manda (con 2 cm de tolerancia por la rejilla); a
  // igualdad se prefiere la fila centrada a lo largo del eje y lejos de puertas
  const claveMejor = (c, b) => {
    if (!b) return true;
    const e = 0.02;
    if (c.exceso < b.exceso - e) return true;
    if (c.exceso > b.exceso + e) return false;
    if (c.distEje < b.distEje - 1e-4) return true;
    if (c.distEje > b.distEje + 1e-4) return false;
    if (c.distPuerta > b.distPuerta + 0.05) return true;
    if (c.distPuerta < b.distPuerta - 0.05) return false;
    return c.pMid < b.pMid;
  };

  let mejor = null;
  for (const pMid of pEstricto) {
    for (const aMid of candA) {
      const r = evaluar(aMid, pMid, true);
      if (!r.todas) continue;
      // separación real a pared: menor holgura de la huella contra el polígono
      const sepReal = Math.max(0, r.minHolgura);
      const cand = {
        aMid, pMid,
        exceso: Math.max(0, sepReal - sepP),
        sepParedEfectiva: sepReal,
        distPuerta: distPuertas(aMid, pMid),
        distEje: Math.abs(aMid - cAxisMid),
        r,
      };
      if (claveMejor(cand, mejor)) mejor = cand;
    }
  }

  if (mejor) {
    const pos = mejor.r.detalle.map((q) => ({
      x: q.x, y: q.y, yaw: yawDe(q), dentro: true,
    }));
    return {
      pos,
      gapEfectivo: gap,
      sepLadosEfectiva: lateralEfectiva,
      sepPared: sepP,
      sepParedEfectiva: mejor.sepParedEfectiva,
      excedePared: false,
      lateralReducida: lateralEfectiva < sepL - 1e-6,
      pared: mejor.pMid <= cPerpMid ? -1 : 1,
      disposicion: "pared-larga",
      cabe,
      todasDentro: true,
      axisX,
    };
  }

  // 2) No cabe con la separación pedida: se coloca dentro, lo más centrado
  //    posible, y se informa de la separación real conseguida.
  let refugio = null;
  const pLibre = [];
  for (let k = 0; k <= 24; k++) pLibre.push(pMin + ((pMax - pMin) * k) / 24);
  for (const aMid of candA) {
    for (const pMid of pLibre) {
      const r = evaluar(aMid, pMid, false);
      if (!r.todas) continue;
      const distEje = Math.abs(aMid - cAxisMid);
      const cand = { aMid, pMid, r, minDist: r.minDist, minHolgura: r.minHolgura, distEje };
      if (!refugio || cand.minDist > refugio.minDist + 1e-4 ||
          (Math.abs(cand.minDist - refugio.minDist) <= 1e-4 && cand.distEje < refugio.distEje - 1e-4)) {
        refugio = cand;
      }
    }
  }
  if (!refugio) {
    // último recurso: centro geométrico de la planta
    const aMid = (axisMin + axisMax) / 2, pMid = (perpMin + perpMax) / 2;
    const r = evaluar(aMid, pMid, false);
    refugio = { aMid, pMid, r, minDist: r.minDist, minHolgura: r.minHolgura, distEje: 0 };
  }
  const pos = refugio.r.detalle.map((q) => ({
    x: q.x, y: q.y, yaw: yawDe(q), dentro: q.dentro,
  }));
  return {
    pos,
    gapEfectivo: gap,
    sepLadosEfectiva: lateralEfectiva,
    sepPared: sepP,
    sepParedEfectiva: Math.max(0, refugio.minHolgura),
    excedePared: true,
    lateralReducida: lateralEfectiva < sepL - 1e-6,
    pared: 0,
    disposicion: "centrada",
    cabe: refugio.r.todas,
    todasDentro: refugio.r.todas,
    axisX,
  };
}

/**
 * Equipos de pared: se apoyan en la pared más larga que los admita, a una
 * separación de pared `sepP` (múltiplos de 10 cm) y con separación lateral
 * `sepL` (múltiplos de 20 cm) entre unidades y testeros.
 */
function colocarEquiposPared(g, eqs, sepP, sepL) {
  const pol = g.puntos;
  const n = eqs.length;
  const ref = eqs[0];
  const cen = { x: g.centroide[0], y: g.centroide[1] };
  const lados = [];
  for (let i = 0; i < g.puntos.length; i++) {
    const a = g.puntos[i], b = g.puntos[(i + 1) % g.puntos.length];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1e-9;
    const ux = dx / len, uy = dy / len;
    let nx = -uy, ny = ux;
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    if ((cen.x - mx) * nx + (cen.y - my) * ny < 0) { nx = -nx; ny = -ny; }
    lados.push({ i, a, b, len, ux, uy, nx, ny });
  }
  lados.sort((p, q) => q.len - p.len);

  let mejor = null;
  for (const lado of lados) {
    let gapPrueba = sepL;
    const margenLado = Math.max(sepP, 0.1);
    const anchoDisp = lado.len - 2 * margenLado;
    if (n * ref.L + (n - 1) * gapPrueba > anchoDisp + 1e-9 && n > 1) {
      gapPrueba = Math.max(0.10, (anchoDisp - n * ref.L) / (n - 1));
    }
    const paso = ref.L + gapPrueba;
    const holguraLateral = Math.max(0, (lado.len - n * ref.L - (n - 1) * gapPrueba) / 2);
    for (const tramo of [0.5, 0.35, 0.65, 0.25, 0.75, 0.15, 0.85]) {
      const sMid = (tramo - 0.5) * 2 * holguraLateral;
      const pos = [];
      let todas = true;
      let minHolg = Infinity;
      for (let k = 0; k < n; k++) {
        const along = (k - (n - 1) / 2) * paso + sMid;
        const bx = lado.a.x + lado.ux * (lado.len / 2 + along);
        const by = lado.a.y + lado.uy * (lado.len / 2 + along);
        const x = bx + lado.nx * (ref.P / 2 + sepP);
        const y = by + lado.ny * (ref.P / 2 + sepP);
        const yaw = Math.atan2(lado.nx, lado.ny);
        // la huella se alinea con la pared: en paredes verticales se intercambian L y P
        const vertical = Math.abs(lado.uy) > Math.abs(lado.ux);
        const w = vertical ? ref.P : ref.L, d = vertical ? ref.L : ref.P;
        const holg = holguraHuellaPoligono(x, y, w, d, pol);
        if (holg < minHolg) minHolg = holg;
        // cumple la separación a pared y ningún muro queda más cerca
        if (holg < sepP - 0.02) todas = false;
        pos.push({ x, y, yaw, dentro: holg > 1e-4 });
      }
      const lateralEfectiva = Math.max(0, Math.min(gapPrueba, holguraLateral - Math.abs(sMid), sepL));
      const res = {
        pos, gapEfectivo: gapPrueba,
        sepLadosEfectiva: lateralEfectiva, sepPared: sepP,
        sepParedEfectiva: Math.min(sepP, Math.max(0, minHolg)),
        excedePared: minHolg < sepP - 0.02,
        lateralReducida: lateralEfectiva < sepL - 1e-6,
        cabe: todas, todasDentro: todas, axisX: g.largo >= g.ancho, pared: lado.i,
        disposicion: "muro",
      };
      if (todas) return res;
      if (!mejor) mejor = res;
    }
  }
  if (mejor) return mejor;
  return colocarFilaEquipos(g, eqs, sepP, sepL);
}

/**
 * Plan de equipos: catálogo estándar + ubicación normalizada.
 * Todos los equipos comparten modelo y se reparten por igual caudal y carga.
 */
function planEquipos(g, H, caudalTotal, tipo, nPedidos, real, opts) {
  const qTotal = Math.max(0, caudalTotal || 0);
  const n = tipo === "piso" ? 1 : clamp(Math.round(nPedidos) || 1, 1, 4);
  const qUnidad = qTotal / n;
  const o = opts || {};
  const eq = dimensionarEquipo(tipo, qUnidad, g, H, real, o);
  const eqs = Array.from({ length: n }, () => eq);
  const sep = separacionesEquipos();

  const plan = tipo === "pared"
    ? colocarEquiposPared(g, eqs, sep.sepPared, sep.sepLados)
    : colocarFilaEquipos(g, eqs, sep.sepPared, sep.sepLados);

  const unidades = eqs.map((e, i) => {
    const p = plan.pos[i] || { x: g.centroide[0], y: g.centroide[1], yaw: 0, dentro: false };
    const u = ubicarEquipo(e, p, g, H);
    u.x = p.x; u.z = p.y; u.yaw = p.yaw;
    const fuera = !p.dentro || !puntoDentroPoligono(p.x, p.y, g.puntos);
    return {
      ...u, eq: e, indice: i, fuera,
      separaciones: { pared: sep.sepPared, lados: sep.sepLados },
      colocacion: {
        gap: plan.gapEfectivo,
        sepLados: plan.sepLadosEfectiva,
        sepPared: plan.sepParedEfectiva,
        sepParedPedida: plan.sepPared,
        excedePared: !!plan.excedePared,
        lateralReducida: !!plan.lateralReducida,
        pared: plan.pared,
        disposicion: plan.disposicion || (plan.pared ? "pared-larga" : "centrada"),
        cabe: plan.cabe,
        todasDentro: plan.todasDentro,
      },
    };
  });
  return unidades;
}

/** Plan de equipos usando el caudal y la carga térmica exigidos por el cálculo. */
function equiposPlanta(g, H) {
  const carga = calcularCarga(g, H);
  const n = Math.max(1, carga.nCalc || 1);
  const opts = {
    gama: carga.gama,
    hp: carga.hpSel,
    kwUnidad: carga.Q_seg / 1000 / n,
  };
  return planEquipos(g, H, carga.caudal_m3_h, carga.tipo, carga.numPedidos, null, opts);
}

/* ============================================================
   MODELOS 3D (Three.js r128)
   ============================================================ */

function crearMaterialesEquipo() {
  return {
    acero: new THREE.MeshStandardMaterial({ color: 0xc3ccd8, metalness: 0.55, roughness: 0.38 }),
    aceroClaro: new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.6, roughness: 0.32 }),
    aceroOscuro: new THREE.MeshStandardMaterial({ color: 0x7b8798, metalness: 0.5, roughness: 0.45 }),
    panel: new THREE.MeshStandardMaterial({ color: 0xdfe6ef, metalness: 0.45, roughness: 0.35, side: THREE.DoubleSide }),
    oscuro: new THREE.MeshBasicMaterial({ color: 0x0b1120 }),
    aspa: new THREE.MeshStandardMaterial({ color: 0x3b4a5f, metalness: 0.45, roughness: 0.42, side: THREE.DoubleSide }),
    aspaBorde: new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.55, roughness: 0.32, side: THREE.DoubleSide }),
    buje: new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.7, roughness: 0.28 }),
    aluminio: new THREE.MeshStandardMaterial({ color: 0xb8c4d4, metalness: 0.75, roughness: 0.3 }),
    cobre: new THREE.MeshStandardMaterial({ color: 0xc2703a, metalness: 0.85, roughness: 0.35 }),
    rejilla: new THREE.MeshStandardMaterial({ color: 0xe8eef7, metalness: 0.65, roughness: 0.3 }),
    flujo: new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.10, depthWrite: false, side: THREE.DoubleSide }),
  };
}

function malla(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

/** Geometría de un aspa axial: perfil alar de raíz estrecha a punta ancha. */
function crearAspaAxial(R, r0, cr, ct) {
  const s = new THREE.Shape();
  s.moveTo(r0, -cr / 2);
  s.bezierCurveTo(r0 + (R - r0) * 0.35, -cr * 0.62, R - (R - r0) * 0.22, -ct * 0.55, R, -ct * 0.30);
  s.quadraticCurveTo(R + ct * 0.16, 0, R, ct * 0.34);
  s.bezierCurveTo(R - (R - r0) * 0.22, ct * 0.62, r0 + (R - r0) * 0.35, cr * 0.66, r0, cr / 2);
  s.closePath();
  const espesor = Math.max(0.006, R * 0.055);
  const geo = new THREE.ExtrudeGeometry(s, { depth: espesor, bevelEnabled: false, curveSegments: 10 });
  geo.translate(0, 0, -espesor / 2);
  return geo;
}

/**
 * Grupo de ventilador axial realista mirando hacia +Z:
 * rotor (5 aspas perfiladas con paso, buje y punta cónica), estator, aro
 * difusor, embocadura y rejilla de protección. El rotor gira en animate().
 */
function crearVentiladorAxial(D, mats) {
  const G = new THREE.Group();
  const R = D * 0.5;
  const Rpalas = R * 0.90;
  const r0 = R * 0.24;
  const hubR = R * 0.23;
  const pitch = 0.62; // inclinación de pala (rad)

  // fondo oscuro del hueco
  const fondo = malla(new THREE.CircleGeometry(R * 0.96, 28), mats.oscuro, 0, 0, -0.030);
  G.add(fondo);

  // rotor: buje + aspas
  const rotor = new THREE.Group();
  rotor.userData.rotor = true;
  rotor.userData.vel = 5.2;
  const nAspas = 5;
  const aspaGeo = crearAspaAxial(Rpalas, r0, R * 0.26, R * 0.42);
  for (let k = 0; k < nAspas; k++) {
    const aspa = new THREE.Mesh(aspaGeo, mats.aspa);
    aspa.rotation.x = pitch; // paso del aspa (giro alrededor del eje radial)
    const holder = new THREE.Group();
    holder.rotation.z = (k * Math.PI * 2) / nAspas;
    holder.add(aspa);
    rotor.add(holder);
  }
  const buje = malla(new THREE.CylinderGeometry(hubR, hubR, R * 0.34, 20), mats.buje, 0, 0, -0.01);
  buje.rotation.x = Math.PI / 2;
  rotor.add(buje);
  const punta = malla(new THREE.ConeGeometry(hubR * 0.94, R * 0.26, 20), mats.aspaBorde, 0, 0, R * 0.26);
  punta.rotation.x = Math.PI / 2;
  rotor.add(punta);
  for (let k = 0; k < 5; k++) {
    const ang = (k * Math.PI * 2) / 5;
    const tornillo = malla(new THREE.SphereGeometry(R * 0.032, 8, 8), mats.aceroOscuro,
      Math.cos(ang) * hubR * 0.62, Math.sin(ang) * hubR * 0.62, R * 0.17);
    rotor.add(tornillo);
  }
  G.add(rotor);

  // estator: 3 tirantes detrás del rotor + rodamiento
  for (let k = 0; k < 3; k++) {
    const barra = malla(new THREE.BoxGeometry(R * 1.72, R * 0.075, R * 0.06), mats.aceroOscuro, 0, 0, -0.05);
    barra.rotation.z = (k * Math.PI) / 3 + 0.2;
    G.add(barra);
  }
  const motor = malla(new THREE.CylinderGeometry(R * 0.20, R * 0.24, R * 0.28, 18), mats.aceroOscuro, 0, 0, -0.11);
  motor.rotation.x = Math.PI / 2;
  G.add(motor);

  // aro difusor / embocadura (anillo con labio redondeado)
  const aro = malla(new THREE.TorusGeometry(R * 0.98, R * 0.055, 10, 36), mats.aceroClaro, 0, 0, 0.005);
  G.add(aro);
  const labio = malla(new THREE.CylinderGeometry(R * 1.02, R * 1.02, R * 0.20, 36, 1, true), mats.panel, 0, 0, -0.085);
  labio.rotation.x = Math.PI / 2;
  labio.material = mats.panel;
  G.add(labio);

  // rejilla de protección: anillos concéntricos + radios
  const rejilla = new THREE.Group();
  [0.90, 0.70, 0.50, 0.30].forEach((f) => {
    const anillo = malla(new THREE.TorusGeometry(R * f, Math.max(0.006, R * 0.022), 6, 32), mats.rejilla, 0, 0, 0.075);
    rejilla.add(anillo);
  });
  for (let k = 0; k < 5; k++) {
    const radio = malla(new THREE.BoxGeometry(R * 1.82, R * 0.045, R * 0.035), mats.rejilla, 0, 0, 0.078);
    radio.rotation.z = (k * Math.PI) / 5;
    rejilla.add(radio);
  }
  const placa = malla(new THREE.CylinderGeometry(R * 0.20, R * 0.20, R * 0.035, 18), mats.rejilla, 0, 0, 0.08);
  placa.rotation.x = Math.PI / 2;
  rejilla.add(placa);
  G.add(rejilla);

  return G;
}

function agregarVentilador(parent, x, y, z, D, dir, mats) {
  const fan = crearVentiladorAxial(D, mats);
  fan.position.set(x, y, z);
  if (dir < 0) fan.rotation.y = Math.PI;
  parent.add(fan);
}

function agregarConoFlujo(parent, x, y, z, D, dir, mats) {
  const largo = D * 2.2;
  const cono = new THREE.Mesh(new THREE.ConeGeometry(D * 0.40, largo, 18, 1, true), mats.flujo);
  cono.rotation.x = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
  cono.position.set(x, y, z + dir * (largo / 2));
  parent.add(cono);
}

function construirEquipo3D(eq, mats, mostrarFlujo) {
  if (eq.tipo === "tobera") return construirTobera3D(eq, mats, mostrarFlujo);

  const G = new THREE.Group();
  const { L, A, P, D, nFans } = eq;
  const esBiflujo = eq.tipo === "biflujo";
  const esPiso = eq.tipo === "piso";
  const esPared = eq.tipo === "pared";
  const esTecho = !esPiso && !esPared;

  // Carcasa
  const cuerpoProf = esBiflujo ? P * 0.80 : P * 0.84;
  const cuerpoZ = esBiflujo ? 0 : -P * 0.02;
  G.add(malla(new THREE.BoxGeometry(L * 0.99, A * 0.98, cuerpoProf), mats.acero, 0, A * 0.49, cuerpoZ));
  G.add(malla(new THREE.BoxGeometry(L * 1.01, 0.03, cuerpoProf + 0.04), mats.aceroClaro, 0, A * 0.98 + 0.015, cuerpoZ));

  // Frentes (uno o dos según tipo) con panel embellecedor y ventiladores axiales
  const frentes = esBiflujo
    ? [{ z: P * 0.40, dir: 1 }, { z: -P * 0.40, dir: -1 }]
    : [{ z: P * 0.40, dir: 1 }];

  frentes.forEach((f) => {
    const placa = malla(new THREE.BoxGeometry(L * 0.99, A * 0.94, 0.025), mats.aceroClaro, 0, A * 0.48, f.z);
    G.add(placa);
    for (let k = 0; k < nFans; k++) {
      const xk = -L / 2 + (L * (k + 0.5)) / nFans;
      const zf = f.z + f.dir * 0.035;
      agregarVentilador(G, xk, A * 0.50, zf, D, f.dir, mats);
      if (mostrarFlujo) agregarConoFlujo(G, xk, A * 0.50, zf, D, f.dir, mats);
    }
  });

  // Serpentín (aletas) en la parte superior
  const coilZ = esBiflujo ? 0 : -P * 0.22;
  G.add(malla(new THREE.BoxGeometry(L * 0.80, 0.035, P * 0.30), mats.aluminio, 0, A + 0.03, coilZ));
  for (let i = 0; i < 6; i++) {
    const zf = coilZ - P * 0.12 + (i * P * 0.048);
    G.add(malla(new THREE.BoxGeometry(L * 0.80, 0.006, 0.012), mats.aceroOscuro, 0, A + 0.052, zf));
  }

  // Bandeja de condensados
  G.add(malla(new THREE.BoxGeometry(L * 0.94, 0.03, P * 0.55), mats.aceroOscuro, 0, -0.015, esBiflujo ? 0 : -P * 0.14));

  if (esTecho) {
    const y0 = A + 0.02, y1 = A + 0.14;
    [[-(L / 2 - 0.06), -(P / 2 - 0.10)], [L / 2 - 0.06, -(P / 2 - 0.10)],
     [-(L / 2 - 0.06), P / 2 - 0.10], [L / 2 - 0.06, P / 2 - 0.10]].forEach(([rx, rz]) => {
      G.add(malla(new THREE.CylinderGeometry(0.011, 0.011, y1 - y0, 8), mats.aceroOscuro, rx, (y0 + y1) / 2, rz));
    });
    G.add(malla(new THREE.CylinderGeometry(0.016, 0.016, 0.10, 10), mats.aceroOscuro, L * 0.30, -0.07, -P * 0.20));
  }

  if (esPiso) {
    [-0.32, 0.32].forEach((fz) => {
      G.add(malla(new THREE.BoxGeometry(L * 0.92, 0.08, 0.07), mats.aceroOscuro, 0, -0.04, fz * P));
    });
    G.add(malla(new THREE.CylinderGeometry(0.018, 0.018, 0.28, 10), mats.aceroOscuro, L * 0.30, -0.14, -P * 0.28));
  }

  if (esPared) {
    G.add(malla(new THREE.BoxGeometry(L * 0.94, A * 0.80, 0.02), mats.aceroOscuro, 0, A * 0.50, -P / 2 + 0.01));
    G.add(malla(new THREE.CylinderGeometry(0.016, 0.016, 0.34, 10), mats.aceroOscuro, L * 0.30, -0.20, -P * 0.18));
    [0.55, 0.75].forEach((fy) => {
      const tubo = malla(new THREE.CylinderGeometry(0.013, 0.013, 0.14, 10), mats.cobre, L * 0.30, A * fy, -P * 0.38);
      tubo.rotation.x = Math.PI / 2;
      G.add(tubo);
    });
  }

  if (!esPared) {
    [0.55, 0.73].forEach((fy, i) => {
      const tubo = malla(new THREE.CylinderGeometry(i ? 0.010 : 0.014, i ? 0.010 : 0.014, 0.14, 10),
        mats.cobre, L / 2 + 0.06, A * fy, -P * 0.30);
      tubo.rotation.z = Math.PI / 2;
      G.add(tubo);
    });
  }

  return G;
}

function construirTobera3D(eq, mats, mostrarFlujo) {
  const G = new THREE.Group();
  const { L, A, D, nFans } = eq;
  const R = D * 0.62;
  const alto = A * 0.52;
  const yBase = A - alto;

  for (let k = 0; k < nFans; k++) {
    const x0 = -L / 2 + (L * (k + 0.5)) / nFans;

    // Tambor
    G.add(malla(new THREE.CylinderGeometry(R, R, alto, 32), mats.acero, x0, yBase + alto / 2, 0));
    G.add(malla(new THREE.CylinderGeometry(R * 1.04, R * 1.04, 0.03, 32), mats.aceroClaro, x0, yBase + alto, 0));

    // Ventilador axial en la boca inferior (mira hacia abajo)
    const fan = crearVentiladorAxial(R * 1.86, mats);
    fan.rotation.x = Math.PI / 2;
    fan.position.set(x0, yBase - 0.005, 0);
    G.add(fan);

    // Boquilla orientable inclinada hacia abajo
    const boq = new THREE.Group();
    boq.position.set(x0, yBase + alto * 0.55, 0);
    boq.rotation.x = Math.PI / 2 + 0.6;
    const Ln = alto * 0.95;
    const tubo = malla(new THREE.CylinderGeometry(R * 0.42, R * 0.52, Ln, 24, 1, true), mats.panel, 0, Ln / 2, 0);
    boq.add(tubo);
    const brida = malla(new THREE.TorusGeometry(R * 0.52, 0.018, 8, 28), mats.aceroOscuro, 0, 0.02, 0);
    brida.rotation.x = Math.PI / 2;
    boq.add(brida);
    const collar = malla(new THREE.TorusGeometry(R * 0.47, 0.016, 8, 28), mats.aceroClaro, 0, Ln * 0.55, 0);
    collar.rotation.x = Math.PI / 2;
    boq.add(collar);
    const salida = malla(new THREE.CircleGeometry(R * 0.42, 24), mats.oscuro, 0, Ln * 0.985, 0);
    salida.rotation.x = -Math.PI / 2;
    boq.add(salida);
    if (mostrarFlujo) {
      const largoF = Ln * 1.8;
      const cono = new THREE.Mesh(new THREE.ConeGeometry(R * 0.36, largoF, 16, 1, true), mats.flujo);
      cono.position.set(0, Ln + largoF / 2, 0);
      boq.add(cono);
    }
    G.add(boq);
  }

  // Varillas al techo
  const y0 = A - 0.02, y1 = A + 0.14;
  [[-(L / 2 - 0.05), -(R * 0.7)], [L / 2 - 0.05, -(R * 0.7)],
   [-(L / 2 - 0.05), R * 0.7], [L / 2 - 0.05, R * 0.7]].forEach(([rx, rz]) => {
    G.add(malla(new THREE.CylinderGeometry(0.011, 0.011, y1 - y0, 8), mats.aceroOscuro, rx, (y0 + y1) / 2, rz));
  });

  return G;
}
