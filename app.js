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

  document.getElementById("tagL").text
