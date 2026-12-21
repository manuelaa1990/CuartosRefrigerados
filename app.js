// ============================================
//  CONSTANTES
// ============================================
const RHO_AIRE = 1.2;
const CP_AIRE = 1.005;
const H_LV = 2501;
const CALOR_PERSONA = 270;
const CFM_A_W = 0.33;

// ============================================
//  UTILIDADES TERMODINÁMICAS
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
//  GEOMETRÍA EN PLANTA
// ============================================
function getPoligonoPlanta(L, anchoA, anchoB) {
  const eps = 1e-4;
  if (Math.abs(anchoA - anchoB) < eps) {
    const W = anchoA;
    return { esL: false, W, vertices: [[0,0],[L,0],[L,W],[0,W]] };
  }
  const A = anchoA, B = anchoB;
  const W = Math.max(A, B);
  let vertices;
  if (B > A) {
    vertices = [[0,0],[L,0],[L,A],[L*0.5,A],[L*0.5,B],[0,B]];
  } else {
    vertices = [[0,0],[L,0],[L,B],[L*0.5,B],[L*0.5,A],[0,A]];
  }
  return { esL: true, W, vertices };
}

function areaPerimetro(vertices) {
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
  construirCuarto(5, 4, 4, 2.5);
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
//  CONSTRUIR CUARTO 3D (con difusor)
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

  const { esL, W, vertices } = getPoligonoPlanta(L, anchoA, anchoB);
  const cx = L / 2, cz = W / 2;
  const verts = vertices.map(([x, z]) => [x - cx, z - cz]);

  // SHAPE
  const shape = new THREE.Shape();
  verts.forEach(([x, z], i) => {
    if (i === 0) shape.moveTo(x, z);
    else shape.lineTo(x, z);
  });
  shape.closePath();

  // PISO
  const piso = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshStandardMaterial({
      color: 0x1e293b, roughness: 0.85, metalness: 0.25, side: THREE.DoubleSide,
    })
  );
  piso.rotation.x = -Math.PI / 2;
  piso.position.y = 0.01;
  piso.receiveShadow = true;
  cuartoGroup.add(piso);

  // TECHO
  const techo = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshStandardMaterial({
      color: 0x0ea5e9, roughness: 0.4, metalness: 0.4,
      transparent: true, opacity: 0.35, side: THREE.DoubleSide,
    })
  );
  techo.rotation.x = -Math.PI / 2;
  techo.position.y = H;
  cuartoGroup.add(techo);

  // PAREDES
  const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
    depth: H, bevelEnabled: false,
  });
  const paredes = new THREE.Mesh(
    extrudeGeo,
    new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8, roughness: 0.15, metalness: 0.2,
      transmission: 0.55, transparent: true, opacity: 0.28,
      thickness: 0.5, side: THREE.DoubleSide, clearcoat: 1,
    })
  );
  paredes.rotation.x = -Math.PI / 2;
  paredes.castShadow = true;
  paredes.receiveShadow = true;
  cuartoGroup.add(paredes);

  // ARISTAS
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(extrudeGeo),
    new THREE.LineBasicMaterial({ color: 0x38bdf8 })
  );
  edges.rotation.x = -Math.PI / 2;
  cuartoGroup.add(edges);

  // PUERTA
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
  puerta.position.set(-L / 2 - 0.03, puertaH / 2, 0);
  cuartoGroup.add(puerta);

  // Partículas de frío
  cuartoGroup.add(crearParticulasFrio(verts, H));

  // Etiquetas
  agregarEtiquetasDimensiones(verts, H, L, anchoA, anchoB);

  scene.add(cuartoGroup);

  // Cámara
  const size = Math.max(L, W, H);
  const dist = size * 2.2;
  camera.position.set(dist, dist * 0.7, dist);
  controls.target.set(0, H / 2, 0);
  controls.update();
  controls.maxDistance = size * 6;
  controls.minDistance = size * 0.8;

  // Badge forma
  document.getElementById("shapeBadge").textContent =
    esL ? "Forma en L ⬛⬜" : "Rectangular ⬛";

  document.getElementById("tagL").textContent = `L: ${L.toFixed(1)} m`;
  document.getElementById("tagWA").textContent = `A: ${anchoA.toFixed(1)} m`;
  document.getElementById("tagWB").textContent = `B: ${anchoB.toFixed(1)} m`;
  document.getElementById("tagH").textContent = `H: ${H.toFixed(1)} m`;

  // Difusor (se dibuja con los datos actuales)
  dibujarDifusor(L, anchoA, anchoB, H, verts);
}

