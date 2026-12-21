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
//  GEOMETRÍA: TRAPECIO / CATETO INCLINADO RECTO
// ============================================
//  Vista en planta (X = largo, Z = ancho):
//
//        Z
//        ▲
//   +B/2 │  (izq: B)          (der: A)
//        │  ┌───────────────────────┐   ← cateto recto inclinado
//        │  │ \                    │
//        │  │   \                  │
//        │  │     \   CUARTO       │
//        │  │       \              │
//        │  │         \            │
//   -A/2 │  └───────────────────────┘
//        └────────────────────────────► X
//          -L/2                 +L/2
//
// En tu plano:
//   Izquierda: A = 3.30 m (más ancho)
//   Derecha:   B = 1.80 m (más angosto)
//   Largo L = 7.10 m
//
// La unión entre A y B es una RECTA INCLINADA (cateto).
// ============================================
function getPoligonoPlanta(L, anchoIzq, anchoDer) {
  const eps = 1e-4;
  const A = anchoIzq;
  const B = anchoDer;

  if (Math.abs(A - B) < eps) {
    // Rectángulo
    const W = A;
    return {
      esTrapecio: false,
      W,
      A, B,
      vertices: [
        [-L / 2, -W / 2],
        [ L / 2, -W / 2],
        [ L / 2,  W / 2],
        [-L / 2,  W / 2],
      ],
      area: L * W,
      perimetro: 2 * (L + W),
    };
  }

  // Trapecio: ambos lados tienen ancho centrado en z=0
  // Izquierda (x = -L/2): ancho A  → z de -A/2 a +A/2
  // Derecha   (x = +L/2): ancho B  → z de -B/2 a +B/2
  const p1 = [-L / 2, -A / 2]; // inf-izq
  const p2 = [ L / 2, -B / 2]; // inf-der
  const p3 = [ L / 2,  B / 2]; // sup-der
  const p4 = [-L / 2,  A / 2]; // sup-izq

  // Área exacta del trapecio
  const area = ((A + B) / 2) * L;

  // Perímetro: L + L + lados inclinados (arriba y abajo)
  const ladoSup = Math.hypot(L, (A - B) / 2);
  const ladoInf = Math.hypot(L, (A - B) / 2);
  const perimetro = L + L + ladoSup + ladoInf;

  return {
    esTrapecio: true,
    W: Math.max(A, B),
    A, B,
    vertices: [p1, p2, p3, p4],
    area,
    perimetro,
  };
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
  camera.position.set(9, 6, 11);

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
  controls.maxDistance = 45;
  controls.maxPolarAngle = Math.PI / 2 + 0.15;
  controls.autoRotate = autoRotate;
  controls.autoRotateSpeed = 1.0;

  scene.add(new THREE.AmbientLight(0xffffff, 0.55));

  const dir = new THREE.DirectionalLight(0xffffff, 0.95);
  dir.position.set(12, 18, 10);
  dir.castShadow = true;
  dir.shadow.mapSize.width = 1024;
  dir.shadow.mapSize.height = 1024;
  dir.shadow.camera.left = -30;
  dir.shadow.camera.right = 30;
  dir.shadow.camera.top = 30;
  dir.shadow.camera.bottom = -30;
  scene.add(dir);

  const rim = new THREE.DirectionalLight(0x38bdf8, 0.5);
  rim.position.set(-10, 6, -10);
  scene.add(rim);

  const grid = new THREE.GridHelper(60, 60, 0x334155, 0x1e293b);
  grid.position.y = -0.01;
  scene.add(grid);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60),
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
  construirCuarto(7.10, 3.30, 1.80, 2.10);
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
//  CONSTRUIR CUARTO 3D (trapecio extruido)
// ============================================
function construirCuarto(L, anchoIzq, anchoDer, H) {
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
  const geo = getPoligonoPlanta(L, anchoIzq, anchoDer);

  // Convertir vértices [x,z] a Shape en XY (Three.js: Shape XY, luego rotar a XZ)
  // Usamos z → y del shape; después al rotar -PI/2 en X, queda z correcto
  const shape = new THREE.Shape();
  geo.vertices.forEach(([x, z], i) => {
    if (i === 0) shape.moveTo(x, z);
    else shape.lineTo(x, z);
  });
  shape.closePath();

  // ---------- PISO ----------
  const piso = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshStandardMaterial({
      color: 0x1e293b, roughness: 0.85, metalness: 0.25,
      side: THREE.DoubleSide,
    })
  );
  piso.rotation.x = -Math.PI / 2;
  piso.position.y = 0.01;
  piso.receiveShadow = true;
  cuartoGroup.add(piso);

  // ---------- TECHO ----------
  const techo = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshStandardMaterial({
      color: 0x0ea5e9, roughness: 0.4, metalness: 0.4,
      transparent: true, opacity: 0.30, side: THREE.DoubleSide,
    })
  );
  techo.rotation.x = -Math.PI / 2;
  techo.position.y = H;
  cuartoGroup.add(techo);

  // ---------- PAREDES (extrusión del trapecio) ----------
  const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
    depth: H,
    bevelEnabled: false,
  });
  const paredes = new THREE.Mesh(
    extrudeGeo,
    new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      roughness: 0.15,
      metalness: 0.2,
      transmission: 0.55,
      transparent: true,
      opacity: 0.25,
      thickness: 0.5,
      side: THREE.DoubleSide,
      clearcoat: 1,
    })
  );
  paredes.rotation.x = -Math.PI / 2;
  paredes.castShadow = true;
  paredes.receiveShadow = true;
  cuartoGroup.add(paredes);

  // ---------- ARISTAS LIMPIAS (contorno + verticales) ----------
  agregarAristasLimpias(geo.vertices, H);

  // ---------- PUERTAS (en lados izquierdo y derecho, como el plano) ----------
  agregarPuertas(geo, H, L);

  // ---------- EVAPORADOR DE PISO CON 2 VENTILADORES ----------
  agregarEvaporadorPiso(L, anchoIzq, anchoDer, H);

  // ---------- FLECHAS DE FLUJO DE AIRE ----------
  agregarFlechasFlujo(L, anchoIzq, anchoDer, H);

  // ---------- Partículas de frío ----------
  cuartoGroup.add(crearParticulasFrio(L, anchoIzq, anchoDer, H));

  // ---------- Etiquetas 3D ----------
  agregarEtiquetasDimensiones(L, anchoIzq, anchoDer, H, geo);

  scene.add(cuartoGroup);

  // Ajustar cámara
  const maxW = Math.max(anchoIzq, anchoDer);
  const size = Math.max(L, maxW, H);
  const dist = size * 1.75;
  camera.position.set(dist * 0.75, dist * 0.75, dist);
  controls.target.set(0, H / 2, 0);
  controls.update();
  controls.maxDistance = size * 6;
  controls.minDistance = size * 0.8;

  // Badges y tags
  document.getElementById("shapeBadge").textContent =
    geo.esTrapecio ? "Trapecio (cateto recto)" : "Rectangular";

  document.getElementById("tagL").textContent = `L: ${L.toFixed(2)} m`;
  document.getElementById("tagWA").textContent = `A: ${anchoIzq.toFixed(2)} m`;
  document.getElementById("tagWB").textContent = `B: ${anchoDer.toFixed(2)} m`;
  document.getElementById("tagH").textContent = `H: ${H.toFixed(2)} m`;

  // Overlay central (como el plano)
  document.getElementById("ovArea").textContent = geo.area.toFixed(1);
  document.getElementById("ovVol").textContent = (geo.area * H).toFixed(1);
  document.getElementById("ovAlt").textContent = H.toFixed(2);
  const capUtil = Math.round(geo.area * H * 160); // ~160 kg/m³ útil aprox
  document.getElementById("ovCap").textContent = capUtil.toLocaleString("es");

  // Dibujar difusor extra (si tipo != piso)
  dibujarDifusorExtra(L, anchoIzq, anchoDer, H, geo);
}

