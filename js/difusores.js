/* ============================================================
   difusores.js — evaporadores típicos de cuartos fríos
   Modelos paramétricos dimensionados a escala según el caudal
   necesario y el tamaño del cuarto.
   ============================================================ */

const MODELOS_DIFUSOR = {
  bajoperfil: {
    etiqueta: "Unit cooler bajo perfil · techo (descarga frontal)",
    corto: "Bajo perfil techo",
    qFan: 1000, D: 0.40, nMin: 1, nMax: 4, throwK: 7.5,
    dims: (n, D) => ({ L: (n * 1.25 + 0.40) * D, A: 1.45 * D, P: 1.60 * D }),
  },
  biflujo: {
    etiqueta: "Unit cooler de techo · doble descarga (biflujo)",
    corto: "Techo doble descarga",
    qFan: 1300, D: 0.45, nMin: 1, nMax: 4, throwK: 6.5,
    dims: (n, D) => ({ L: (n * 1.20 + 0.40) * D, A: 1.55 * D, P: 2.25 * D }),
  },
  pared: {
    etiqueta: "Unit cooler de pared · descarga frontal",
    corto: "Pared",
    qFan: 800, D: 0.35, nMin: 1, nMax: 3, throwK: 8,
    dims: (n, D) => ({ L: (n * 1.22 + 0.40) * D, A: 1.45 * D, P: 1.10 * D }),
  },
  piso: {
    etiqueta: "Evaporador de piso · 2 a 4 ventiladores",
    corto: "Piso",
    qFan: 1700, D: 0.45, nMin: 2, nMax: 4, throwK: 6,
    dims: (n, D) => ({ L: (n * 1.25 + 0.40) * D, A: 2.00 * D, P: 1.55 * D }),
  },
  tobera: {
    etiqueta: "Tobera rotacional de techo",
    corto: "Tobera rotacional",
    qFan: 1200, D: 0.38, nMin: 1, nMax: 2, throwK: 9,
    dims: (n, D) => ({ L: n * 1.30 * D, A: 2.00 * D, P: n * 1.30 * D }),
  },
};

function modeloDe(tipo) { return MODELOS_DIFUSOR[tipo] || MODELOS_DIFUSOR.bajoperfil; }

/** Lee las dimensiones reales del equipo cuando el usuario desactiva el auto-dimensionado. */
function medidasRealesEquipo() {
  const auto = document.getElementById("eqAuto");
  if (!auto || auto.checked) return null;
  return {
    L: num("eqL", 1.0, 0.2, 8),
    A: num("eqA", 0.5, 0.1, 4),
    P: num("eqP", 0.5, 0.1, 4),
    nFans: Math.round(num("eqFans", 1, 1, 8)),
  };
}

/**
 * Dimensiona un evaporador a escala:
 *  - automático: ventiladores según caudal por unidad (m³/h típicos por
 *    ventilador), tamaño proporcional al diámetro del ventilador y reducido
 *    para caber dentro del cuarto.
 *  - real: aplica tal cual las medidas L×A×F y ventiladores ingresados; se
 *    dibujan a escala 1:1 respecto al cuarto y se avisa si no caben.
 */
