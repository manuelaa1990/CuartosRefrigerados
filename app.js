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
//  GEOMETRÍA: TRAPECIO / CATETO INCLINADO
// ============================================
function getPoligonoPlanta(L, anchoIzq, anchoDer) {
  const eps = 1e-4;
  const A = anchoIzq;
  const B = anchoDer;

  if (Math.abs(A - B) < eps) {
    const W = A;
    return {
      esTrapecio: false,
      W, A, B,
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

  const p1 = [-L / 2, -A / 2];
  const p2 = [ L / 2, -B / 2];
  const p3 = [ L / 2,  B / 2];
  const p4 = [-L / 2,  A / 2];

  const area = ((A + B) / 2) * L;
  const ladoInclinado = Math.hypot(L, (A - B) / 2);
  const perimetro = 2 * L + 2 * ladoInclinado;

  return {
    esTrapecio: true,
    W: Math.max(A, B),
    A, B,
    vertices: [p1, p2, p3, p4],
    area,
    perimetro,
  };
}

// Verifica si un punto (x,z) está dentro del polígono (trapecio/rect)
function puntoDentroPoligono(x, z, verts) {
  let inside = false;
  for (let i = 0, j = verts.length - 1; i < verts.length; j = i++) {
    const xi = verts[i][0], zi = verts[i][1];
    const xj = verts[j][0], zj = verts[j][1];
    const intersect = ((zi > z) !== (zj > z)) &&
      (x < (xj - xi) * (z - zi) / (zj - zi + 1e-12) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

// ============================================
//  ESTADO DE POSICIONES (puertas y difusores)
// ============================================
// Se inicializan al cargar y se actualizan desde inputs / minimapa
const estado = {
  puertaIzq: { x: 0, z: 0 },
  puertaDer: { x: 0, z: 0 },
  difusores: [
    { x: -2.0, z: 0.5 },
    { x:  2.0, z: -0.2 },
    { x: 0, z: 0 },
    { x: 0, z: 0 },
  ],
};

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
  leerEstadoDesdeInputs();
  construirCuarto(7.10, 3.30, 1.80, 2.10);
  calcular();
  dibujarMinimapa();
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
//  LEER ESTADO DE PUERTAS/DIFUSORES DESDE INPUTS
// ============================================
function leerEstadoDesdeInputs() {
  estado.puertaIzq.x = parseFloat(document.getElementById("puertaIzqX").value) || 0;
  estado.puertaIzq.z = parseFloat(document.getElementById("puertaIzqZ").value) || 0;
  estado.puertaDer.x = parseFloat(document.getElementById("puertaDerX").value) || 0;
  estado.puertaDer.z = parseFloat(document.getElementById("puertaDerZ").value) || 0;

  for (let i = 0; i < 4; i++) {
    estado.difusores[i].x = parseFloat(document.getElementById(`dif${i+1}X`).value) || 0;
    estado.difusores[i].z = parseFloat(document.getElementById(`dif${i+1}Z`).value) || 0;
  }
}

// ============================================
//  CONSTRUIR CUARTO 3D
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

  const shape = new THREE.Shape();
  geo.vertices.forEach(([x, z], i) => {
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
      transparent: true, opacity: 0.28, side: THREE.DoubleSide,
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
      transmission: 0.55, transparent: true, opacity: 0.25,
      thickness: 0.5, side: THREE.DoubleSide, clearcoat: 1,
    })
  );
  paredes.rotation.x = -Math.PI / 2;
  paredes.castShadow = true;
  paredes.receiveShadow = true;
  cuartoGroup.add(paredes);

  // ARISTAS
  agregarAristasLimpias(geo.vertices, H);

  // PUERTAS
  agregarPuertas(geo, H, L);

  // DIFUSORES (según tipo)
  agregarDifusores(L, anchoIzq, anchoDer, H, geo);

  // PARTÍCULAS
  cuartoGroup.add(crearParticulasFrio(L, anchoIzq, anchoDer, H));

  // ETIQUETAS
  agregarEtiquetasDimensiones(L, anchoIzq, anchoDer, H, geo);

  scene.add(cuartoGroup);

  // Cámara
  const maxW = Math.max(anchoIzq, anchoDer);
  const size = Math.max(L, maxW, H);
  const dist = size * 1.75;
  camera.position.set(dist * 0.75, dist * 0.75, dist);
  controls.target.set(0, H / 2, 0);
  controls.update();
  controls.maxDistance = size * 6;
  controls.minDistance = size * 0.8;

  // Badges
  document.getElementById("shapeBadge").textContent =
    geo.esTrapecio ? "Trapecio (cateto recto)" : "Rectangular";
  document.getElementById("tagL").textContent = `L: ${L.toFixed(2)} m`;
  document.getElementById("tagWA").textContent = `A: ${anchoIzq.toFixed(2)} m`;
  document.getElementById("tagWB").textContent = `B: ${anchoDer.toFixed(2)} m`;
  document.getElementById("tagH").textContent = `H: ${H.toFixed(2)} m`;
}

// ============================================
//  ARISTAS
// ============================================
function agregarAristasLimpias(vertices, H) {
  const points = [];
  const n = vertices.length;
  for (let i = 0; i < n; i++) {
    const [x1, z1] = vertices[i];
    const [x2, z2] = vertices[(i + 1) % n];
    points.push(new THREE.Vector3(x1, 0.02, z1));
    points.push(new THREE.Vector3(x2, 0.02, z2));
    points.push(new THREE.Vector3(x1, H, z1));
    points.push(new THREE.Vector3(x2, H, z2));
    points.push(new THREE.Vector3(x1, 0.02, z1));
    points.push(new THREE.Vector3(x1, H, z1));
  }
  const geoLine = new THREE.BufferGeometry().setFromPoints(points);
  const matLine = new THREE.LineBasicMaterial({ color: 0x38bdf8 });
  cuartoGroup.add(new THREE.LineSegments(geoLine, matLine));
}

// ============================================
//  PUERTAS (con posición editable)
// ============================================
function agregarPuertas(geo, H, L) {
  const puertaMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b, roughness: 0.3, metalness: 0.7,
    emissive: 0x451a03, emissiveIntensity: 0.35,
  });

  const pH = Math.min(H * 0.78, 2.0);

  // Izquierda: sobre pared x = -L/2, z según estado.puertaIzq.z
  const pW1 = Math.min(1.1, geo.A * 0.4);
  const z1 = clamp(estado.puertaIzq.z, -geo.A / 2 + pW1 / 2, geo.A / 2 - pW1 / 2);
  const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, pH, pW1), puertaMat);
  p1.position.set(-L / 2 - 0.04, pH / 2, z1);
  p1.castShadow = true;
  cuartoGroup.add(p1);

  // Derecha: sobre pared x = +L/2, z según estado.puertaDer.z
  const pW2 = Math.min(1.1, geo.B * 0.4);
  const z2 = clamp(estado.puertaDer.z, -geo.B / 2 + pW2 / 2, geo.B / 2 - pW2 / 2);
  const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, pH, pW2), puertaMat);
  p2.position.set(L / 2 + 0.04, pH / 2, z2);
  p2.castShadow = true;
  cuartoGroup.add(p2);
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