// ============================================
//  ARISTAS LIMPIAS DEL PRISMA TRAPEZOIDAL
// ============================================
function agregarAristasLimpias(vertices, H) {
  const points = [];
  const n = vertices.length;
  // Base inferior y superior
  for (let i = 0; i < n; i++) {
    const [x1, z1] = vertices[i];
    const [x2, z2] = vertices[(i + 1) % n];
    // Base inferior (y=0)
    points.push(new THREE.Vector3(x1, 0.02, z1));
    points.push(new THREE.Vector3(x2, 0.02, z2));
    // Base superior (y=H)
    points.push(new THREE.Vector3(x1, H, z1));
    points.push(new THREE.Vector3(x2, H, z2));
    // Verticales
    points.push(new THREE.Vector3(x1, 0.02, z1));
    points.push(new THREE.Vector3(x1, H, z1));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(points);
  const mat = new THREE.LineBasicMaterial({ color: 0x38bdf8 });
  cuartoGroup.add(new THREE.LineSegments(geo, mat));
}

// ============================================
//  PUERTAS LATERALES (izquierda y derecha)
// ============================================
function agregarPuertas(geo, H, L) {
  const puertaMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.3,
    metalness: 0.7,
    emissive: 0x451a03,
    emissiveIntensity: 0.35,
  });

  // Izquierda (x = -L/2, ancho A)
  const pW1 = Math.min(1.1, geo.A * 0.4);
  const pH1 = Math.min(H * 0.78, 2.0);
  const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, pH1, pW1), puertaMat);
  p1.position.set(-L / 2 - 0.04, pH1 / 2, 0);
  cuartoGroup.add(p1);

  // Derecha (x = +L/2, ancho B)
  const pW2 = Math.min(1.1, geo.B * 0.4);
  const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, pH1, pW2), puertaMat);
  p2.position.set(L / 2 + 0.04, pH1 / 2, 0);
  cuartoGroup.add(p2);
}