function dimensionarEquipo(tipo, qUnidad, g, H, real) {
  const m = modeloDe(tipo);
  const q = Math.max(0, qUnidad || 0);

  if (real) {
    const L = real.L, A = real.A, P = real.P;
    const n = clamp(Math.round(real.nFans) || m.nMin, 1, 8);
    const D = Math.max(0.08, Math.min(P * 0.55, A * 0.55, (L / n) * 0.82));
    const qFanReal = q / n;
    const alongX = g.largo >= g.ancho;
    const extX = alongX ? L : P;
    const extZ = alongX ? P : L;
    return {
      tipo,
      etiqueta: m.etiqueta,
      corto: m.corto,
      nFans: n,
      D,
      L, A, P,
      qUnidad: q,
      qFanReal,
      insuficiente: qFanReal > m.qFan * 1.25,
      noCabe: extX > g.largo + 0.01 || extZ > g.ancho + 0.01 || A > H + 0.01,
      limitada: false,
      manual: true,
      throwK: m.throwK,
    };
  }

  let n = clamp(Math.ceil(q / m.qFan), m.nMin, m.nMax);
  let D = m.D;
  const qFanInicial = q / n;
  if (qFanInicial < m.qFan * 0.5) D = m.D * 0.85;

  const maxL = Math.max(0.45, 0.85 * Math.max(g.largo, g.ancho));
  const maxP = Math.max(0.35, 0.80 * Math.min(g.largo, g.ancho));
  const maxA = Math.max(0.30, H * (tipo === "piso" ? 0.62 : 0.50));

  while (n > m.nMin && m.dims(n, D).L > maxL) n--;

  let dims = m.dims(n, D);
  const f = Math.min(1, maxL / dims.L, maxP / dims.P, maxA / dims.A);
  const limitada = f < 0.999;
  if (limitada) {
    D *= f;
    dims = m.dims(n, D);
  }

  const qFanReal = q / n;
  return {
    tipo,
    etiqueta: m.etiqueta,
    corto: m.corto,
    nFans: n,
    D,
    L: dims.L, A: dims.A, P: dims.P,
    qUnidad: q,
    qFanReal,
    insuficiente: qFanReal > m.qFan * 1.25,
    noCabe: false,
    limitada,
    manual: false,
    throwK: m.throwK,
  };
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

/**
 * Ubicación del equipo en el mundo (plano XZ, Z = Y del minimapa).
 * yaw: rotación en Y; el frente local es +Z.
 * bottomY: altura de la base del equipo.
 */
function ubicarEquipo(eq, pos, g, H) {
  const cen = { x: g.centroide[0], y: g.centroide[1] };
  let x = pos.x, z = pos.y, yaw = 0, pared = -1;

  if (eq.tipo === "pared") {
    const pw = paredMasCercana(pos, g.puntos, cen);
    if (pw) {
      pared = pw.lado;
      x = pw.px + pw.nx * (eq.P / 2 + 0.02);
      z = pw.pz + pw.nz * (eq.P / 2 + 0.02);
      yaw = Math.atan2(pw.nx, pw.nz);
    }
    const bottomY = clamp(H - 0.25 - eq.A, 0.15, Math.max(0.15, H - eq.A - 0.04));
    return { x, z, yaw, bottomY, pared };
  }

  // El largo del equipo se alinea con el eje más largo del cuarto y la
  // descarga (frente +Z) mira hacia el interior/centro.
  if (eq.tipo === "biflujo") {
    yaw = g.largo >= g.ancho ? 0 : Math.PI / 2;
  } else if (g.largo >= g.ancho) {
    yaw = cen.y >= z ? 0 : Math.PI;
  } else {
    yaw = cen.x >= x ? Math.PI / 2 : -Math.PI / 2;
  }

  const bottomY = eq.tipo === "piso" ? 0.28 : Math.max(0.05, H - 0.14 - eq.A);
  return { x, z, yaw, bottomY, pared };
}

/**
 * Decide qué equipos van en la planta y cómo se ubican/orientan.
 * Todos los equipos pedidos se incluyen (marcados con `fuera` si caen fuera
 * del polígono) para poder arrastrarlos en el minimapa; el cálculo y el 3D
 * ignoran los que están fuera. El de piso es único y va centrado.
 */
function planEquipos(g, H, caudalTotal, tipo, nPedidos, real) {
  const unidades = [];
  const cen = { x: g.centroide[0], y: g.centroide[1] };
  const qTotal = Math.max(0, caudalTotal || 0);

  if (tipo === "piso") {
    const eq = dimensionarEquipo("piso", qTotal, g, H, real);
    const u = ubicarEquipo(eq, cen, g, H);
    u.yaw = g.largo >= g.ancho ? 0 : Math.PI / 2;
    unidades.push({ ...u, eq, indice: 0, fuera: false });
    return unidades;
  }

  const dentro = [];
  for (let i = 0; i < nPedidos; i++) {
    const p = estado.difusores[i];
    dentro.push({ p, i, ok: puntoDentroPoligono(p.x, p.y, g.puntos) });
  }
  const validos = dentro.filter((d) => d.ok).length;
  const n = Math.max(1, validos);
  for (const { p, i, ok } of dentro) {
    const eq = dimensionarEquipo(tipo, qTotal / n, g, H, real);
    const u = ubicarEquipo(eq, p, g, H);
    unidades.push({ ...u, eq, indice: i, fuera: !ok });
  }
  return unidades;
}

/** Plan de equipos usando el caudal de aire que exige la carga térmica actual. */
function equiposPlanta(g, H) {
  const carga = calcularCarga(g, H);
  const tipo = document.getElementById("tipoDifusor")?.value || "bajoperfil";
  const nPedidos = clamp(Math.round(num("numDifusores", 1, 1, 4)), 1, 4);
  return planEquipos(g, H, carga.caudal_m3_h, tipo, nPedidos, medidasRealesEquipo());
}

/* ============================================================
   MODELOS 3D (Three.js r128)
   ============================================================ */

function crearMaterialesEquipo() {
  return {
    acero: new THREE.MeshStandardMaterial({ color: 0xc3ccd8, metalness: 0.55, roughness: 0.38 }),
    aceroClaro: new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.6, roughness: 0.32 }),
    aceroOscuro: new THREE.MeshStandardMaterial({ color: 0x7b8798, metalness: 0.5, roughness: 0.45 }),
    panel: new THREE.MeshStandardMaterial({ color: 0xdfe6ef, metalness: 0.5, roughness: 0.35, side: THREE.DoubleSide }),
    oscuro: new THREE.MeshBasicMaterial({ color: 0x0b1120 }),
    aspa: new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.25, roughness: 0.6 }),
    aluminio: new THREE.MeshStandardMaterial({ color: 0xb8c4d4, metalness: 0.75, roughness: 0.3 }),
    cobre: new THREE.MeshStandardMaterial({ color: 0xc2703a, metalness: 0.85, roughness: 0.35 }),
    flujo: new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.10, depthWrite: false, side: THREE.DoubleSide }),
  };
}

