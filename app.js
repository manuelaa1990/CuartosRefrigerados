// ============================================
//  CONSTANTES
// ============================================
const RHO_AIRE = 1.2;
const CP_AIRE = 1.005;
const H_LV = 2501;
const CALOR_PERSONA = 270;
const CFM_A_W = 0.33;

// ============================================
//  TERMODINÁMICA
// ============================================
function psat(T) {
  return 0.61078 * Math.exp((17.27 * T) / (T + 237.3));
}
function humedadAbs(T, HR) {
  const P = 101.325;
  const pv = (HR / 100) * psat(T);
  return (0.62198 * pv) / (P - pv);
}

// ============================================
//  GEOMETRÍA EN PLANTA CON CATETO RECTO
// ============================================
// Eje X = largo L (de -L/2 a +L/2)
// Eje Z = ancho  (A para tramo A, B para tramo B)
//
// Si A == B: rectángulo.
// Si A != B: dos tramos longitudinales unidos por un CATETO RECTO
//            que recorre todo el largo L.
//
//   z
//   ▲
//   │      ┌────────────┐  z = +A/2
//   │      │   Tramo A  │
//   │      │  (ancho A) │
//   │  ────┼────────────┼──  z = 0  (línea de unión / cateto recto)
//   │      │   Tramo B  │
//   │      │  (ancho B) │
//   │      └────────────┘  z = -B/2
//   └────────────────────────► x
//          -L/2       +L/2
//
// El "cateto recto" es la arista longitudinal que une ambos tramos
// a lo largo de toda la dimensión L.
function getPoligonoPlanta(L, anchoA, anchoB) {
  const eps = 1e-4;
  const A = anchoA;
  const B = anchoB;
  const maxW = Math.max(A, B);

  if (Math.abs(A - B) < eps) {
    // Rectángulo simple
    const W = A;
    return {
      esL: false,
      W,
      // Vértices centrados en (0,0)
      vertices: [
        [-L / 2, -W / 2],
        [ L / 2, -W / 2],
        [ L / 2,  W / 2],
        [-L / 2,  W / 2],
      ],
      // Línea de unión (cateto recto): a lo largo de L, en z = 0
      lineaUnion: null,
    };
  }

  // Dos tramos longitudinales con el MISMO largo L
  // Tramo A: z de 0 a +A (o centrado)
  // Tramo B: z de -B a 0
  // Se centran globalmente restando el offset Z
  const totalZ = A + B;
  const zMin = -totalZ / 2;
  const zMedio = zMin + B;   // línea de unión
  const zMax = zMin + totalZ;

  // Polígono en orden antihorario:
  // esquina inf-izq → inf-der → sube por B hasta zMedio → baja escalón
  // → sigue por A hasta zMax → esquina sup-izq → cierra
  // PERO con cateto recto: la unión es una línea recta longitudinal,
  // no hay escalón en X.  Ambas mitades comparten el mismo rango X.
  //
  //   (-L/2, zMax) ───────── (L/2, zMax)
  //        │                       │
  //        │     Tramo A (A)       │
  //        │                       │
  //   (-L/2, zMedio) ──────── (L/2, zMedio)  ← cateto recto (unión)
  //        │                       │
  //        │     Tramo B (B)       │
  //        │                       │
  //   (-L/2, zMin) ───────── (L/2, zMin)
  //
  // Para que sea UN solo polígono sin auto-intersección, el contorno
  // exterior es simplemente el rectángulo que envuelve ambos tramos
  // SOLO si A == B.  Con A != B tenemos un rectángulo exterior
  // de largo L y ancho max(A,B) MENOS un rectángulo recortado.
  //
  // Solución: representamos la planta como la UNIÓN de dos rectángulos
  // (Tramo A y Tramo B).  Para el contorno 3D extruimos ambos y los
  // unimos visualmente.  El área/perímetro se calculan analíticamente.

  // Rectángulo Tramo A (largo L, ancho A) — parte superior
  const rectA = {
    x0: -L / 2, x1: L / 2,
    z0: zMedio, z1: zMax,
  };
  // Rectángulo Tramo B (largo L, ancho B) — parte inferior
  const rectB = {
    x0: -L / 2, x1: L / 2,
    z0: zMin, z1: zMedio,
  };

  // Perímetro exterior real:
  //  2 * L (dos lados largos, arriba y abajo)
  // + A (lado corto tramo A)
  // + B (lado corto tramo B)
  // + 2 * (diferencia |A-B|) por los dos escalones en los extremos X
  const perimetro = 2 * L + A + B + 2 * Math.abs(A - B);

  // Área total
  const area = L * A + L * B;

  return {
    esL: true,
    W: maxW,
    rectA,
    rectB,
    zMedio,
    zMin,
    zMax,
    perimetro,
    area,
    // Vértices del contorno exterior (para etiquetas y difusor)
    vertices: [
      [-L / 2, zMin],
      [ L / 2, zMin],
      [ L / 2, zMedio],
      [ L / 2, zMax],
      [-L / 2, zMax],
      [-L / 2, zMedio],
    ],
  };
}