// ============================================
//  EVAPORADOR DE PISO CON 2 VENTILADORES (como tu plano)
// ============================================
function agregarEvaporadorPiso(L, anchoIzq, anchoDer, H) {
  const grupoEvap = new THREE.Group();
  grupoEvap.name = "evaporadorPiso";

  // Colocar en el centro del piso (ligeramente hacia la derecha)
  const anchoMed = (anchoIzq + anchoDer) / 2;
  const evapW = Math.min(1.6, L * 0.25);
  const evapD = Math.min(0.7, anchoMed * 0.35);
  const evapH = 0.45;

  // Base / cuerpo del evaporador
  const cuerpo = new THREE.Mesh(
    new THREE.BoxGeometry(evapW, evapH, evapD),
    new THREE.MeshStandardMaterial({
      color: 0x1e40af, roughness: 0.35, metalness: 0.6,
      emissive: 0x1e3a8a, emissiveIntensity: 0.2,
    })
  );
  cuerpo.position.set(0, evapH / 2, 0);
  cuerpo.castShadow = true;
  grupoEvap.add(cuerpo);

  // Marco superior
  const marco = new THREE.Mesh(
    new THREE.BoxGeometry(evapW + 0.08, 0.05, evapD + 0.08),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8, roughness: 0.4, metalness: 0.7,
    })
  );
  marco.position.set(0, evapH + 0.025, 0);
  grupoEvap.add(marco);

  // 2 ventiladores (rejillas circulares)
  const radio = Math.min(evapD * 0.35, evapW * 0.18);
  const offsetX = evapW * 0.25;
  [-offsetX, offsetX].forEach((dx) => {
    // Anillo exterior
    const anillo = new THREE.Mesh(
      new THREE.TorusGeometry(radio, 0.025, 8, 24),
      new THREE.MeshStandardMaterial({
        color: 0x0ea5e9, emissive: 0x0284c7, emissiveIntensity: 0.6,
        roughness: 0.4, metalness: 0.6,
      })
    );
    anillo.rotation.x = Math.PI / 2;
    anillo.position.set(dx, evapH + 0.06, 0);
    grupoEvap.add(anillo);

    // Aspas (4 aspas simples)
    for (let i = 0; i < 4; i++) {
      const aspa = new THREE.Mesh(
        new THREE.BoxGeometry(radio * 1.6, 0.01, 0.06),
        new THREE.MeshStandardMaterial({
          color: 0x94a3b8, roughness: 0.3, metalness: 0.8,
        })
      );
      aspa.position.set(dx, evapH + 0.07, 0);
      aspa.rotation.y = (Math.PI / 4) * i;
      grupoEvap.add(aspa);
    }

    // Rejilla (líneas concéntricas)
    for (let r = radio * 0.35; r < radio; r += radio * 0.3) {
      const aro = new THREE.Mesh(
        new THREE.TorusGeometry(r, 0.008, 6, 20),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.6 })
      );
      aro.rotation.x = Math.PI / 2;
      aro.position.set(dx, evapH + 0.075, 0);
      grupoEvap.add(aro);
    }

    // Flechas de aire hacia arriba (conos)
    for (let k = -1; k <= 1; k++) {
      const cono = new THREE.Mesh(
        new THREE.ConeGeometry(0.05, 0.28, 8),
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8, transparent: true, opacity: 0.65,
        })
      );
      cono.position.set(dx + k * 0.18, evapH + 0.35, 0);
      grupoEvap.add(cono);
    }
  });

  grupoEvap.position.set(0, 0.02, 0);
  cuartoGroup.add(grupoEvap);
}