function malla(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

function agregarVentilador(parent, x, y, z, D, dir, mats) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (dir < 0) g.rotation.y = Math.PI;

  // embocadura
  const collar = malla(new THREE.CylinderGeometry(D * 0.5, D * 0.5, 0.06, 24, 1, true), mats.panel, 0, 0, -0.01);
  collar.rotation.x = Math.PI / 2;
  g.add(collar);

  // hueco oscuro
  g.add(malla(new THREE.CircleGeometry(D * 0.47, 24), mats.oscuro, 0, 0, -0.024));

  // 5 aspas
  const R = D * 0.30;
  for (let k = 0; k < 5; k++) {
    const ang = (k * Math.PI * 2) / 5 + 0.3;
    const aspa = malla(new THREE.BoxGeometry(D * 0.30, D * 0.10, 0.008), mats.aspa,
      Math.cos(ang) * R, Math.sin(ang) * R, -0.004);
    aspa.rotation.z = ang;
    g.add(aspa);
  }
  const buje = malla(new THREE.CylinderGeometry(D * 0.10, D * 0.10, 0.035, 16), mats.aspa, 0, 0, 0);
  buje.rotation.x = Math.PI / 2;
  g.add(buje);

  // defensa: anillos + barras
  [0.48, 0.36, 0.24].forEach((r) => {
    g.add(malla(new THREE.TorusGeometry(D * r, D * 0.012, 6, 28), mats.aceroClaro, 0, 0, 0.03));
  });
  for (let r = 0; r < 2; r++) {
    const barra = malla(new THREE.BoxGeometry(D * 0.96, D * 0.018, 0.008), mats.aceroClaro, 0, 0, 0.032);
    barra.rotation.z = (r * Math.PI) / 2;
    g.add(barra);
  }
  parent.add(g);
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

  // Frentes (uno o dos según tipo)
  const frentes = esBiflujo
    ? [{ z: P * 0.40, dir: 1 }, { z: -P * 0.40, dir: -1 }]
    : [{ z: P * 0.40, dir: 1 }];

  frentes.forEach((f) => {
    const placa = malla(new THREE.BoxGeometry(L * 0.99, A * 0.94, 0.025), mats.aceroClaro, 0, A * 0.48, f.z);
    G.add(placa);
    for (let k = 0; k < nFans; k++) {
      const xk = -L / 2 + (L * (k + 0.5)) / nFans;
      const zf = f.z + f.dir * 0.025;
      agregarVentilador(G, xk, A * 0.50, zf, D, f.dir, mats);
      if (mostrarFlujo) agregarConoFlujo(G, xk, A * 0.50, zf, D, f.dir, mats);
    }
  });

  // Serpentín (aletas) en la parte superior
  const coilZ = esBiflujo ? 0 : -P * 0.22;
  G.add(malla(new THREE.BoxGeometry(L * 0.80, 0.035, P * 0.30), mats.aluminio, 0, A + 0.03, coilZ));
  for (let i = 0; i < 5; i++) {
    const zf = coilZ - P * 0.10 + (i * P * 0.05);
    G.add(malla(new THREE.BoxGeometry(L * 0.80, 0.006, 0.012), mats.aceroOscuro, 0, A + 0.052, zf));
  }

  // Bandeja de condensados
  G.add(malla(new THREE.BoxGeometry(L * 0.94, 0.03, P * 0.55), mats.aceroOscuro, 0, -0.015, esBiflujo ? 0 : -P * 0.14));

  if (esTecho) {
    // Varillas de suspensión al techo (separación 0.12 m)
    const y0 = A + 0.02, y1 = A + 0.14;
    [[-(L / 2 - 0.06), -(P / 2 - 0.10)], [L / 2 - 0.06, -(P / 2 - 0.10)],
     [-(L / 2 - 0.06), P / 2 - 0.10], [L / 2 - 0.06, P / 2 - 0.10]].forEach(([rx, rz]) => {
      G.add(malla(new THREE.CylinderGeometry(0.011, 0.011, y1 - y0, 8), mats.aceroOscuro, rx, (y0 + y1) / 2, rz));
    });
    // Bajante de drenaje
    G.add(malla(new THREE.CylinderGeometry(0.016, 0.016, 0.10, 10), mats.aceroOscuro, L * 0.30, -0.07, -P * 0.20));
  }

  if (esPiso) {
    // Patas / rieles
    [-0.32, 0.32].forEach((fz) => {
      G.add(malla(new THREE.BoxGeometry(L * 0.92, 0.08, 0.07), mats.aceroOscuro, 0, -0.04, fz * P));
    });
    G.add(malla(new THREE.CylinderGeometry(0.018, 0.018, 0.28, 10), mats.aceroOscuro, L * 0.30, -0.14, -P * 0.28));
  }

  if (esPared) {
    // Placa de fijación contra el muro
    G.add(malla(new THREE.BoxGeometry(L * 0.94, A * 0.80, 0.02), mats.aceroOscuro, 0, A * 0.50, -P / 2 + 0.01));
    // Bajante de drenaje
    G.add(malla(new THREE.CylinderGeometry(0.016, 0.016, 0.34, 10), mats.aceroOscuro, L * 0.30, -0.20, -P * 0.18));
    // Conexiones al muro
    [0.55, 0.75].forEach((fy) => {
      const tubo = malla(new THREE.CylinderGeometry(0.013, 0.013, 0.14, 10), mats.cobre, L * 0.30, A * fy, -P * 0.38);
      tubo.rotation.x = Math.PI / 2;
      G.add(tubo);
    });
  }

  // Conexiones de refrigerante por el lateral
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
  const yBase = A - alto; // el tambor cuelga desde el techo local

  for (let k = 0; k < nFans; k++) {
    const x0 = -L / 2 + (L * (k + 0.5)) / nFans;

    // Tambor
    G.add(malla(new THREE.CylinderGeometry(R, R, alto, 28), mats.acero, x0, yBase + alto / 2, 0));
    G.add(malla(new THREE.CylinderGeometry(R * 1.04, R * 1.04, 0.03, 28), mats.aceroClaro, x0, yBase + alto, 0));

    // Rejilla inferior con ventilador
    const fondo = malla(new THREE.CircleGeometry(R * 0.9, 28), mats.oscuro, x0, yBase + 0.002, 0);
    fondo.rotation.x = Math.PI / 2;
    G.add(fondo);
    for (let b = 0; b < 4; b++) {
      const ang = (b * Math.PI) / 4 + 0.2;
      const aspa = malla(new THREE.BoxGeometry(R * 1.5, 0.01, R * 0.26), mats.aspa, x0, yBase - 0.012, 0);
      aspa.rotation.y = ang;
      G.add(aspa);
    }
    const anillo = malla(new THREE.TorusGeometry(R * 0.92, 0.012, 6, 28), mats.aceroClaro, x0, yBase - 0.02, 0);
    anillo.rotation.x = Math.PI / 2;
    G.add(anillo);
    const cruz = malla(new THREE.BoxGeometry(R * 1.84, 0.012, 0.02), mats.aceroClaro, x0, yBase - 0.022, 0);
    G.add(cruz);

    // Boquilla orientable inclinada hacia abajo
    const boq = new THREE.Group();
    boq.position.set(x0, yBase + alto * 0.55, 0);
    boq.rotation.x = Math.PI / 2 + 0.6; // +Y local → adelante y 34° hacia abajo
    const Ln = alto * 0.95;
    const tubo = malla(new THREE.CylinderGeometry(R * 0.42, R * 0.52, Ln, 20, 1, true), mats.panel, 0, Ln / 2, 0);
    boq.add(tubo);
    const brida = malla(new THREE.TorusGeometry(R * 0.52, 0.018, 8, 24), mats.aceroOscuro, 0, 0.02, 0);
    brida.rotation.x = Math.PI / 2;
    boq.add(brida);
    const collar = malla(new THREE.TorusGeometry(R * 0.47, 0.016, 8, 24), mats.aceroClaro, 0, Ln * 0.55, 0);
    collar.rotation.x = Math.PI / 2;
    boq.add(collar);
    const salida = malla(new THREE.CircleGeometry(R * 0.42, 20), mats.oscuro, 0, Ln * 0.985, 0);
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