function areaPerimetroPoligono(vertices) {
  let area = 0, perimetro = 0;
  const n = vertices.length;
  for (let i = 0; i < n; i++) {
    const [x1, z1] = vertices[i];
    const [x2, z2] = vertices[(i + 1) % n];
    area += x1 * z2 - x2 * z1;
    perimetro += Math.hypot(x2 - x1, z2 - z1);
  }
  return { area: Math.abs(area) / 2, perimetro };
}

// ============================================
//  ESCENA 3D
// ============================================
let scene, camera, renderer, controls;
let cuartoGroup = null;
let autoRotate = true;

function init3D() {
  const container = document.getElementById("canvas3d");
  scene = new THREE.Scene();
  scene.background = null;

  const w = container.clientWidth || 800;
  const h = container.clientHeight || 600;

  camera = new THREE.PerspectiveCamera(50, w / h, 0.1, 1000);
  camera.position.set(8, 6, 10);

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setSize(w, h);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 3;
  controls.maxDistance = 40;
  controls.maxPolarAngle = Math.PI / 2 + 0.15;
  controls.autoRotate = autoRotate;
  controls.autoRotateSpeed = 1.2;

  scene.add(new THREE.AmbientLight(0xffffff, 0.55));

  const dir = new THREE.DirectionalLight(0xffffff, 0.9);
  dir.position.set(10, 15, 8);
  dir.castShadow = true;
  dir.shadow.mapSize.width = 1024;
  dir.shadow.mapSize.height = 1024;
  dir.shadow.camera.left = -25;
  dir.shadow.camera.right = 25;
  dir.shadow.camera.top = 25;
  dir.shadow.camera.bottom = -25;
  scene.add(dir);

  const rim = new THREE.DirectionalLight(0x38bdf8, 0.5);
  rim.position.set(-8, 5, -8);
  scene.add(rim);

  const grid = new THREE.GridHelper(50, 50, 0x334155, 0x1e293b);
  grid.position.y = -0.01;
  scene.add(grid);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(50, 50),
    new THREE.MeshStandardMaterial({
      color: 0x0f172a, roughness: 0.9, metalness: 0.1,
      transparent: true, opacity: 0.6,
    })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  window.addEventListener("resize", onResize);
  window.addEventListener("keydown", (e) => {
    if (e.key.toLowerCase() === "r") {
      autoRotate = !autoRotate;
      controls.autoRotate = autoRotate;
    }
  });

  animate();
  construirCuarto(5, 4, 3, 2.5);
  calcular();
}