// ============================================
//  FLECHAS DE CIRCULACIÓN (flujo por paredes)
// ============================================
function agregarFlechasFlujo(L, anchoIzq, anchoDer, H) {
  const mat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8, transparent: true, opacity: 0.45,
  });

  // Flecha superior (a lo largo de la pared inclinada)
  const yTop = H * 0.85;
  const arrowLen = Math.min(1.2, L * 0.18);
  const dirX = L / 2 - arrowLen;

  const a1 = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.35, 8), mat);
  a1.position.set(dirX * 0.5, yTop, anchoDer * 0.25);
  a1.rotation.z = -Math.PI / 2;
  cuartoGroup.add(a1);

  const a2 = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.35, 8), mat);
  a2.position.set(dirX * 0.6, H * 0.4, anchoIzq * 0.3);
  a2.rotation.z = Math.PI / 2;
  cuartoGroup.add(a2);

  const a3 = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.35, 8), mat);
  a3.position.set(dirX * 0.7, H * 0.6, -anchoDer * 0.3);
  a3.rotation.z = -Math.PI / 2;
  cuartoGroup.add(a3);
}

// ============================================
//  DIFUSOR EXTRA (solo si el usuario elige otro tipo)
// ============================================
function dibujarDifusorExtra(L, anchoIzq, anchoDer, H, geo) {
  const tipoSel = document.getElementById("tipoDifusor").value;
  if (tipoSel === "rejilla") return; // ya se dibujó el evaporador de piso

  const old = cuartoGroup.getObjectByName("difusorExtra");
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
  const grupo = new THREE.Group();
  grupo.name = "difusorExtra";

  let difusorGeo;
  if (tipoSel === "tobera") {
    difusorGeo = new THREE.CylinderGeometry(0.15, 0.2, 0.25, 16);
  } else if (tipoSel === "lineal") {
    difusorGeo = new THREE.BoxGeometry(0.8, 0.1, 0.15);
  } else {
    difusorGeo = new THREE.BoxGeometry(0.5, 0.08, 0.5);
  }

  const difusorMat = new THREE.MeshStandardMaterial({
    color: 0xa855f7, roughness: 0.35, metalness: 0.6,
    emissive: 0x4c1d95, emissiveIntensity: 0.4,
  });

  const anchoMed = (anchoIzq + anchoDer) / 2;
  const cols = Math.ceil(Math.sqrt(numDif));
  const rows = Math.ceil(numDif / cols);
  const stepX = (L * 0.7) / (cols + 1);
  const stepZ = (anchoMed * 0.7) / (rows + 1);

  let count = 0;
  for (let i = 0; i < rows && count < numDif; i++) {
    for (let j = 0; j < cols && count < numDif; j++) {
      const x = -L * 0.35 + stepX * (j + 1);
      const z = -anchoMed * 0.35 + stepZ * (i + 1);
      const dif = new THREE.Mesh(difusorGeo, difusorMat);
      dif.position.set(x, H - 0.15, z);
      grupo.add(dif);

      // Flujo visual hacia abajo
      const flujo = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.32, 0.6, 12, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8, transparent: true, opacity: 0.18,
          side: THREE.DoubleSide, depthWrite: false,
        })
      );
      flujo.position.set(x, H - 0.55, z);
      grupo.add(flujo);
      count++;
    }
  }
  cuartoGroup.add(grupo);
}

