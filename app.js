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
//  Sistema: X = largo, Z = ancho
//  La "muesca" se hace en la esquina (x=L, z entre A y B)
// ============================================
function getPoligonoPlanta(L, anchoA, anchoB) {
  const eps = 1e-4;

  // Rectángulo
  if (Math.abs(anchoA - anchoB) < eps) {
    const W = anchoA;
    return {
      esL: false,
      W,
      vertices: [
        [0, 0],
        [L, 0],
        [L, W],
        [0, W],
      ],
    };
  }

  // L-shape
  const A = anchoA;
  const B = anchoB;
  const W = Math.max(A, B);

  let vertices;
  if (B > A) {
    // Tramo B (lado x = L) es más ancho
    // Muesca en esquina superior derecha: se recorta el rectángulo
    // [L/2 → L] × [A → B]
    vertices = [
      [0, 0],
      [L, 0],
      [L, A],
      [L * 0.5, A],
      [L * 0.5, B],
      [0, B],
    ];
  } else {
    // Tramo A (lado x = 0) es más ancho
    vertices = [
      [0, 0],
      [L, 0],
      [L, B],
      [L * 0.5, B],
      [L * 0.5, A],
      [0, A],
    ];
  }

  return { esL: true, W, vertices };
}

function areaPerimetro(vertices) {
  let area = 0;
  let perimetro = 0;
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

  // Luces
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

  // Piso base
  const grid = new THREE.GridHelper(50, 50, 0x334155, 0x1e293b);
  grid.position.y = -0.01;
  scene.add(grid);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(50, 50),
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.9,
      metalness: 0.1,
      transparent: true,
      opacity: 0.6,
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

  // ⚠️ IMPORTANTE: construir el cuarto inicial
  construirCuarto(5, 4, 4, 2.5);
  calcular();
}

function onResize() {
  const container = document.getElementById("canvas3d");
  const w = container.clientWidth;
  const h = container.clientHeight;
  if (w === 0 || h === 0) return;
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
//  CONSTRUIR CUARTO 3D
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

  // Centrar polígono en (0,0)
  const cx = L / 2;
  const cz = W / 2;
  const verts = vertices.map(([x, z]) => [x - cx, z - cz]);

  // ---------- SHAPE (planta) ----------
  const shape = new THREE.Shape();
  verts.forEach(([x, z], i) => {
    if (i === 0) shape.moveTo(x, z);
    else shape.lineTo(x, z);
  });
  shape.closePath();

  // ---------- PISO ----------
  const pisoGeo = new THREE.ShapeGeometry(shape);
  const pisoMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.85,
    metalness: 0.25,
    side: THREE.DoubleSide,
  });
  const piso = new THREE.Mesh(pisoGeo, pisoMat);
  piso.rotation.x = -Math.PI / 2;  // Shape XY → XZ
  piso.position.y = 0.01;
  piso.receiveShadow = true;
  cuartoGroup.add(piso);

  // ---------- TECHO ----------
  const techoMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    roughness: 0.4,
    metalness: 0.4,
    transparent: true,
    opacity: 0.35,
    side: THREE.DoubleSide,
  });
  const techo = new THREE.Mesh(new THREE.ShapeGeometry(shape), techoMat);
  techo.rotation.x = -Math.PI / 2;
  techo.position.y = H;
  cuartoGroup.add(techo);

  // ---------- PAREDES (extrusión) ----------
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

  const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
    depth: H,
    bevelEnabled: false,
  });
  const paredes = new THREE.Mesh(extrudeGeo, paredesMat);
  paredes.rotation.x = -Math.PI / 2;
  paredes.castShadow = true;
  paredes.receiveShadow = true;
  cuartoGroup.add(paredes);

  // ---------- ARISTAS ----------
  const edgesGeo = new THREE.EdgesGeometry(extrudeGeo);
  const edgesMat = new THREE.LineBasicMaterial({ color: 0x38bdf8 });
  const edges = new THREE.LineSegments(edgesGeo, edgesMat);
  edges.rotation.x = -Math.PI / 2;
  cuartoGroup.add(edges);

  // ---------- PUERTA ----------
  const puertaMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.3,
    metalness: 0.7,
    emissive: 0x451a03,
    emissiveIntensity: 0.3,
  });
  const minAncho = Math.min(anchoA, anchoB);
  const puertaW = Math.min(1.0, minAncho * 0.4);
  const puertaH = Math.min(H * 0.75, 2.0);
  const puerta = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, puertaH, puertaW),
    puertaMat
  );
  puerta.position.set(-L / 2 - 0.03, puertaH / 2, 0);
  cuartoGroup.add(puerta);

  // ---------- EVAPORADOR ----------
  const frioMat = new THREE.MeshStandardMaterial({
    color: 0x60a5fa,
    emissive: 0x1e40af,
    emissiveIntensity: 0.7,
    roughness: 0.3,
  });
  const evap = new THREE.Mesh(
    new THREE.BoxGeometry(L * 0.3, 0.25, 0.18),
    frioMat
  );
  evap.position.set(0, H - 0.35, -W / 2 + 0.25);
  cuartoGroup.add(evap);

  // ---------- Partículas ----------
  cuartoGroup.add(crearParticulasFrio(verts, H));

  // ---------- Etiquetas 3D ----------
  agregarEtiquetasDimensiones(verts, H, L, anchoA, anchoB);

  scene.add(cuartoGroup);

  // Ajustar cámara
  const size = Math.max(L, W, H);
  const dist = size * 2.2;
  camera.position.set(dist, dist * 0.7, dist);
  controls.target.set(0, H / 2, 0);
  controls.update();
  controls.maxDistance = size * 6;
  controls.minDistance = size * 0.8;

  // Badge
  document.getElementById("shapeBadge").textContent = esL
    ? "Forma en L ⬛⬜"
    : "Rectangular ⬛";

  // Tags HTML
  document.getElementById("tagL").textContent = `L: ${L.toFixed(1)} m`;
  document.getElementById("tagWA").textContent = `A: ${anchoA.toFixed(1)} m`;
  document.getElementById("tagWB").textContent = `B: ${anchoB.toFixed(1)} m`;
  document.getElementById("tagH").textContent = `H: ${H.toFixed(1)} m`;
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
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.6, 0.4, 1);
  return sprite;
}