function onResize() {
  const container = document.getElementById("canvas3d");
  const w = container.clientWidth;
  const h = container.clientHeight;
  if (!w || !h) return;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

function animate() {
  requestAnimationFrame(animate);
  if (controls) controls.update();
  renderer.render(scene, camera);
}

// ============================================
//  CONSTRUIR CUARTO 3D (dos tramos con cateto recto)
// ============================================
function construirCuarto(L, anchoA, anchoB, H) {
  if (cuartoGroup) {
    scene.remove(cuartoGroup);
    cuartoGroup.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
        else obj.material.dispose();
      }
    });
  }

  cuartoGroup = new THREE.Group();
  const geo = getPoligonoPlanta(L, anchoA, anchoB);

  const paredesMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    roughness: 0.15,
    metalness: 0.2,
    transmission: 0.55,
    transparent: true,
    opacity: 0.28,
    thickness: 0.5,
    side: THREE.DoubleSide,
    clearcoat: 1,
    clearcoatRoughness: 0.1,
  });

  const pisoMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.85,
    metalness: 0.25,
    side: THREE.DoubleSide,
  });

  const techoMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    roughness: 0.4,
    metalness: 0.4,
    transparent: true,
    opacity: 0.35,
    side: THREE.DoubleSide,
  });

  const edgesMat = new THREE.LineBasicMaterial({ color: 0x38bdf8 });

  // Función para construir un tramo rectangular con paredes y aristas
  function agregarTramo(x0, x1, z0, z1, y0, y1, conTecho = true) {
    const w = x1 - x0;
    const d = z1 - z0;
    const h = y1 - y0;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const cy = (y0 + y1) / 2;

    // Piso (si y0 es base)
    if (y0 === 0) {
      const piso = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.04, d),
        pisoMat
      );
      piso.position.set(cx, 0.02, cz);
      piso.receiveShadow = true;
      cuartoGroup.add(piso);
    }

    // Techo
    if (conTecho) {
      const techo = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.04, d),
        techoMat
      );
      techo.position.set(cx, y1, cz);
      cuartoGroup.add(techo);
    }

    // Paredes (4 caras) — usamos BoxGeometry completo con material transparente
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      paredesMat
    );
    box.position.set(cx, cy, cz);
    box.castShadow = true;
    box.receiveShadow = true;
    cuartoGroup.add(box);

    // Aristas
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)),
      edgesMat
    );
    edges.position.set(cx, cy, cz);
    cuartoGroup.add(edges);
  }

  if (!geo.esL) {
    // Rectángulo simple
    const W = geo.W;
    agregarTramo(-L / 2, L / 2, -W / 2, W / 2, 0, H);
  } else {
    // Dos tramos longitudinales con cateto recto
    const { rectA, rectB } = geo;
    agregarTramo(rectA.x0, rectA.x1, rectA.z0, rectA.z1, 0, H);
    agregarTramo(rectB.x0, rectB.x1, rectB.z0, rectB.z1, 0, H);
  }

  // Puerta (en el tramo B, pared izquierda)
  const minAncho = Math.min(anchoA, anchoB);
  const puertaW = Math.min(1.0, minAncho * 0.4);
  const puertaH = Math.min(H * 0.75, 2.0);
  const puerta = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, puertaH, puertaW),
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b, roughness: 0.3, metalness: 0.7,
      emissive: 0x451a03, emissiveIntensity: 0.3,
    })
  );
  puerta.position.set(-L / 2 - 0.04, puertaH / 2, geo.esL ? (geo.rectB.z0 + geo.rectB.z1) / 2 : 0);
  cuartoGroup.add(puerta);

  // Partículas de frío (dentro del volumen)
  cuartoGroup.add(crearParticulasFrio(L, anchoA, anchoB, H));

  // Etiquetas de dimensiones
  agregarEtiquetasDimensiones(L, anchoA, anchoB, H, geo);

  scene.add(cuartoGroup);

  // Ajustar cámara
  const maxW = Math.max(anchoA, anchoB);
  const size = Math.max(L, maxW, H);
  const dist = size * 2.2;
  camera.position.set(dist, dist * 0.7, dist);
  controls.target.set(0, H / 2, 0);
  controls.update();
  controls.maxDistance = size * 6;
  controls.minDistance = size * 0.8;

  // Badges y tags
  document.getElementById("shapeBadge").textContent =
    geo.esL ? "Ancho asimétrico (cateto recto) ⬛" : "Rectangular ⬛";

  document.getElementById("tagL").textContent = `L: ${L.toFixed(1)} m`;
  document.getElementById("tagWA").textContent = `A: ${anchoA.toFixed(1)} m`;
  document.getElementById("tagWB").textContent = `B: ${anchoB.toFixed(1)} m`;
  document.getElementById("tagH").textContent = `H: ${H.toFixed(1)} m`;

  // Dibujar difusor
  dibujarDifusor(L, anchoA, anchoB, H, geo);
}