// ============================================
//  DIFUSORES (según tipo)
// ============================================
function agregarDifusores(L, A, B, H, geo) {
  const tipo = document.getElementById("tipoDifusor").value;
  const numActivos = clamp(parseInt(document.getElementById("numDifusores").value) || 1, 1, 4);

  if (tipo === "piso") {
    agregarEvaporadorPiso(L, A, B, H);
    return;
  }

  // Para techo / tobera: usar estado.difusores[i]
  for (let i = 0; i < numActivos; i++) {
    const pos = estado.difusores[i];
    // Asegurar que esté dentro del polígono
    const x = clamp(pos.x, -L / 2 + 0.4, L / 2 - 0.4);
    const z = clamp(pos.z, -Math.max(A, B) / 2 + 0.3, Math.max(A, B) / 2 - 0.3);
    if (!puntoDentroPoligono(x, z, geo.vertices)) continue;

    if (tipo === "bajoperfil") {
      agregarDifusorBajoPerfil(x, z, H);
    } else if (tipo === "biflujo") {
      agregarDifusorBiflujo(x, z, H);
    } else if (tipo === "tobera") {
      agregarDifusorTobera(x, z, H);
    }
  }
}

// ============================================
//  DIFUSOR BAJO PERFIL (techo, expulsión frontal)
// ============================================
function agregarDifusorBajoPerfil(x, z, H) {
  const grupo = new THREE.Group();
  grupo.position.set(x, H - 0.09, z);

  // Cuerpo bajo perfil
  const cuerpo = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.16, 0.45),
    new THREE.MeshStandardMaterial({
      color: 0x1e40af, roughness: 0.35, metalness: 0.65,
      emissive: 0x1e3a8a, emissiveIntensity: 0.2,
    })
  );
  cuerpo.castShadow = true;
  grupo.add(cuerpo);

  // Rejilla frontal (cara +X) con lamas horizontales
  for (let i = 0; i < 4; i++) {
    const lama = new THREE.Mesh(
      new THREE.BoxGeometry(0.02, 0.02, 0.4),
      new THREE.MeshStandardMaterial({
        color: 0x94a3b8, roughness: 0.3, metalness: 0.85,
      })
    );
    lama.position.set(0.6 + 0.01, -0.05 + i * 0.035, 0);
    grupo.add(lama);
  }

  // Flechas de flujo horizontal (+X)
  for (let k = -1; k <= 1; k++) {
    const cono = new THREE.Mesh(
      new THREE.ConeGeometry(0.06, 0.32, 8),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8, transparent: true, opacity: 0.6,
      })
    );
    cono.position.set(0.85, 0, k * 0.13);
    cono.rotation.z = -Math.PI / 2;
    grupo.add(cono);
  }

  cuartoGroup.add(grupo);
}