// ============================================
//  DIFUSOR 3D
// ============================================
function dibujarDifusor(L, anchoA, anchoB, H, verts) {
  // Elimina difusor anterior si existe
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

  // Cálculo rápido para obtener caudal y número de difusores
  const { caudal_evap, numDif, tipo } = calcularCaudalYDifusores();

  const grupo = new THREE.Group();
  grupo.name = "difusorGroup";

  // Geometría del difusor según tipo
  const tipoSel = document.getElementById("tipoDifusor").value;
  let difusorGeo, difusorColor = 0xa855f7;

  if (tipoSel === "rejilla" || tipoSel === "panel") {
    // Rejilla cuadrada (0.6 x 0.6 x 0.08)
    difusorGeo = new THREE.BoxGeometry(0.6, 0.08, 0.6);
  } else if (tipoSel === "tobera") {
    // Cilindro
    difusorGeo = new THREE.CylinderGeometry(0.15, 0.2, 0.25, 16);
  } else {
    // Lineal (0.8 x 0.1 x 0.15)
    difusorGeo = new THREE.BoxGeometry(0.8, 0.1, 0.15);
  }

  const difusorMat = new THREE.MeshStandardMaterial({
    color: difusorColor,
    roughness: 0.35,
    metalness: 0.6,
    emissive: 0x4c1d95,
    emissiveIntensity: 0.4,
  });

  // Distribuir difusores en la planta
  const posiciones = distribuirDifusores(verts, Math.max(1, numDif));

  posiciones.forEach(([x, z]) => {
    const dif = new THREE.Mesh(difusorGeo, difusorMat);
    dif.position.set(x, H - 0.12, z);
    dif.castShadow = true;
    grupo.add(dif);

    // Rejilla de "flujo" (líneas que bajan)
    const flujoGeo = new THREE.CylinderGeometry(0.25, 0.35, 0.6, 12, 1, true);
    const flujoMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      wireframe: false,
    });
    const flujo = new THREE.Mesh(flujoGeo, flujoMat);
    flujo.position.set(x, H - 0.5, z);
    grupo.add(flujo);

    // Conos direccionales (4 vías) para rejilla
    if (tipoSel === "rejilla" || tipoSel === "panel") {
      const dirs = [
        [ 0.4, 0,  0], [-0.4, 0, 0],
        [0, 0,  0.4], [0, 0, -0.4],
      ];
      dirs.forEach(([dx, dy, dz]) => {
        const cono = new THREE.Mesh(
          new THREE.ConeGeometry(0.08, 0.35, 8),
          new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.5 })
        );
        // Orientar cono según dirección
        if (dx !== 0) cono.rotation.z = dx > 0 ? -Math.PI / 2 : Math.PI / 2;
        if (dz !== 0) cono.rotation.x = dz > 0 ? Math.PI / 2 : -Math.PI / 2;
        cono.position.set(x + dx * 0.4, H - 0.2, z + dz * 0.4);
        grupo.add(cono);
      });
    }
  });

  cuartoGroup.add(grupo);

  // Badge HTML
  const badge = document.getElementById("difusorBadge");
  badge.textContent = `🌀 ${numDif} × ${tipoSel}`;
}