// ============================================
//  DIFUSOR 3D (redibujado limpio, centrado en el volumen real)
// ============================================
function dibujarDifusor(L, anchoA, anchoB, H, geo) {
  // Eliminar difusor anterior
  const old = cuartoGroup.getObjectByName("difusorGroup");
  if (old) {
    cuartoGroup.remove(old);
    old.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach(m => m.dispose());
        else o.material.dispose();
      }
    });
  }

  const difData = calcularCaudalYDifusores();
  const numDif = Math.max(1, difData.numDif);
  const tipoSel = document.getElementById("tipoDifusor").value;

  const grupo = new THREE.Group();
  grupo.name = "difusorGroup";

  // Geometría del difusor
  let difusorGeo;
  if (tipoSel === "rejilla" || tipoSel === "panel") {
    difusorGeo = new THREE.BoxGeometry(0.6, 0.08, 0.6);
  } else if (tipoSel === "tobera") {
    difusorGeo = new THREE.CylinderGeometry(0.15, 0.2, 0.25, 16);
  } else {
    difusorGeo = new THREE.BoxGeometry(0.8, 0.1, 0.15);
  }

  const difusorMat = new THREE.MeshStandardMaterial({
    color: 0xa855f7,
    roughness: 0.35,
    metalness: 0.6,
    emissive: 0x4c1d95,
    emissiveIntensity: 0.4,
  });

  // Distribuir difusores dentro de cada tramo (proporcional al área)
  const posiciones = distribuirDifusoresEnVolumen(L, anchoA, anchoB, geo, numDif);

  posiciones.forEach(([x, z]) => {
    const dif = new THREE.Mesh(difusorGeo, difusorMat);
    dif.position.set(x, H - 0.15, z);
    dif.castShadow = true;
    grupo.add(dif);

    // Cono de flujo (visual)
    const flujo = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.32, 0.6, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8, transparent: true, opacity: 0.18,
        side: THREE.DoubleSide, depthWrite: false,
      })
    );
    flujo.position.set(x, H - 0.55, z);
    grupo.add(flujo);

    // 4 conos direccionales para rejilla/panel
    if (tipoSel === "rejilla" || tipoSel === "panel") {
      const dirs = [[0.4, 0, 0], [-0.4, 0, 0], [0, 0, 0.4], [0, 0, -0.4]];
      dirs.forEach(([dx, , dz]) => {
        const cono = new THREE.Mesh(
          new THREE.ConeGeometry(0.08, 0.32, 8),
          new THREE.MeshBasicMaterial({
            color: 0x38bdf8, transparent: true, opacity: 0.5, depthWrite: false,
          })
        );
        if (dx > 0) cono.rotation.z = -Math.PI / 2;
        else if (dx < 0) cono.rotation.z = Math.PI / 2;
        else if (dz > 0) cono.rotation.x = Math.PI / 2;
        else if (dz < 0) cono.rotation.x = -Math.PI / 2;
        cono.position.set(x + dx * 0.5, H - 0.15, z + dz * 0.5);
        grupo.add(cono);
      });
    }
  });

  cuartoGroup.add(grupo);

  const badge = document.getElementById("difusorBadge");
  badge.textContent = `🌀 ${numDif} × ${tipoSel}`;
}

function distribuirDifusoresEnVolumen(L, anchoA, anchoB, geo, n) {
  // Reparte n difusores entre los tramos (A y B) proporcionalmente al área
  const pos = [];

  if (!geo.esL) {
    // Rectángulo simple: grid uniforme
    const W = geo.W;
    const cols = Math.ceil(Math.sqrt(n));
    const rows = Math.ceil(n / cols);
    const dx = L / (cols + 1);
    const dz = W / (rows + 1);
    let count = 0;
    for (let i = 0; i < rows && count < n; i++) {
      for (let j = 0; j < cols && count < n; j++) {
        pos.push([-L / 2 + dx * (j + 1), -W / 2 + dz * (i + 1)]);
        count++;
      }
    }
    return pos;
  }

  // Dos tramos: repartir proporcionalmente
  const areaA = L * anchoA;
  const areaB = L * anchoB;
  const total = areaA + areaB;
  let nA = Math.round(n * areaA / total);
  let nB = n - nA;
  if (nA === 0 && n >= 1) { nA = 1; nB = Math.max(0, n - 1); }
  if (nB === 0 && n >= 2) { nB = 1; nA = Math.max(1, n - 1); }

  function gridEnRect(x0, x1, z0, z1, count) {
    if (count <= 0) return [];
    const w = x1 - x0;
    const d = z1 - z0;
    const cols = Math.max(1, Math.ceil(Math.sqrt(count)));
    const rows = Math.max(1, Math.ceil(count / cols));
    const dx = w / (cols + 1);
    const dz = d / (rows + 1);
    const out = [];
    let c = 0;
    for (let i = 0; i < rows && c < count; i++) {
      for (let j = 0; j < cols && c < count; j++) {
        out.push([x0 + dx * (j + 1), z0 + dz * (i + 1)]);
        c++;
      }
    }
    return out;
  }

  pos.push(...gridEnRect(geo.rectA.x0, geo.rectA.x1, geo.rectA.z0, geo.rectA.z1, nA));
  pos.push(...gridEnRect(geo.rectB.x0, geo.rectB.x1, geo.rectB.z0, geo.rectB.z1, nB));
  return pos;
}

