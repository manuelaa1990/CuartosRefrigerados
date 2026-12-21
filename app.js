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

  // Izquierda (x = -L/