function distribuirDifusores(verts, n) {
  // Bounding box del polígono
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  verts.forEach(([x, z]) => {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  });

  // Grid según n
  const cols = Math.ceil(Math.sqrt(n));
  const rows = Math.ceil(n / cols);
  const dx = (maxX - minX) / (cols + 1);
  const dz = (maxZ - minZ) / (rows + 1);

  const pos = [];
  let count = 0;
  for (let i = 0; i < rows && count < n; i++) {
    for (let j = 0; j < cols && count < n; j++) {
      pos.push([minX + dx * (j + 1), minZ + dz * (i + 1)]);
      count++;
    }
  }
  return pos;
}

// ============================================
//  CÁLCULO DE CAUDAL Y DIFUSORES
// ============================================
function calcularCaudalYDifusores() {
  const L = parseFloat(document.getElementById("largo").value) || 5;
  const A = parseFloat(document.getElementById("anchoA").value) || 4;
  const B = parseFloat(document.getElementById("anchoB").value) || 4;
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

  // Geometría
  const { vertices } = getPoligonoPlanta(L, A, B);
  const { area, perimetro } = areaPerimetro(vertices);
  const volumen = area * H;
  const areaEnvolvente = 2 * area + perimetro * H;

  // Carga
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

  // Caudal de aire
  const caudal_m3_h = (Q_seg / (RHO_AIRE * CP_AIRE * 1000 * deltaTaire)) * 3600;
  const caudal_m3_s = caudal_m3_h / 3600;

  // Nº difusores
  let numDif = numDifInput;
  if (numDif <= 0) {
    // Regla: 1 difusor por cada ~150 m³/h, mínimo 1
    numDif = Math.max(1, Math.ceil(caudal_m3_h / 150));
  }

  // Área de descarga por difusor (según velocidad)
  // A = Q / (v · n) → área por difusor
  const areaDescargaTotal = caudal_m3_s / velDif; // m²
  const areaPorDifusor = areaDescargaTotal / numDif;
  const ladoDifusor = Math.sqrt(areaPorDifusor);

  // Alcance aproximado (throw) - regla empírica: 15-25 veces el lado
  const alcance = ladoDifusor * 20;

  return {
    Q_seg,
    caudal_m3_h,
    caudal_m3_s,
    numDif,
    areaDescargaTotal,
    areaPorDifusor,
    ladoDifusor,
    alcance,
    velDif,
    deltaTaire,
    tipo: document.getElementById("tipoDifusor").value,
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

function agregarEtiquetasDimensiones(verts, H, L, A, B) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  verts.forEach(([x, z]) => {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  });

  const sL = hacerSpriteTexto(`L = ${L.toFixed(1)} m`, "#38bdf8");
  sL.position.set(0, 0.35, minZ - 0.7);
  cuartoGroup.add(sL);

  const sA = hacerSpriteTexto(`A = ${A.toFixed(1)} m`, "#22c55e");
  sA.position.set(minX - 0.7, 0.35, 0);
  cuartoGroup.add(sA);

  const sB = hacerSpriteTexto(`B = ${B.toFixed(1)} m`, "#a855f7");
  sB.position.set(maxX + 0.9, 0.35, 0);
  cuartoGroup.add(sB);

  const sH = hacerSpriteTexto(`H = ${H.toFixed(1)} m`, "#f59e0b");
  sH.position.set(maxX + 0.8, H / 2, minZ - 0.5);
  cuartoGroup.add(sH);
}

function crearParticulasFrio(verts, H) {
  const count = 130;
  const positions = new Float32Array(count * 3);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  verts.forEach(([x, z]) => {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  });
  for (let i = 0; i < count; i++) {
    positions[i * 3]     = minX + Math.random() * (maxX - minX) * 0.9;
    positions[i * 3 + 1] = 0.2 + Math.random() * (H - 0.3);
    positions[i * 3 + 2] = minZ + Math.random() * (maxZ - minZ) * 0.9;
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
//  CÁLCULO TÉRMICO + RESULTADOS
// ============================================
function calcular() {
  const L = parseFloat(document.getElementById("largo").value) || 5;
  const anchoA = parseFloat(document.getElementById("anchoA").value) || 4;
  const anchoB = parseFloat(document.getElementById("anchoB").value) || 4;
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

  const { esL, vertices } = getPoligonoPlanta(L, anchoA, anchoB);
  const { area, perimetro } = areaPerimetro(vertices);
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

  // Datos del difusor
  const dif = calcularCaudalYDifusores();

  // Validación de velocidad y alcance
  const velMin = 1.5, velMax = 3.5;
  let alertaVel = "";
  if (dif.velDif < velMin) alertaVel = "⚠️ Velocidad baja: riesgo de estratificación.";
  else if (dif.velDif > velMax) alertaVel = "⚠️ Velocidad alta: ruido y corrientes de aire.";

  // Reglas de alcance (throw ≈ 0.7-1.5 × dimensión perpendicular)
  const dimPerp = Math.min(L, Math.max(anchoA, anchoB));
  let alertaAlcance = "";
  if (dif.alcance > dimPerp * 1.2) alertaAlcance = "⚠️ Alcance excesivo: posible cortocircuito.";
  else if (dif.alcance < dimPerp * 0.3) alertaAlcance = "⚠️ Alcance corto: mala distribución.";

  // Render
  const r = document.getElementById("resultados");
  r.innerHTML = `
    <h2>📊 Resultados</h2>

    <div class="section-title">Geometría</div>
    <div class="result-item"><span>Forma</span><span>${esL ? "L (asimétrica)" : "Rectangular"}</span></div>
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
    <div class="result-item"><span>Caudal (m³/s)</span><span>${dif.caudal_m3_s.toFixed(3)} m³/s</span></div>
    <div class="result-item"><span>Nº difusores</span><span>${dif.numDif}</span></div>
    <div class="result-item"><span>Área descarga total</span><span>${dif.areaDescargaTotal.toFixed(3)} m²</span></div>
    <div class="result-item"><span>Área por difusor</span><span>${dif.areaPorDifusor.toFixed(3)} m²</span></div>
    <div class="result-item"><span>Lado equivalente</span><span>${(dif.ladoDifusor*100).toFixed(0)} cm</span></div>
    <div class="result-item"><span>Velocidad descarga</span><span>${dif.velDif.toFixed(1)} m/s</span></div>
    <div class="result-item"><span>Alcance (throw)</span><span>${dif.alcance.toFixed(1)} m</span></div>
    <div class="result-item"><span>ΔT aire</span><span>${dif.deltaTaire.toFixed(1)} K</span></div>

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

  // Badge difusor
  const badge = document.getElementById("difusorBadge");
  badge.textContent = `🌀 ${dif.numDif} × ${dif.tipo} · ${dif.caudal_m3_h.toFixed(0)} m³/h`;
  badge.classList.remove("difusor-ok", "difusor-warn");
  if (dif.velDif >= velMin && dif.velDif <= velMax) badge.classList.add("difusor-ok");
  else badge.classList.add("difusor-warn");

  // Redibujar difusor en 3D
  const { vertices: verts } = getPoligonoPlanta(L, anchoA, anchoB);
  const cx = L / 2, cz = getPoligonoPlanta(L, anchoA, anchoB).W / 2;
  const vertsCent = verts.map(([x, z]) => [x - cx, z - cz]);
  dibujarDifusor(L, anchoA, anchoB, H, vertsCent);
}

// ============================================
//  EVENTOS
// ============================================
function bindInputs() {
  ["largo", "anchoA", "anchoB", "alto"].forEach(id => {
    document.getElementById(id).addEventListener("input", () => {
      const L = parseFloat(document.getElementById("largo").value) || 5;
      const A = parseFloat(document.getElementById("anchoA").value) || 4;
      const B = parseFloat(document.getElementById("anchoB").value) || 4;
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
    el.addEventListener("input", () => {
      calcular();
    });
  });

  document.getElementById("btnCalcular").addEventListener("click", () => {
    const L = parseFloat(document.getElementById("largo").value) || 5;
    const A = parseFloat(document.getElementById("anchoA").value) || 4;
    const B = parseFloat(document.getElementById("anchoB").value) || 4;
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
