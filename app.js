// ============================================
//  CONSTANTES
// ============================================
const RHO_AIRE = 1.2;
const CP_AIRE = 1.005;
const H_LV = 2501;
const CALOR_PERSONA = 270;
const CFM_A_W = 0.33;

// ============================================
//  UTILIDADES
// ============================================
function psat(T) {
  return 0.61078 * Math.exp((17.27 * T) / (T + 237.3));
}

function humedadAbs(T, HR) {
  const P = 101.325;
  const pv = (HR / 100) * psat(T);
  return (0.62198 * pv) / (P - pv);
}

/**
 * Devuelve el polígono en planta (x,z) del cuarto.
 * Sistema de coordenadas:
 *   - Eje X: largo (0 → L)
 *   - Eje Z: ancho (0 → W)
 *
 * Si anchoA === anchoB → rectángulo (4 vértices).
 * Si anchoA !== anchoB → L-shape (6 vértices):
 *
 *     Z
 *     ▲
 *     │   B (ancho tramo B, lado x=L)
 *     │  ┌─────────┐
 *     │  │         │
 *     │  │         │
 *     │  │         ├─────┐
 *     │  │               │
 *     │  │               │  A (ancho tramo A, lado x=0)
 *     │  └───────────────┘
 *     └──────────────────────► X
 *      0                  L
 *
 * La "muesca" está en el lado derecho (x=L), desde z=anchoA hasta z=W.
 */
function getPoligonoPlanta(L, anchoA, anchoB) {
  const eps = 1e-4;
  if (Math.abs(anchoA - anchoB) < eps) {
    // Rectángulo
    const W = anchoA;
    return {
      esL: false,
      W: W,
      vertices: [
        [0, 0],
        [L, 0],
        [L, W],
        [0, W],
      ],
    };
  }

  // L-shape
  const W = Math.max(anchoA, anchoB);
  const A = anchoA;
  const B = anchoB;

  let vertices;
  if (B > A) {
    // Tramo B (x=L) más ancho → L clásica con muesca arriba-derecha
    vertices = [
      [0, 0],
      [L, 0],
      [L, A],
      [L / 2, A],   // se ensancha a partir de x=L/2
      [L / 2, B],
      [0, B],
    ];
    // Reordenamos para que sea un polígono simple (no autointersectante)
    // Mejor: muesca en esquina superior derecha
    vertices = [
      [0, 0],
      [L, 0],
      [L, A],
      [L * 0.5, A],
      [L * 0.5, B],
      [0, B],
    ];
  } else {
    // Tramo A (x=0) más ancho
    vertices = [
      [0, 0],
      [L, 0],
      [L, B],
      [L * 0.5, B],
      [L * 0.5, A],
      [0, A],
    ];
  }

  return { esL: true, W: W, vertices };
}

/**
 * Calcula área y perímetro de un polígono (array de [x,z]).
 */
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

  const w = container.clientWidth;
  const h = container.clientHeight;

  camera = new THREE.PerspectiveCamera(50, w / h, 0.1, 1000);
  camera.position.set(8, 6, 10);

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setSize(w, h);
  renderer.setPixelRatio(window.devicePixelRatio);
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
}

function onResize() {
  const container = document.getElementById("canvas3d");
  const w = container.clientWidth;
  const h = container.clientHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}