// ============================================
//  CÁLCULO CAUDAL Y DIFUSORES
// ============================================
function calcularCaudalYDifusores() {
  const L = parseFloat(document.getElementById("largo").value) || 5;
  const A = parseFloat(document.getElementById("anchoA").value) || 4;
  const B = parseFloat(document.getElementById("anchoB").value) || 3;
  const H = parseFloat(document.getElementById("alto").value) || 2.5;
  const Tint = parseFloat(document.getElementById("tint").value);
  const Text = parseFloat(document.getElementById("text").value);
  const HR = parseFloat(document.getElementById("hr").value);
  const lambda = parseFloat(document.getElementById("aislamiento").value);
  const espesor_m = (parseFloat(document.getElementById("espesor").value) || 100) / 1000;
  const cpProd = parseFloat(document.getElementById("producto").value);
  const masa = parseFloat(document.getElementById("masa").value);
  const personas = parseFloat(document.getElementById("personas").value);
  const horasLuz = parseFloat(document.getElementById("luces").value);
  const potLuz = parseFloat(document.getElementById("potluz").value);
  const motores = parseFloat(document.getElementById("motores").value);
  const seg = (parseFloat(document.getElementById("seguridad").value) || 0) / 100;
  const deltaTaire = parseFloat(document.getElementById("deltaTaire").value) || 6;
  const velDif = parseFloat(document.getElementById("velDifusor").value) || 2.5;
  const numDifInput = parseInt(document.getElementById("numDifusores").value) || 0;

  const geo = getPoligonoPlanta(L, A, B);
  let area, perimetro;
  if (!geo.esL) {
    const W = geo.W;
    area = L * W;
    perimetro = 2 * (L + W);
  } else {
    area = geo.area;
    perimetro = geo.perimetro;
  }

  const volumen = area * H;
  const areaEnvolvente = 2 * area + perimetro * H;

  const U = lambda / espesor_m;
  const Q_paredes = U * areaEnvolvente * (Text - Tint);
  const caudal_kg_s = (volumen * 0.5 * RHO_AIRE) / 3600;
  const Q_inf_sens = caudal_kg_s * CP_AIRE * 1000 * (Text - Tint);
  const wExt = humedadAbs(Text, HR);
  const wInt = humedadAbs(Tint, 90);
  const Q_inf_lat = caudal_kg_s * (wExt - wInt) * H_LV * 1000;
  const Q_producto = (masa * cpProd * Math.max(0, 20 - Tint) * 1000) / (24 * 3600);
  const Q_personas = personas * CALOR_PERSONA;
  const Q_luces = (potLuz * horasLuz) / 24;
  const Q_motores = motores * CFM_A_W;

  const Q_total = Q_paredes + Q_inf_sens + Q_inf_lat + Q_producto +
                  Q_personas + Q_luces + Q_motores;
  const Q_seg = Q_total * (1 + seg);

  const caudal_m3_h = (Q_seg / (RHO_AIRE * CP_AIRE * 1000 * deltaTaire)) * 3600;
  const caudal_m3_s = caudal_m3_h / 3600;

  let numDif = numDifInput;
  if (numDif <= 0) {
    numDif = Math.max(1, Math.ceil(caudal_m3_h / 150));
  }

  const areaDescargaTotal = caudal_m3_s / velDif;
  const areaPorDifusor = areaDescargaTotal / numDif;
  const ladoDifusor = Math.sqrt(areaPorDifusor);
  const alcance = ladoDifusor * 20;

  return {
    Q_seg, caudal_m3_h, caudal_m3_s,
    numDif, areaDescargaTotal, areaPorDifusor,
    ladoDifusor, alcance, velDif, deltaTaire,
    tipo: document.getElementById("tipoDifusor").value,
    area, perimetro, volumen, areaEnvolvente,
    esL: geo.esL,
  };
}