function agregarEtiquetasDimensiones(verts, H, L, A, B) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  verts.forEach(([x, z]) => {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  });

  // L (eje X) → lado inferior (z = minZ)
  const sL = hacerSpriteTexto(`L = ${L.toFixed(1)} m`, "#38bdf8");
  sL.position.set(0, 0.35, minZ - 0.7);
  cuartoGroup.add(sL);

  // A (lado x = min)
  const sA = hacerSpriteTexto(`A = ${A.toFixed(1)} m`, "#22c55e");
  sA.position.set(minX - 0.7, 0.35, 0);
  cuartoGroup.add(sA);

  // B (lado x = max)
  const sB = hacerSpriteTexto(`B = ${B.toFixed(1)} m`, "#a855f7");
  sB.position.set(maxX + 0.9, 0.35, 0);
  cuartoGroup.add(sB);

  // H (eje Y)
  const sH = hacerSpriteTexto(`H = ${H.toFixed(1)} m`, "#f59e0b");
  sH.position.set(maxX + 0.8, H / 2, minZ - 0.5);
  cuartoGroup.add(sH);
}

function crearParticulasFrio(verts, H) {
  const count = 130;
  const positions = new Float32Array(count * 3);

  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  verts.forEach(([x, z]) => {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  });

  for (let i = 0; i < count; i++) {
    positions[i * 3]     = minX + Math.random() * (maxX - minX) * 0.9;
    positions[i * 3 + 1] = 0.2 + Math.random() * (H - 0.3);
    positions[i * 3 + 2] = minZ + Math.random() * (maxZ - minZ) * 0.9;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: 0x93c5fd,
    size: 0.06,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  return new THREE.Points(geo, mat);
}

// ============================================
//  CÁLCULO TÉRMICO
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

  // Geometría real (polígono)
  const { esL, W, vertices } = getPoligonoPlanta(L, anchoA, anchoB);
  const { area, perimetro } = areaPerimetro(vertices);
  const volumen = area * H;

  // Superficie total expuesta al exterior: suelo + techo + paredes
  // (asumimos cuarto rodeado de ambiente a Text)
  const areaEnvolvente = 2 * area + perimetro * H;

  // Transmisión
  const U = lambda / espesor_m;
  const Q_paredes = U * areaEnvolvente * (Text - Tint);

  // Infiltración (0.5 renovaciones/h)
  const renovaciones = 0.5;
  const caudal_kg_s = (volumen * renovaciones * RHO_AIRE) / 3600;
  const Q_inf_sens = caudal_kg_s * CP_AIRE * 1000 * (Text - Tint);
  const wExt = humedadAbs(Text, HR);
  const wInt = humedadAbs(Tint, 90);
  const Q_inf_lat = caudal_kg_s * (wExt - wInt) * H_LV * 1000;

  // Producto
  const Tprod = 20;
  const Q_producto = (masa * cpProd * Math.max(0, Tprod - Tint) * 1000) / (24 * 3600);

  // Cargas internas
  const Q_personas = personas * CALOR_PERSONA;
  const Q_luces = (potLuz * horasLuz) / 24;
  const Q_motores = motores * CFM_A_W;

  // Totales
  const Q_sens = Q_paredes + Q_inf_sens + Q_producto + Q_personas + Q_luces + Q_motores;
  const Q_total = Q_sens + Q_inf_lat;
  const Q_seg = Q_total * (1 + seg);

  // Conversiones
  const kW = Q_seg / 1000;
  const BTU_h = Q_seg * 3.412;
  const TR = BTU_h / 12000;
  const kcal_h = Q_seg * 0.86;

  // Caudal evaporador
  const deltaT_evap = 6;
  const caudal_evap = (Q_seg / (RHO_AIRE * CP_AIRE * 1000 * deltaT_evap)) * 3600;

  // Espesor recomendado
  const deltaT = Text - Tint;
  let espesorRec;
  if (deltaT < 25) espesorRec = 75;
  else if (deltaT < 40) espesorRec = 100;
  else if (deltaT < 55) espesorRec = 125;
  else espesorRec = 150;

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
    <div class="result-item"><span>Transmitancia U</span><span>${U.toFixed(3)} W/m²·K</span></div>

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

    <div class="section-title">Dimensionamiento</div>
    <div class="result-item"><span>Caudal evaporador</span><span>${caudal_evap.toFixed(0)} m³/h</span></div>
    <div class="result-item"><span>Espesor recomendado</span><span>${espesorRec} mm</span></div>
    <div class="result-item"><span>ΔT int-ext</span><span>${deltaT.toFixed(1)} K</span></div>

    <p class="warn">
      ⚠️ Cálculo orientativo. Verifica con software especializado (CoolPack, Bitzer, Danfoss) 
      y normativa local antes de comprar equipos.
    </p>
  `;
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
    "masa", "personas", "luces", "potluz", "motores", "seguridad"
  ];
  otros.forEach(id => {
    document.getElementById(id).addEventListener("input", calcular);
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