// ============================================
//  DIFUSOR BIFLUJO (techo, doble descarga)
// ============================================
function agregarDifusorBiflujo(x, z, H) {
  const grupo = new THREE.Group();
  grupo.position.set(x, H - 0.1, z);

  // Cuerpo rectangular con dos salidas opuestas (±X)
  const cuerpo = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.2, 0.55),
    new THREE.MeshStandardMaterial({
      color: 0x7c3aed, roughness: 0.35, metalness: 0.65,
      emissive: 0x3b0764, emissiveIntensity: 0.25,
    })
  );
  cuerpo.castShadow = true;
  grupo.add(cuerpo);

  // Lamas en ambas caras (±X)
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 3; i++) {
      const lama = new THREE.Mesh(
        new THREE.BoxGeometry(0.02, 0.025, 0.48),
        new THREE.MeshStandardMaterial({
          color: 0x94a3b8, roughness: 0.3, metalness: 0.85,
        })
      );
      lama.position.set(side * 0.46, -0.06 + i * 0.04, 0);
      grupo.add(lama);
    }
  }

  // Flechas de flujo en ambas direcciones (±X)
  for (let side = -1; side <= 1; side += 2) {
    for (let k = -1; k <= 1; k++) {
      const cono = new THREE.Mesh(
        new THREE.ConeGeometry(0.055, 0.3, 8),
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8, transparent: true, opacity: 0.6,
        })
      );
      cono.position.set(side * 0.7, 0, k * 0.14);
      cono.rotation.z = side > 0 ? -Math.PI / 2 : Math.PI / 2;
      grupo.add(cono);
    }
  }

  cuartoGroup.add(grupo);
}

// ============================================
//  DIFUSOR TOBERA ROTACIONAL
// ============================================
function agregarDifusorTobera(x, z, H) {
  const grupo = new THREE.Group();
  grupo.position.set(x, H - 0.18, z);

  const cuerpo = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.28, 0.3, 16),
    new THREE.MeshStandardMaterial({
      color: 0x0ea5e9, roughness: 0.35, metalness: 0.7,
      emissive: 0x075985, emissiveIntensity: 0.25,
    })
  );
  cuerpo.castShadow = true;
  grupo.add(cuerpo);

  // Abertura direccional (cono de flujo en +X)
  const cono = new THREE.Mesh(
    new THREE.ConeGeometry(0.15, 0.4, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8, transparent: true, opacity: 0.35,
      side: THREE.DoubleSide,
    })
  );
  cono.position.set(0.35, 0, 0);
  cono.rotation.z = -Math.PI / 2;
  grupo.add(cono);

  cuartoGroup.add(grupo);
}