// ============================================
//  ETIQUETAS 3D
// ============================================
function hacerSpriteTexto(texto, color = "#38bdf8") {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "rgba(11,17,32,0.85)";
  ctx.fillRect(0, 0, 256, 64);
  ctx.font = "bold 32px system-ui, sans-serif";
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(texto, 128, 32);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })
  );
  sprite.scale.set(1.6, 0.4, 1);
  return sprite;
}

function agregarEtiquetasDimensiones(L, A, B, H, geo) {
  const zMin = geo.esL ? geo.zMin : -geo.W / 2;
  const zMax = geo.esL ? geo.zMax : geo.W / 2;

  const sL = hacerSpriteTexto(`L = ${L.toFixed(1)} m`, "#38bdf8");
  sL.position.set(0, 0.35, zMin - 0.7);
  cuartoGroup.add(sL);

  const sA = hacerSpriteTexto(`A = ${A.toFixed(1)} m`, "#22c55e");
  if (geo.esL) {
    sA.position.set(-L / 2 - 0.7, 0.35, (geo.rectA.z0 + geo.rectA.z1) / 2);
  } else {
    sA.position.set(-L / 2 - 0.7, 0.35, 0);
  }
  cuartoGroup.add(sA);

  const sB = hacerSpriteTexto(`B = ${B.toFixed(1)} m`, "#a855f7");
  if (geo.esL) {
    sB.position.set(-L / 2 - 0.7, 0.35, (geo.rectB.z0 + geo.rectB.z1) / 2);
  } else {
    sB.position.set(L / 2 + 0.9, 0.35, 0);
  }
  cuartoGroup.add(sB);

  const sH = hacerSpriteTexto(`H = ${H.toFixed(1)} m`, "#f59e0b");
  sH.position.set(L / 2 + 0.8, H / 2, zMin - 0.5);
  cuartoGroup.add(sH);
}

function crearParticulasFrio(L, A, B, H) {
  const count = 130;
  const positions = new Float32Array(count * 3);
  const maxW = Math.max(A, B);

  for (let i = 0; i < count; i++) {
    positions[i * 3]     = (Math.random() - 0.5) * L * 0.9;
    positions[i * 3 + 1] = 0.2 + Math.random() * (H - 0.3);
    positions[i * 3 + 2] = (Math.random() - 0.5) * maxW * 0.9;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  return new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      color: 0x93c5fd, size: 0.06,
      transparent: true, opacity: 0.55, depthWrite: false,
    })
  );
}