// ============================================
//  CÁLCULO CAUDAL Y DIFUSORES
// ============================================
function calcularCaudalYDifusores() {
  const L = parseFloat(document.getElementById("largo").value) || 7.10;
  const A = parseFloat(document.getElementById("anchoA").value) || 3.30;
  const B = parseFloat(document.getElementById("anchoB").value) || 1.80;
  const H = parseFloat(document.getElementById("alto").value) || 2.10;
  const Tint = parseFloat(document.getElementById("tint").value);
  const Text = parseFloat(document.getElementById("text").value);
  const HR = parseFloat(document.getElementById("hr").value);
  const lambda = parseFloat(document.getElementById("aislamiento").value);
  const espesor_m = (parseFloat(document.getElementById("espesor").value) || 150) / 1000;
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
  const { area, perimetro } = geo;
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
    esTrapecio: geo.esTrapecio,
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
  // L (eje X) → etiqueta en el centro del lado inferior
  const zMin = -Math.max(A, B) / 2;
  const sL = hacerSpriteTexto(`L = ${L.toFixed(2)} m`, "#38bdf8");
  sL.position.set(0, 0.35, zMin - 0.7);
  cuartoGroup.add(sL);

  // A (ancho izquierdo) → etiqueta en x = -L/2
  const sA = hacerSpriteTexto(`A = ${A.toFixed(2)} m`, "#22c55e");
  sA.position.set(-L / 2 - 0.9, 0.35, 0);
  cuartoGroup.add(sA);

  // B (ancho derecho) → etiqueta en x = +L/2
  const sB = hacerSpriteTexto(`B = ${B.toFixed(2)} m`, "#a855f7");
  sB.position.set(L / 2 + 0.9, 0.35, 0);
  cuartoGroup.add(sB);

  // H (alto) → etiqueta en esquina frontal derecha
  const sH = hacerSpriteTexto(`H = ${H.toFixed(2)} m`, "#f59e0b");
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
    positions[i * 3 + 2] = (Math.random() - 0.5) * maxW * 0.85;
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
  const L = parseFloat(document.getElementById("largo").value) || 7.10;
  const anchoIzq = parseFloat(document.getElementById("anchoA").value) || 3.30;
  const anchoDer = parseFloat(document.getElementById("anchoB").value) || 1.80;
  const H = parseFloat(document.getElementById("alto").value) || 2.10;
  const Tint = parseFloat(document.getElementById("tint").value);
  const Text = parseFloat(document.getElementById("text").value);
  const HR = parseFloat(document.getElementById("hr").value);
  const lambda = parseFloat(document.getElementById("aislamiento").value);
  const espesor_m = (parseFloat(document.getElementById("espesor").value) || 150) / 1000;
  const cpProd = parseFloat(document.getElementById("producto").value);
  const masa = parseFloat(document.getElementById("masa").value);
  const personas = parseFloat(document.getElementById("personas").value);
  const horasLuz = parseFloat(document.getElementById("luces").value);
  const potLuz = parseFloat(document.getElementById("potluz").value);
  const motores = parseFloat(document.getElementById("motores").value);
  const seg = (parseFloat(document.getElementById("seguridad").value) || 0) / 100;

  const geo = getPoligonoPlanta(L, anchoIzq, anchoDer);
  const { area, perimetro } = geo;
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

  const dimPerp = Math.min(L, Math.max(anchoIzq, anchoDer));
  let alertaAlcance = "";
  if (dif.alcance > dimPerp * 1.2) alertaAlcance = "⚠️ Alcance excesivo: posible cortocircuito.";
  else if (dif.alcance < dimPerp * 0.3) alertaAlcance = "⚠️ Alcance corto: mala distribución.";

  // Capacidad útil estimada (~160 kg/m³ útil)
  const capUtil = Math.round(area * H * 160);

  const r = document.getElementById("resultados");
  r.innerHTML = `
    <h2>📊 Resultados</h2>

    <div class="section-title">Geometría</div>
    <div class="result-item"><span>Forma</span><span>${geo.esTrapecio ? "Trapecio (cateto inclinado)" : "Rectangular"}</span></div>
    <div class="result-item"><span>Área en planta</span><span>${area.toFixed(1)} m²</span></div>
    <div class="result-item"><span>Perímetro</span><span>${perimetro.toFixed(2)} m</span></div>
    <div class="result-item"><span>Volumen</span><span>${volumen.toFixed(1)} m³</span></div>
    <div class="result-item"><span>Altura</span><span>${H.toFixed(2)} m</span></div>
    <div class="result-item"><span>Capacidad útil est.</span><span>${capUtil.toLocaleString("es")} kg</span></div>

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
}

// ============================================
//  EVENTOS
// ============================================
function bindInputs() {
  ["largo", "anchoA", "anchoB", "alto"].forEach(id => {
    document.getElementById(id).addEventListener("input", () => {
      const L = parseFloat(document.getElementById("largo").value) || 7.10;
      const A = parseFloat(document.getElementById("anchoA").value) || 3.30;
      const B = parseFloat(document.getElementById("anchoB").value) || 1.80;
      const H = parseFloat(document.getElementById("alto").value) || 2.10;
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
    el.addEventListener("input", () => {
      calcular();
      // Si cambia tipo difusor, redibujar
      if (id === "tipoDifusor") {
        const L = parseFloat(document.getElementById("largo").value) || 7.10;
        const A = parseFloat(document.getElementById("anchoA").value) || 3.30;
        const B = parseFloat(document.getElementById("anchoB").value) || 1.80;
        const H = parseFloat(document.getElementById("alto").value) || 2.10;
        construirCuarto(L, A, B, H);
      }
    });
  });

  document.getElementById("btnCalcular").addEventListener("click", () => {
    const L = parseFloat(document.getElementById("largo").value) || 7.10;
    const A = parseFloat(document.getElementById("anchoA").value) || 3.30;
    const B = parseFloat(document.getElementById("anchoB").value) || 1.80;
    const H = parseFloat(document.getElementById("alto").value) || 2.10;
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