// ============================================
//  CONSTRUIR CUARTO 3D (polígono en planta)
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

  // Centrar el polígono en (0,0) para comodidad visual
  const cx = L / 2;
  const cz = W / 2;
  const vertsCentrados = vertices.map(([x, z]) => [x - cx, z - cz]);

  // ---------- PISO (ShapeGeometry) ----------
  const shapePiso = new THREE.Shape();
  vertsCentrados.forEach(([x, z], i) => {
    if (i === 0) shapePiso.moveTo(x, -z);
    else shapePiso.lineTo(x, -z);
  });
  shapePiso.closePath();

  const pisoGeo = new THREE.ShapeGeometry(shapePiso);
  const pisoMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.85,
    metalness: 0.25,
    side: THREE.DoubleSide,
  });
  const piso = new THREE.Mesh(pisoGeo, pisoMat);
  piso.rotation.x = -Math.PI / 2;  // ShapeGeometry está en XY → rotar a XZ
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
  const techo = new THREE.Mesh(new THREE.ShapeGeometry(shapePiso), techoMat);
  techo.rotation.x = -Math.PI / 2;
  techo.position.y = H;
  cuartoGroup.add(techo);

  // ---------- PAREDES (extrusión del polígono) ----------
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

  // ExtrudeGeometry: base en XY, altura en Z (será Y tras rotar)
  const extrudeGeo = new THREE.ExtrudeGeometry(shapePiso, {
    depth: H,
    bevelEnabled: false,
  });
  const paredes = new THREE.Mesh(extrudeGeo, paredesMat);
  paredes.rotation.x = -Math.PI / 2;
  paredes.castShadow = true;
  paredes.receiveShadow = true;
  cuartoGroup.add(paredes);

  // ---------- ARISTAS (edge lines) ----------
  const edgesGeo = new THREE.EdgesGeometry(extrudeGeo);
  const edgesMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, linewidth: 2 });
  const edges = new THREE.LineSegments(edgesGeo, edgesMat);
  edges.rotation.x = -Math.PI / 2;
  cuartoGroup.add(edges);

  // ---------- PUERTA (en el lado x=0, o sea pared izquierda) ----------
  const puertaMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.3,
    metalness: 0.7,
    emissive: 0x451a03,
    emissiveIntensity: 0.3,
  });
  const puertaW = Math.min(1.0, (esL ? Math.min(anchoA, anchoB) : anchoA) * 0.4);
  const puertaH = Math.min(H * 0.75, 2.0);
  const puerta = new THREE.Mesh(new THREE.BoxGeometry(0.08, puertaH, puertaW), puertaMat);
  // Pared izquierda: x = -L/2, z entre -min/2 y +min/2
  puerta.position.set(-L / 2 - 0.03, puertaH / 2, 0);
  cuartoGroup.add(puerta);

  // ---------- EVAPORADOR interior ----------
  const frioMat = new THREE.MeshStandardMaterial({
    color: 0x60a5fa,
    emissive: 0x1e40af,
    emissiveIntensity: 0.7,
    roughness: 0.3,
  });
  const evap = new THREE.Mesh(new THREE.BoxGeometry(L * 0.3, 0.25, 0.18), frioMat);
  evap.position.set(0, H - 0.35, -W / 2 + 0.25);
  cuartoGroup.add(evap);

  // ---------- Partículas de frío ----------
  cuartoGroup.add(crearParticulasFrio(vertsCentrados, H));

  // ---------- Etiquetas 3D (sprites) de dimensiones ----------
  agregarEtiquetasDimensiones(vertsCentrados, H, L, anchoA, anchoB);

  scene.add(cuartoGroup);

  // Ajustar cámara
  const size = Math.max(L, W, H);
  const dist = size * 2.2;
  camera.position.set(dist, dist * 0.7, dist);
  controls.target.set(0, H / 2, 0);
  controls.update();
  controls.maxDistance = size * 6;
  controls.minDistance = size * 0.8;

  // Badge de forma
  document.getElementById("shapeBadge").textContent = esL ? "Forma en L ⬛⬜" : "Rectangular ⬛";

  // Tags HTML
  document.getElementById("tagL").textContent = `L: ${L.toFixed(1)} m`;
  document.getElementById("tagWA").textContent = `A: ${anchoA.toFixed(1)} m`;
  document.getElementById("tagWB").textContent = `B: ${anchoB.toFixed(1)} m`;
  document.getElementById("tagH").textContent = `H: ${H.toFixed(1)} m`;
}

// ============================================
//  ETIQUETAS 3D (sprites con texto)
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
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.6, 0.4, 1);
  return sprite;
}

function agregarEtiquetasDimensiones(verts, H, L, A, B) {
  // L (eje X) → etiqueta en el centro del lado inferior (z = min)
  let minZ = Infinity;
  verts.forEach(([x, z]) => { if (z < minZ) minZ = z; });

  const sL = hacerSpriteTexto(`L = ${L.toFixed(1)} m`, "#38bdf8");
  sL.position.set(0, 0.35, minZ - 0.7);
  cuartoGroup.add(sL);

  // A (eje Z del lado izq) → etiqueta en x = min
  let minX = Infinity;
  verts.forEach(([x, z]) => { if (x < minX) minX = x; });
  const sA = hacerSpriteTexto(`A = ${A.toFixed(1)} m`, "#22c55e");
  sA.position.set(minX - 0.7, 0.35, 0);
  cuartoGroup.add(sA);

  // B (eje Z del lado der) → etiqueta en x = max, a z del centro de la parte B
  let maxX = -Infinity;
  verts.forEach(([x, z]) => { if (x > maxX) maxX = x; });
  const sB = hacerSpriteTexto(`B = ${B.toFixed(1)} m`, "#a855f7");
  sB.position.set(maxX + 0.9, 0.35, B / 2 - Math.max(A, B) / 2);
  cuartoGroup.add(sB);

  // H (eje Y) → etiqueta en la esquina frontal derecha, a altura media
  const sH = hacerSpriteTexto(`H = ${H.toFixed(1)} m`, "#f59e0b");
  sH.position.set(maxX + 0.8, H / 2, minZ - 0.5);
  cuartoGroup.add(sH);
}

function crearParticulasFrio(vertsCentrados, H) {
  const count = 130;
  const positions = new Float32Array(count * 3);

  // Bounding box del polígono (aprox)
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  vertsCentrados.forEach(([x, z]) => {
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
//  CÁLCULO TÉRMICO (usa área/perímetro reales)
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
  const espesor