// ============================================
//  EVAPORADOR DE PISO (2 ventiladores)
// ============================================
function agregarEvaporadorPiso(L, anchoIzq, anchoDer, H) {
  const grupoEvap = new THREE.Group();
  grupoEvap.name = "evaporadorPiso";

  const anchoMed = (anchoIzq + anchoDer) / 2;
  const evapW = Math.min(1.6, L * 0.25);
  const evapD = Math.min(0.7, anchoMed * 0.35);
  const evapH = 0.45;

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

  const marco = new THREE.Mesh(
    new THREE.BoxGeometry(evapW + 0.08, 0.05, evapD + 0.08),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8, roughness: 0.4, metalness: 0.7,
    })
  );
  marco.position.set(0, evapH + 0.025, 0);
  grupoEvap.add(marco);

  const radio = Math.min(evapD * 0.35, evapW * 0.18);
  const offsetX = evapW * 0.25;
  [-offsetX, offsetX].forEach((dx) => {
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
  const zMin = -Math.max(A, B) / 2;
  const sL = hacerSpriteTexto(`L = ${L.toFixed(2)} m`, "#38bdf8");
  sL.position.set(0, 0.35, zMin - 0.7);
  cuartoGroup.add(sL);

  const sA = hacerSpriteTexto(`A = ${A.toFixed(2)} m`, "#22c55e");
  sA.position.set(-L / 2 - 0.9, 0.35, 0);
  cuartoGroup.add(sA);

  const sB = hacerSpriteTexto(`B = ${B.toFixed(2)} m`, "#a855f7");
  sB.position.set(L / 2 + 0.9, 0.35, 0);
  cuartoGroup.add(sB);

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
//  CÁLCULO TÉRMICO + DIFUSORES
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
  const numDifInput = parseInt(document.getElementById("numDifusores").value) || 1;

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

  const numDif = numDifInput;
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
//  MINI-MAPA 2D (arrastrar puertas y difusores)
// ============================================
let minimapArrastre = null;

function dibujarMinimapa() {
  const canvas = document.getElementById("minimap");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const W = canvas.width, Hc = canvas.height;

  const L = parseFloat(document.getElementById("largo").value) || 7.10;
  const A = parseFloat(document.getElementById("anchoA").value) || 3.30;
  const B = parseFloat(document.getElementById("anchoB").value) || 1.80;
  const geo = getPoligonoPlanta(L, A, B);

  // Fondo
  ctx.fillStyle = "#0b1120";
  ctx.fillRect(0, 0, W, Hc);

  // Mapeo mundo (x: -L/2..L/2, z: -maxW/2..maxW/2) → canvas con margen
  const maxW = Math.max(A, B);
  const margin = 20;
  const scale = Math.min((W - margin * 2) / L, (Hc - margin * 2) / maxW);
  const offX = W / 2;
  const offY = Hc / 2;

  const toCanvas = (x, z) => [offX + x * scale, offY + z * scale];
  const toWorld = (cx, cy) => [(cx - offX) / scale, (cy - offY) / scale];

  // Polígono
  ctx.beginPath();
  geo.vertices.forEach(([x, z], i) => {
    const [cx, cy] = toCanvas(x, z);
    if (i === 0) ctx.moveTo(cx, cy);
    else ctx.lineTo(cx, cy);
  });
  ctx.closePath();
  ctx.fillStyle = "rgba(56, 189, 248, 0.12)";
  ctx.fill();
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Puertas (paredes izq x=-L/2 y der x=+L/2)
  const drawPuerta = (x, z, color = "#f59e0b") => {
    const [cx, cy] = toCanvas(x, z);
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = "#0b1120";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#0b1120";
    ctx.font = "bold 10px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("P", cx, cy);
  };

  drawPuerta(-L / 2, clamp(estado.puertaIzq.z, -A / 2 + 0.3, A / 2 - 0.3));
  drawPuerta(L / 2, clamp(estado.puertaDer.z, -B / 2 + 0.3, B / 2 - 0.3));

  // Difusores
  const numActivos = clamp(parseInt(document.getElementById("numDifusores").value) || 1, 1, 4);
  for (let i = 0; i < numActivos; i++) {
    const pos = estado.difusores[i];
    const x = clamp(pos.x, -L / 2 + 0.3, L / 2 - 0.3);
    const z = clamp(pos.z, -maxW / 2 + 0.3, maxW / 2 - 0.3);
    if (!puntoDentroPoligono(x, z, geo.vertices)) continue;
    const [cx, cy] = toCanvas(x, z);
    ctx.beginPath();
    ctx.arc(cx, cy, 9, 0, Math.PI * 2);
    ctx.fillStyle = "#a855f7";
    ctx.fill();
    ctx.strokeStyle = "#0b1120";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.font = "bold 10px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(i + 1), cx, cy);
  }

  // Leyenda
  ctx.fillStyle = "#94a3b8";
  ctx.font = "10px sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(`L=${L.toFixed(1)}m  A=${A.toFixed(1)}m  B=${B.toFixed(1)}m`, 8, Hc - 8);
}

// Convertir evento de mouse a coordenadas de mundo
function eventoAMundo(ev) {
  const canvas = document.getElementById("minimap");
  const rect = canvas.getBoundingClientRect();
  const cx = (ev.clientX - rect.left) * (canvas.width / rect.width);
  const cy = (ev.clientY - rect.top) * (canvas.height / rect.height);

  const L = parseFloat(document.getElementById("largo").value) || 7.10;
  const A = parseFloat(document.getElementById("anchoA").value) || 3.30;
  const B = parseFloat(document.getElementById("anchoB").value) || 1.80;
  const maxW = Math.max(A, B);
  const W = canvas.width, Hc = canvas.height;
  const margin = 20;
  const scale = Math.min((W - margin * 2) / L, (Hc - margin * 2) / maxW);
  const offX = W / 2, offY = Hc / 2;

  return [(cx - offX) / scale, (cy - offY) / scale];
}

function buscarElementoCercano(wx, wz) {
  const L = parseFloat(document.getElementById("largo").value) || 7.10;
  const A = parseFloat(document.getElementById("anchoA").value) || 3.30;
  const B = parseFloat(document.getElementById("anchoB").value) || 1.80;
  const maxW = Math.max(A, B);
  const radio = Math.max(L, maxW) * 0.06;

  // Puerta izq
  const dist = (x1, z1, x2, z2) => Math.hypot(x1 - x2, z1 - z2);
  let best = null, bestD = radio;

  // Puerta izq (x = -L/2)
  let d = dist(wx, wz, -L / 2, estado.puertaIzq.z);
  if (d < bestD) { bestD = d; best = { tipo: "puertaIzq" }; }

  // Puerta der (x = +L/2)
  d = dist(wx, wz, L / 2, estado.puertaDer.z);
  if (d < bestD) { bestD = d; best = { tipo: "puertaDer" }; }

  // Difusores
  const numActivos = clamp(parseInt(document.getElementById("numDifusores").value) || 1, 1, 4);
  for (let i = 0; i < numActivos; i++) {
    const p = estado.difusores[i];
    d = dist(wx, wz, p.x, p.z);
    if (d < bestD) { bestD = d; best = { tipo: "difusor", index: i }; }
  }

  return best;
}

function bindMinimap() {
  const canvas = document.getElementById("minimap");
  if (!canvas) return;

  canvas.addEventListener("mousedown", (ev) => {
    const [wx, wz] = eventoAMundo(ev);
    const target = buscarElementoCercano(wx, wz);
    if (target) {
      minimapArrastre = target;
      moverElemento(target, wx, wz);
    }
  });

  canvas.addEventListener("mousemove", (ev) => {
    if (!minimapArrastre) return;
    const [wx, wz] = eventoAMundo(ev);
    moverElemento(minimapArrastre, wx, wz);
  });

  window.addEventListener("mouseup", () => {
    minimapArrastre = null;
  });
}

function moverElemento(target, wx, wz) {
  const L = parseFloat(document.getElementById("largo").value) || 7.10;
  const A = parseFloat(document.getElementById("anchoA").value) || 3.30;
  const B = parseFloat(document.getElementById("anchoB").value) || 1.80;

  if (target.tipo === "puertaIzq") {
    const z = clamp(wz, -A / 2 + 0.3, A / 2 - 0.3);
    estado.puertaIzq.z = z;
    document.getElementById("puertaIzqZ").value = z.toFixed(2);
    document.getElementById("puertaIzqX").value = (-L / 2).toFixed(2);
  } else if (target.tipo === "puertaDer") {
    const z = clamp(wz, -B / 2 + 0.3, B / 2 - 0.3);
    estado.puertaDer.z = z;
    document.getElementById("puertaDerZ").value = z.toFixed(2);
    document.getElementById("puertaDerX").value = (L / 2).toFixed(2);
  } else if (target.tipo === "difusor") {
    const i = target.index;
    const maxW = Math.max(A, B);
    const x = clamp(wx, -L / 2 + 0.4, L / 2 - 0.4);
    const z = clamp(wz, -maxW / 2 + 0.3, maxW / 2 - 0.3);
    estado.difusores[i].x = x;
    estado.difusores[i].z = z;
    document.getElementById(`dif${i+1}X`).value = x.toFixed(2);
    document.getElementById(`dif${i+1}Z`).value = z.toFixed(2);
  }

  const Lc = parseFloat(document.getElementById("largo").value) || 7.10;
  const Ac = parseFloat(document.getElementById("anchoA").value) || 3.30;
  const Bc = parseFloat(document.getElementById("anchoB").value) || 1.80;
  const Hc = parseFloat(document.getElementById("alto").value) || 2.10;
  construirCuarto(Lc, Ac, Bc, Hc);
  calcular();
  dibujarMinimapa();
}

// ============================================
//  EVENTOS
// ============================================
function bindInputs() {
  ["largo", "anchoA", "anchoB", "alto"].forEach(id => {
    document.getElementById(id).addEventListener("input", () => {
      leerEstadoDesdeInputs();
      const L = parseFloat(document.getElementById("largo").value) || 7.10;
      const A = parseFloat(document.getElementById("anchoA").value) || 3.30;
      const B = parseFloat(document.getElementById("anchoB").value) || 1.80;
      const H = parseFloat(document.getElementById("alto").value) || 2.10;
      construirCuarto(L, A, B, H);
      calcular();
      dibujarMinimapa();
    });
  });

  const otros = [
    "puertaIzqX", "puertaIzqZ", "puertaDerX", "puertaDerZ",
    "dif1X", "dif1Z", "dif2X", "dif2Z", "dif3X", "dif3Z", "dif4X", "dif4Z",
    "numDifusores", "tipoDifusor", "velDifusor", "deltaTaire",
    "tint", "text", "hr", "aislamiento", "espesor", "producto",
    "masa", "personas", "luces", "potluz", "motores", "seguridad",
  ];
  otros.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener("input", () => {
      leerEstadoDesdeInputs();
      const L = parseFloat(document.getElementById("largo").value) || 7.10;
      const A = parseFloat(document.getElementById("anchoA").value) || 3.30;
      const B = parseFloat(document.getElementById("anchoB").value) || 1.80;
      const H = parseFloat(document.getElementById("alto").value) || 2.10;
      construirCuarto(L, A, B, H);
      calcular();
      dibujarMinimapa();
    });
  });

  document.getElementById("btnCalcular").addEventListener("click", () => {
    leerEstadoDesdeInputs();
    const L = parseFloat(document.getElementById("largo").value) || 7.10;
    const A = parseFloat(document.getElementById("anchoA").value) || 3.30;
    const B = parseFloat(document.getElementById("anchoB").value) || 1.80;
    const H = parseFloat(document.getElementById("alto").value) || 2.10;
    construirCuarto(L, A, B, H);
    calcular();
    dibujarMinimapa();
  });

  bindMinimap();
}

// ============================================
//  INICIO
// ============================================
window.addEventListener("DOMContentLoaded", () => {
  init3D();
  bindInputs();
  leerEstadoDesdeInputs();
  dibujarMinimapa();
});