// ============================================
//  CÁLCULO TÉRMICO + RENDER RESULTADOS
// ============================================
function calcular() {
  const L = parseFloat(document.getElementById("largo").value) || 5;
  const anchoA = parseFloat(document.getElementById("anchoA").value) || 4;
  const anchoB = parseFloat(document.getElementById("anchoB").value) || 3;
  const H = parseFloat(document.getElementById("alto").value) || 2.5;
  const Tint = parseFloat(document.getElementById("tint").value);
  const Text = parseFloat(document.getElementById("text").value);
  const HR = parseFloat(document.getElementById("hr").value);
  const lambda = parseFloat(document.getElementById("aislamiento").value);
  const espesor_m = (parseFloat(document.getElementById("espesor").value) || 100) / 1000;
  const cpProd = parseFloat(document.getElementById("producto").value);
  const masa = parseFloat(document.getElementById("masa").value);
  const personas = parseFloat(document.getElementById("personas").value);
  const horasLuz = parseFloat(document.getElementById("luces").value);
  const potLuz = parseFloat(document.getElementById("potluz").value);
  const motores = parseFloat(document.getElementById("motores").value);
  const seg = (parseFloat(document.getElementById("seguridad").value) || 0) / 100;

  const geo = getPoligonoPlanta(L, anchoA, anchoB);
  let area, perimetro;
  if (!geo.esL) {
    const W = geo.W;
    area = L * W;
    perimetro = 2 * (L + W);
  } else {
    area = geo.area;
    perimetro = geo.perimetro;
  }

  const volumen = area * H;
  const areaEnvolvente = 2 * area + perimetro * H;

  const U = lambda / espesor_m;
  const Q_paredes = U * areaEnvolvente * (Text - Tint);
  const caudal_kg_s = (volumen * 0.5 * RHO_AIRE) / 3600;
  const Q_inf_sens = caudal_kg_s * CP_AIRE * 1000 * (Text - Tint);
  const wExt = humedadAbs(Text, HR);
  const wInt = humedadAbs(Tint, 90);
  const Q_inf_lat = caudal_kg_s * (wExt - wInt) * H_LV * 1000;
  const Q_producto = (masa * cpProd * Math.max(0, 20 - Tint) * 1000) / (24 * 3600);
  const Q_personas = personas * CALOR_PERSONA;
  const Q_luces = (potLuz * horasLuz) / 24;
  const Q_motores = motores * CFM_A_W;

  const Q_sens = Q_paredes + Q_inf_sens + Q_producto + Q_personas + Q_luces + Q_motores;
  const Q_total = Q_sens + Q_inf_lat;
  const Q_seg = Q_total * (1 + seg);

  const kW = Q_seg / 1000;
  const BTU_h = Q_seg * 3.412;
  const TR = BTU_h / 12000;
  const kcal_h = Q_seg * 0.86;

  const deltaT = Text - Tint;
  let espesorRec;
  if (deltaT < 25) espesorRec = 75;
  else if (deltaT < 40) espesorRec = 100;
  else if (deltaT < 55) espesorRec = 125;
  else espesorRec = 150;

  const dif = calcularCaudalYDifusores();

  const velMin = 1.5, velMax = 3.5;
  let alertaVel = "";
  if (dif.velDif < velMin) alertaVel = "⚠️ Velocidad baja: riesgo de estratificación.";
  else if (dif.velDif > velMax) alertaVel = "⚠️ Velocidad alta: ruido y corrientes de aire.";

  const dimPerp = Math.min(L, Math.max(anchoA, anchoB));
  let alertaAlcance = "";
  if (dif.alcance > dimPerp * 1.2) alertaAlcance = "⚠️ Alcance excesivo: posible cortocircuito.";
  else if (dif.alcance < dimPerp * 0.3) alertaAlcance = "⚠️ Alcance corto: mala distribución.";

  const r = document.getElementById("resultados");
  r.innerHTML = `
    <h2>📊 Resultados</h2>

    <div class="section-title">Geometría</div>
    <div class="result-item"><span>Forma</span><span>${geo.esL ? "Ancho asimétrico (cateto recto)" : "Rectangular"}</span></div>
    <div class="result-item"><span>Área en planta</span><span>${area.toFixed(2)} m²</span></div>
    <div class="result-item"><span>Perímetro</span><span>${perimetro.toFixed(2)} m</span></div>
    <div class="result-item"><span>Volumen</span><span>${volumen.toFixed(2)} m³</span></div>
    <div class="result-item"><span>Superficie envolvente</span><span>${areaEnvolvente.toFixed(2)} m²</span></div>

    <div class="section-title">Cargas térmicas</div>
    <div class="result-item"><span>Transmisión paredes</span><span>${Q_paredes.toFixed(0)} W</span></div>
    <div class="result-item"><span>Infiltración sensible</span><span>${Q_inf_sens.toFixed(0)} W</span></div>
    <div class="result-item"><span>Infiltración latente</span><span>${Q_inf_lat.toFixed(0)} W</span></div>
    <div class="result-item"><span>Producto</span><span>${Q_producto.toFixed(0)} W</span></div>
    <div class="result-item"><span>Personas</span><span>${Q_personas.toFixed(0)} W</span></div>
    <div class="result-item"><span>Iluminación</span><span>${Q_luces.toFixed(0)} W</span></div>
    <div class="result-item"><span>Motores</span><span>${Q_motores.toFixed(0)} W</span></div>

    <div class="total">
      <div class="label">Carga total (+${(seg*100).toFixed(0)}% seguridad)</div>
      <div class="big">${Q_seg.toFixed(0)} W</div>
      <div class="sub">${kW.toFixed(2)} kW · ${BTU_h.toFixed(0)} BTU/h</div>
      <div class="sub">${TR.toFixed(2)} TR · ${kcal_h.toFixed(0)} kcal/h</div>
    </div>

    <div class="section-title">🌀 Difusor / Evaporador</div>
    <div class="result-item"><span>Tipo</span><span>${dif.tipo}</span></div>
    <div class="result-item"><span>Caudal de aire</span><span>${dif.caudal_m3_h.toFixed(0)} m³/h</span></div>
    <div class="result-item"><span>Nº difusores</span><span>${dif.numDif}</span></div>
    <div class="result-item"><span>Área descarga total</span><span>${dif.areaDescargaTotal.toFixed(3)} m²</span></div>
    <div class="result-item"><span>Área por difusor</span><span>${dif.areaPorDifusor.toFixed(3)} m²</span></div>
    <div class="result-item"><span>Lado equivalente</span><span>${(dif.ladoDifusor*100).toFixed(0)} cm</span></div>
    <div class="result-item"><span>Velocidad descarga</span><span>${dif.velDif.toFixed(1)} m/s</span></div>
    <div class="result-item"><span>Alcance (throw)</span><span>${dif.alcance.toFixed(1)} m</span></div>

    ${alertaVel ? `<p class="warn">${alertaVel}</p>` : ""}
    ${alertaAlcance ? `<p class="warn">${alertaAlcance}</p>` : ""}

    <div class="section-title">Recomendaciones</div>
    <div class="result-item"><span>Espesor rec.</span><span>${espesorRec} mm</span></div>
    <div class="result-item"><span>ΔT int-ext</span><span>${deltaT.toFixed(1)} K</span></div>
    <div class="result-item"><span>Vel. óptima</span><span>1.5 – 3.5 m/s</span></div>
    <div class="result-item"><span>Throw óptimo</span><span>0.3–1.2 × dim</span></div>

    <p class="warn">
      ⚠️ Cálculo orientativo. Verifica con software especializado (CoolPack, Bitzer, Danfoss) 
      y normativa local antes de comprar equipos.
    </p>
  `;

  const badge = document.getElementById("difusorBadge");
  badge.textContent = `🌀 ${dif.numDif} × ${dif.tipo} · ${dif.caudal_m3_h.toFixed(0)} m³/h`;
  badge.classList.remove("difusor-ok", "difusor-warn");
  if (dif.velDif >= velMin && dif.velDif <= velMax) badge.classList.add("difusor-ok");
  else badge.classList.add("difusor-warn");

  // Redibujar difusor en el volumen actual
  dibujarDifusor(L, anchoA, anchoB, H, geo);
}

// ============================================
//  EVENTOS
// ============================================
function bindInputs() {
  ["largo", "anchoA", "anchoB", "alto"].forEach(id => {
    document.getElementById(id).addEventListener("input", () => {
      const L = parseFloat(document.getElementById("largo").value) || 5;
      const A = parseFloat(document.getElementById("anchoA").value) || 4;
      const B = parseFloat(document.getElementById("anchoB").value) || 3;
      const H = parseFloat(document.getElementById("alto").value) || 2.5;
      construirCuarto(L, A, B, H);
      calcular();
    });
  });

  const otros = [
    "tint", "text", "hr", "aislamiento", "espesor", "producto",
    "masa", "personas", "luces", "potluz", "motores", "seguridad",
    "tipoDifusor", "velDifusor", "deltaTaire", "numDifusores",
  ];
  otros.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener("input", () => calcular());
  });

  document.getElementById("btnCalcular").addEventListener("click", () => {
    const L = parseFloat(document.getElementById("largo").value) || 5;
    const A = parseFloat(document.getElementById("anchoA").value) || 4;
    const B = parseFloat(document.getElementById("anchoB").value) || 3;
    const H = parseFloat(document.getElementById("alto").value) || 2.5;
    construirCuarto(L, A, B, H);
    calcular();
  });
}

// ============================================
//  INICIO
// ============================================
window.addEventListener("DOMContentLoaded", () => {
  init3D();
  bindInputs();
});
