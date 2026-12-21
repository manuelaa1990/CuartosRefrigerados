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
function psat(T) { return 0.61078 * Math.exp((17.27 * T) / (T + 237.3)); }
function humedadAbs(T, HR) {
  const P = 101.325;
  const pv = (HR / 100) * psat(T);
  return (0.62198 * pv) / (P - pv);
}
function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
function dist2D(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }

// ============================================
//  POLÍGONO LIBRE DE 4 VÉRTICES (X, Z)
//  Orden: V1(inf-izq), V2(inf-der), V3(sup-der), V4(sup-izq)
// ============================================
function getVerticesActuales() {
  return [
    [parseFloat(document.getElementById("v1x").value) || -3.55, parseFloat(document.getElementById("v1z").value) || -1.65],
    [parseFloat(document.getElementById("v2x").value) ||  3.55, parseFloat(document.getElementById("v2z").value) || -0.90],
    [parseFloat(document.getElementById("v3x").value) ||  3.55, parseFloat(document.getElementById("v3z").value) ||  0.90],
    [parseFloat(document.getElementById("v4x").value) || -3.55, parseFloat(document.getElementById("v4z").value) ||  1.65],
  ];
}

function setVerticesInputs(verts) {
  const ids = ["v1", "v2", "v3", "v4"];
  verts.forEach(([x, z], i) => {
    document.getElementById(`${ids[i]}x`).value = x.toFixed(2);
    document.getElementById(`${ids[i]}z`).value = z.toFixed(2);
  });
}

// Calcula área (shoelace), perímetro, centroide, bounding box
function geometriaPoligono(verts) {
  let area = 0, perimetro = 0;
  const n = verts.length;
  let cx = 0, cz = 0;
  for (let i = 0; i < n; i++) {
    const [x1, z1] = verts[i];
    const [x2, z2] = verts[(i + 1) % n];
    area += x1 * z2 - x2 * z1;
    perimetro += Math.hypot(x2 - x1, z2 - z1);
    cx += (x1 + x2) * (x1 * z2 - x2 * z1);
    cz += (z1 + z2) * (x1 * z2 - x2 * z1);
  }
  const A = Math.abs(area) / 2;
  if (Math.abs(area) > 1e-6) {
    cx = cx / (6 * (area / 2));
    cz = cz / (6 * (area / 2));
  } else {
    cx = verts.reduce((s, v) => s + v[0], 0) / n;
    cz = verts.reduce((s, v) => s + v[1], 0) / n;
  }

  // bounding box
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  verts.forEach(([x, z]) => {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  });

  // Detectar si es rectangular (4 vértices alineados)
  const [v1, v2, v3, v4] = verts;
  const esRect = (
    Math.abs(v1[0] - v4[0]) < 1e-3 && Math.abs(v2[0] - v3[0]) < 1e-3 &&
    Math.abs(v1[1] - v2[1]) < 1e-3 && Math.abs(v3[1] - v4[1]) < 1e-3
  );

  return {
    area: A,
    perimetro,
    centroide: [cx, cz],
    bbox: { minX, maxX, minZ, maxZ },
    esRect,
    anchoIzq: Math.abs(v4[1] - v1[1]),
    anchoDer: Math.abs(v3[1] - v2[1]),
    largo: (maxX - minX),
  };
}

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
//  ESTADO
// ============================================
const estado = {
  puertaIzq: { z: 0 },
  puertaDer: { z: 0 },
  difusores: [
    { x: -2.0, z: 0.5 },
    { x:  2.0, z: -0.2 },
    { x: 0, z: 0 },
    { x: 0, z: 0 },
  ],
  zoomMinimap: 1.0,
  // En el minimapa mostramos las coordenadas relativas al centroide del polígono
  // para que las paredes no "salten" al editar un vértice.
  offsetVista: null,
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
  dir.shadow.camera.left = -30; dir.shadow.camera.right = 30;
  dir.shadow.camera.top = 30; dir.shadow.camera.bottom = -30;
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
  reconstruirTodo();
  dibujarMinimapa();
}

function onResize() {
  const container = document.getElementById("canvas3d");
  const w = container.clientWidth, h = container.clientHeight;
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
//  LEER ESTADO
// ============================================
function leerEstadoDesdeInputs() {
  estado.puertaIzq.z = parseFloat(document.getElementById("puertaIzqZ").value) || 0;
  estado.puertaDer.z = parseFloat(document.getElementById("puertaDerZ").value) || 0;
  for (let i = 0; i < 4; i++) {
    estado.difusores[i].x = parseFloat(document.getElementById(`dif${i+1}X`).value) || 0;
    estado.difusores[i].z = parseFloat(document.getElementById(`dif${i+1}Z`).value) || 0;
  }
}

// ============================================
//  RECONSTRUIR TODO (3D + resultados + minimapa)
// ============================================
function reconstruirTodo() {
  const verts = getVerticesActuales();
  const H = parseFloat(document.getElementById("alto").value) || 2.10;
  construirCuarto(verts, H);
  calcular(verts, H);
  actualizarTags(verts, H);
  dibujarMinimapa();
}

function actualizarTags(verts, H) {
  const g = geometriaPoligono(verts);
  document.getElementById("tagL").textContent = `L: ${g.largo.toFixed(2)} m`;
  document.getElementById("tagWA").textContent = `A: ${g.anchoIzq.toFixed(2)} m`;
  document.getElementById("tagWB").textContent = `B: ${g.anchoDer.toFixed(2)} m`;
  document.getElementById("tagH").textContent = `H: ${H.toFixed(2)} m`;
  document.getElementById("shapeBadge").textContent =
    g.esRect ? "Rectangular" : "Polígono libre (4 paredes)";
}

// ============================================
//  CONSTRUIR CUARTO 3D A PARTIR DE VÉRTICES
// ============================================
function construirCuarto(verts, H) {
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
  const g = geometriaPoligono(verts);
  // Centrar el polígono en su centroide para que la escena quede equilibrada
  const [cx, cz] = g.centroide;
  const vertsCentrados = verts.map(([x, z]) => [x - cx, z - cz]);

  const shape = new THREE.Shape();
  vertsCentrados.forEach(([x, z], i) => {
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

  // PAREDES (extrusión)
  const extrudeGeo = new THREE.ExtrudeGeometry(shape, { depth: H, bevelEnabled: false });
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

  agregarAristasLimpias(vertsCentrados, H);
  agregarPuertas(vertsCentrados, verts, H);
  agregarDifusores(vertsCentrados, verts, H);
  cuartoGroup.add(crearParticulasFrio(vertsCentrados, H));
  agregarEtiquetasDimensiones(vertsCentrados, H, g);

  scene.add(cuartoGroup);

  const maxDim = Math.max(g.largo, g.anchoIzq, g.anchoDer, H);
  const size = maxDim;
  const dist = size * 1.75;
  camera.position.set(dist * 0.75, dist * 0.75, dist);
  controls.target.set(0, H / 2, 0);
  controls.update();
  controls.maxDistance = size * 6;
  controls.minDistance = size * 0.8;

  return { vertsCentrados, cx, cz };
}

function agregarAristasLimpias(vertsCentrados, H) {
  const points = [];
  const n = vertsCentrados.length;
  for (let i = 0; i < n; i++) {
    const [x1, z1] = vertsCentrados[i];
    const [x2, z2] = vertsCentrados[(i + 1) % n];
    points.push(new THREE.Vector3(x1, 0.02, z1), new THREE.Vector3(x2, 0.02, z2));
    points.push(new THREE.Vector3(x1, H, z1), new THREE.Vector3(x2, H, z2));
    points.push(new THREE.Vector3(x1, 0.02, z1), new THREE.Vector3(x1, H, z1));
  }
  const geoLine = new THREE.BufferGeometry().setFromPoints(points);
  cuartoGroup.add(new THREE.LineSegments(geoLine, new THREE.LineBasicMaterial({ color: 0x38bdf8 })));
}

function agregarPuertas(vertsCentrados, vertsOriginales, H) {
  // Pared izquierda: vértice V1 → V4 (arista 0: de V1 a V4)
  // Pared derecha:   vértice V2 → V3 (arista 1: de V2 a V3)
  const puertaMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b, roughness: 0.3, metalness: 0.7,
    emissive: 0x451a03, emissiveIntensity: 0.35,
  });
  const pH = Math.min(H * 0.78, 2.0);

  function paredVertical(idxA, idxB, zInput) {
    const a = vertsCentrados[idxA];
    const b = vertsCentrados[idxB];
    // Punto medio de la arista
    const mx = (a[0] + b[0]) / 2;
    const mz = (a[1] + b[1]) / 2;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    const ux = dx / len, uz = dz / len;

    // Desplazamiento a lo largo de la pared según zInput (en coords originales)
    const zClamped = clamp(zInput, -len / 2 + 0.4, len / 2 - 0.4);
    const px = mx + ux * zClamped;
    const pz = mz + uz * zClamped;

    const puertaW = Math.min(1.1, len * 0.4);
    const puerta = new THREE.Mesh(new THREE.BoxGeometry(puertaW, pH, 0.08), puertaMat);
    puerta.position.set(px, pH / 2, pz);
    puerta.rotation.y = Math.atan2(dz, dx);
    puerta.castShadow = true;
    cuartoGroup.add(puerta);
  }

  // Arista izquierda: V4 → V1 (índices 3 → 0)
  paredVertical(3, 0, estado.puertaIzq.z);
  // Arista derecha: V2 → V3 (índices 1 → 2)
  paredVertical(1, 2, estado.puertaDer.z);
}

function agregarDifusores(vertsCentrados, vertsOriginales, H) {
  const tipo = document.getElementById("tipoDifusor").value;
  const numActivos = clamp(parseInt(document.getElementById("numDifusores").value) || 1, 1, 4);
  const g = geometriaPoligono(vertsOriginales);
  const [cx, cz] = g.centroide;

  if (tipo === "piso") { agregarEvaporadorPiso(vertsCentrados, H); return; }

  for (let i = 0; i < numActivos; i++) {
    const pos = estado.difusores[i];
    // Coordenadas del difusor son globales; las convertimos a centradas
    const xc = pos.x - cx;
    const zc = pos.z - cz;
    if (!puntoDentroPoligono(pos.x, pos.z, vertsOriginales)) continue;
    if (tipo === "bajoperfil") agregarDifusorBajoPerfil(xc, zc, H);
    else if (tipo === "biflujo") agregarDifusorBiflujo(xc, zc, H);
    else if (tipo === "tobera") agregarDifusorTobera(xc, zc, H);
  }
}

function agregarDifusorBajoPerfil(x, z, H) {
  const grupo = new THREE.Group();
  grupo.position.set(x, H - 0.09, z);
  const cuerpo = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.16, 0.45),
    new THREE.MeshStandardMaterial({
      color: 0x1e40af, roughness: 0.35, metalness: 0.65,
      emissive: 0x1e3a8a, emissiveIntensity: 0.2,
    })
  );
  cuerpo.castShadow = true;
  grupo.add(cuerpo);
  for (let i = 0; i < 4; i++) {
    const lama = new THREE.Mesh(
      new THREE.BoxGeometry(0.02, 0.02, 0.4),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.85 })
    );
    lama.position.set(0.61, -0.05 + i * 0.035, 0);
    grupo.add(lama);
  }
  for (let k = -1; k <= 1; k++) {
    const cono = new THREE.Mesh(
      new THREE.ConeGeometry(0.06, 0.32, 8),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.6 })
    );
    cono.position.set(0.85, 0, k * 0.13);
    cono.rotation.z = -Math.PI / 2;
    grupo.add(cono);
  }
  cuartoGroup.add(grupo);
}

function agregarDifusorBiflujo(x, z, H) {
  const grupo = new THREE.Group();
  grupo.position.set(x, H - 0.1, z);
  const cuerpo = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.2, 0.55),
    new THREE.MeshStandardMaterial({
      color: 0x7c3aed, roughness: 0.35, metalness: 0.65,
      emissive: 0x3b0764, emissiveIntensity: 0.25,
    })
  );
  cuerpo.castShadow = true;
  grupo.add(cuerpo);
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 3; i++) {
      const lama = new THREE.Mesh(
        new THREE.BoxGeometry(0.02, 0.025, 0.48),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.85 })
      );
      lama.position.set(side * 0.46, -0.06 + i * 0.04, 0);
      grupo.add(lama);
    }
    for (let k = -1; k <= 1; k++) {
      const cono = new THREE.Mesh(
        new THREE.ConeGeometry(0.055, 0.3, 8),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.6 })
      );
      cono.position.set(side * 0.7, 0, k * 0.14);
      cono.rotation.z = side > 0 ? -Math.PI / 2 : Math.PI / 2;
      grupo.add(cono);
    }
  }
  cuartoGroup.add(grupo);
}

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
  const cono = new THREE.Mesh(
    new THREE.ConeGeometry(0.15, 0.4, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
  );
  cono.position.set(0.35, 0, 0);
  cono.rotation.z = -Math.PI / 2;
  grupo.add(cono);
  cuartoGroup.add(grupo);
}

function agregarEvaporadorPiso(vertsCentrados, H) {
  const grupoEvap = new THREE.Group();
  const evapW = 1.6, evapD = 0.7, evapH = 0.45;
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
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.4, metalness: 0.7 })
  );
  marco.position.set(0, evapH + 0.025, 0);
  grupoEvap.add(marco);
  const radio = Math.min(evapD * 0.35, evapW * 0.18);
  const offsetX = evapW * 0.25;
  [-offsetX, offsetX].forEach((dx) => {
    const anillo = new THREE.Mesh(
      new THREE.TorusGeometry(radio, 0.025, 8, 24),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0284c7, emissiveIntensity: 0.6, roughness: 0.4, metalness: 0.6 })
    );
    anillo.rotation.x = Math.PI / 2;
    anillo.position.set(dx, evapH + 0.06, 0);
    grupoEvap.add(anillo);
    for (let i = 0; i < 4; i++) {
      const aspa = new THREE.Mesh(
        new THREE.BoxGeometry(radio * 1.6, 0.01, 0.06),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.8 })
      );
      aspa.position.set(dx, evapH + 0.07, 0);
      aspa.rotation.y = (Math.PI / 4) * i;
      grupoEvap.add(aspa);
    }
    for (let k = -1; k <= 1; k++) {
      const cono = new THREE.Mesh(
        new THREE.ConeGeometry(0.05, 0.28, 8),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65 })
      );
      cono.position.set(dx + k * 0.18, evapH + 0.35, 0);
      grupoEvap.add(cono);
    }
  });
  grupoEvap.position.set(0, 0.02, 0);
  cuartoGroup.add(grupoEvap);
}

function hacerSpriteTexto(texto, color = "#38bdf8") {
  const canvas = document.createElement("canvas");
  canvas.width = 256; canvas.height = 64;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "rgba(11,17,32,0.85)";
  ctx.fillRect(0, 0, 256, 64);
  ctx.font = "bold 32px system-ui, sans-serif";
  ctx.fillStyle = color;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(texto, 128, 32);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sprite.scale.set(1.6, 0.4, 1);
  return sprite;
}

function agregarEtiquetasDimensiones(vertsCentrados, H, g) {
  const { minX, maxX, minZ, maxZ } = g.bbox;
  const cx = g.centroide[0], cz = g.centroide[1];
  const centerX = (minX + maxX) / 2 - cx;
  const minZc = minZ - cz;
  const maxXc = maxX - cx;

  const sL = hacerSpriteTexto(`L = ${g.largo.toFixed(2)} m`, "#38bdf8");
  sL.position.set(centerX, 0.35, minZc - 0.7); cuartoGroup.add(sL);

  const sA = hacerSpriteTexto(`A = ${g.anchoIzq.toFixed(2)} m`, "#22c55e");
  sA.position.set(minX - cx - 0.8, 0.35, 0); cuartoGroup.add(sA);

  const sB = hacerSpriteTexto(`B = ${g.anchoDer.toFixed(2)} m`, "#a855f7");
  sB.position.set(maxXc + 0.9, 0.35, 0); cuartoGroup.add(sB);

  const sH = hacerSpriteTexto(`H = ${H.toFixed(2)} m`, "#f59e0b");
  sH.position.set(maxXc + 0.8, H / 2, minZc - 0.5); cuartoGroup.add(sH);
}

function crearParticulasFrio(vertsCentrados, H) {
  const count = 130;
  const positions = new Float32Array(count * 3);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  vertsCentrados.forEach(([x, z]) => {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  });
  for (let i = 0; i < count; i++) {
    positions[i * 3]     = minX + Math.random() * (maxX - minX);
    positions[i * 3 + 1] = 0.2 + Math.random() * (H - 0.3);
    positions[i * 3 + 2] = minZ + Math.random() * (maxZ - minZ);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  return new THREE.Points(geo, new THREE.PointsMaterial({
    color: 0x93c5fd, size: 0.06, transparent: true, opacity: 0.55, depthWrite: false,
  }));
}

// ============================================
//  CÁLCULO
// ============================================
function calcular(verts, H) {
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
  const numDif = parseInt(document.getElementById("numDifusores").value) || 1;

  const g = geometriaPoligono(verts);
  const area = g.area;
  const perimetro = g.perimetro;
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

  const caudal_m3_h = (Q_seg / (RHO_AIRE * CP_AIRE * 1000 * deltaTaire)) * 3600;
  const caudal_m3_s = caudal_m3_h / 3600;
  const areaDescargaTotal = caudal_m3_s / velDif;
  const areaPorDifusor = areaDescargaTotal / numDif;
  const ladoDifusor = Math.sqrt(areaPorDifusor);
  const alcance = ladoDifusor * 20;

  const velMin = 1.5, velMax = 3.5;
  let alertaVel = "";
  if (velDif < velMin) alertaVel = "⚠️ Velocidad baja: riesgo de estratificación.";
  else if (velDif > velMax) alertaVel = "⚠️ Velocidad alta: ruido y corrientes de aire.";

  const dimPerp = Math.min(g.largo, Math.max(g.anchoIzq, g.anchoDer));
  let alertaAlcance = "";
  if (alcance > dimPerp * 1.2) alertaAlcance = "⚠️ Alcance excesivo: posible cortocircuito.";
  else if (alcance < dimPerp * 0.3) alertaAlcance = "⚠️ Alcance corto: mala distribución.";

  const capUtil = Math.round(area * H * 160);
  const tipo = document.getElementById("tipoDifusor").value;

  const r = document.getElementById("resultados");
  r.innerHTML = `
    <h2>📊 Resultados</h2>
    <div class="section-title">Geometría (polígono libre)</div>
    <div class="result-item"><span>Forma</span><span>${g.esRect ? "Rectangular" : "Polígono 4 paredes"}</span></div>
    <div class="result-item"><span>Área en planta</span><span>${area.toFixed(2)} m²</span></div>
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
    <div class="result-item"><span>Tipo</span><span>${tipo}</span></div>
    <div class="result-item"><span>Caudal de aire</span><span>${caudal_m3_h.toFixed(0)} m³/h</span></div>
    <div class="result-item"><span>Nº difusores</span><span>${numDif}</span></div>
    <div class="result-item"><span>Área descarga total</span><span>${areaDescargaTotal.toFixed(3)} m²</span></div>
    <div class="result-item"><span>Área por difusor</span><span>${areaPorDifusor.toFixed(3)} m²</span></div>
    <div class="result-item"><span>Lado equivalente</span><span>${(ladoDifusor*100).toFixed(0)} cm</span></div>
    <div class="result-item"><span>Velocidad descarga</span><span>${velDif.toFixed(1)} m/s</span></div>
    <div class="result-item"><span>Alcance (throw)</span><span>${alcance.toFixed(1)} m</span></div>
    ${alertaVel ? `<p class="warn">${alertaVel}</p>` : ""}
    ${alertaAlcance ? `<p class="warn">${alertaAlcance}</p>` : ""}

    <div class="section-title">Recomendaciones</div>
    <div class="result-item"><span>Espesor rec.</span><span>${espesorRec} mm</span></div>
    <div class="result-item"><span>ΔT int-ext</span><span>${deltaT.toFixed(1)} K</span></div>
    <div class="result-item"><span>Vel. óptima</span><span>1.5 – 3.5 m/s</span></div>
    <div class="result-item"><span>Throw óptimo</span><span>0.3–1.2 × dim</span></div>
    <p class="warn">⚠️ Cálculo orientativo. Verifica con software especializado (CoolPack, Bitzer, Danfoss) y normativa local antes de comprar equipos.</p>
  `;

  const badge = document.getElementById("difusorBadge");
  badge.textContent = `🌀 ${numDif} × ${tipo} · ${caudal_m3_h.toFixed(0)} m³/h`;
  badge.classList.remove("difusor-ok", "difusor-warn");
  if (velDif >= velMin && velDif <= velMax) badge.classList.add("difusor-ok");
  else badge.classList.add("difusor-warn");
}

// ============================================
//  MINI-MAPA INTERACTIVO CON PAREDES INDEPENDIENTES
// ============================================
let arrastre = null;

function getTransformMinimap(canvas) {
  const verts = getVerticesActuales();
  const g = geometriaPoligono(verts);
  const { minX, maxX, minZ, maxZ } = g.bbox;
  const W = canvas.width, Hc = canvas.height;
  const margin = 30;
  const spanX = Math.max(0.5, maxX - minX);
  const spanZ = Math.max(0.5, maxZ - minZ);
  const baseScale = Math.min((W - margin * 2) / spanX, (Hc - margin * 2) / spanZ);
  const scale = baseScale * estado.zoomMinimap;
  const midX = (minX + maxX) / 2;
  const midZ = (minZ + maxZ) / 2;
  const offX = W / 2;
  const offY = Hc / 2;
  return { scale, offX, offY, midX, midZ };
}

function mundoACanvas(x, z, tr) {
  return [tr.offX + (x - tr.midX) * tr.scale, tr.offY + (z - tr.midZ) * tr.scale];
}
function canvasAMundo(cx, cy, tr) {
  return [(cx - tr.offX) / tr.scale + tr.midX, (cy - tr.offY) / tr.scale + tr.midZ];
}

function dibujarMinimapa() {
  const canvas = document.getElementById("minimap");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const W = canvas.width, Hc = canvas.height;
  const verts = getVerticesActuales();
  const g = geometriaPoligono(verts);
  const tr = getTransformMinimap(canvas);

  ctx.fillStyle = "#0b1120";
  ctx.fillRect(0, 0, W, Hc);

  // Cuadrícula suave
  ctx.strokeStyle = "rgba(51,65,85,0.4)";
  ctx.lineWidth = 1;
  for (let i = 0; i <= 10; i++) {
    const y = (Hc / 10) * i;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    const x = (W / 10) * i;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, Hc); ctx.stroke();
  }

  // Polígono
  ctx.beginPath();
  verts.forEach(([x, z], i) => {
    const [cx, cy] = mundoACanvas(x, z, tr);
    if (i === 0) ctx.moveTo(cx, cy);
    else ctx.lineTo(cx, cy);
  });
  ctx.closePath();
  ctx.fillStyle = "rgba(56, 189, 248, 0.15)";
  ctx.fill();
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Puertas (sobre aristas V1→V4 y V2→V3)
  function drawPuerta(pA, pB, zParam) {
    const dx = pB[0] - pA[0], dz = pB[1] - pA[1];
    const len = Math.hypot(dx, dz);
    const ux = dx / len, uz = dz / len;
    const mx = (pA[0] + pB[0]) / 2 + ux * clamp(zParam, -len / 2 + 0.3, len / 2 - 0.3);
    const mz = (pA[1] + pB[1]) / 2 + uz * clamp(zParam, -len / 2 + 0.3, len / 2 - 0.3);
    const [cx, cy] = mundoACanvas(mx, mz, tr);
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fillStyle = "#f59e0b";
    ctx.fill();
    ctx.strokeStyle = "#0b1120"; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = "#0b1120"; ctx.font = "bold 10px sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("P", cx, cy);
  }
  // Izquierda = arista V4 → V1 (verts[3] → verts[0])
  drawPuerta(verts[3], verts[0], estado.puertaIzq.z);
  // Derecha = arista V2 → V3 (verts[1] → verts[2])
  drawPuerta(verts[1], verts[2], estado.puertaDer.z);

  // Difusores
  const numActivos = clamp(parseInt(document.getElementById("numDifusores").value) || 1, 1, 4);
  for (let i = 0; i < numActivos; i++) {
    const p = estado.difusores[i];
    if (!puntoDentroPoligono(p.x, p.z, verts)) continue;
    const [cx, cy] = mundoACanvas(p.x, p.z, tr);
    ctx.beginPath();
    ctx.arc(cx, cy, 9, 0, Math.PI * 2);
    ctx.fillStyle = "#a855f7";
    ctx.fill();
    ctx.strokeStyle = "#0b1120"; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = "#fff"; ctx.font = "bold 10px sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(String(i + 1), cx, cy);
  }

  // Handles de aristas (punto medio) — tiradores verdes
  for (let i = 0; i < 4; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % 4];
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    const [cx, cy] = mundoACanvas(mx, mz, tr);
    ctx.beginPath();
    ctx.arc(cx, cy, 6, 0, Math.PI * 2);
    ctx.fillStyle = "#22c55e";
    ctx.fill();
    ctx.strokeStyle = "#0b1120"; ctx.lineWidth = 1.5; ctx.stroke();
  }

  // Handles de esquinas — tiradores celestes
  verts.forEach(([x, z], i) => {
    const [cx, cy] = mundoACanvas(x, z, tr);
    ctx.beginPath();
    ctx.arc(cx, cy, 7, 0, Math.PI * 2);
    ctx.fillStyle = "#38bdf8";
    ctx.fill();
    ctx.strokeStyle = "#0b1120"; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = "#0b1120"; ctx.font = "bold 9px sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(`V${i + 1}`, cx, cy);
  });

  // Leyenda
  ctx.fillStyle = "#94a3b8"; ctx.font = "10px sans-serif";
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  ctx.fillText(`Área ${g.area.toFixed(1)} m² · Perím ${g.perimetro.toFixed(1)} m · Zoom ${estado.zoomMinimap.toFixed(1)}x`, 8, Hc - 8);
}

function eventoAMundo(ev) {
  const canvas = document.getElementById("minimap");
  const rect = canvas.getBoundingClientRect();
  const cx = (ev.clientX - rect.left) * (canvas.width / rect.width);
  const cy = (ev.clientY - rect.top) * (canvas.height / rect.height);
  const tr = getTransformMinimap(canvas);
  return canvasAMundo(cx, cy, tr);
}

function buscarCercano(wx, wz) {
  const verts = getVerticesActuales();
  const canvas = document.getElementById("minimap");
  const tr = getTransformMinimap(canvas);
  const radio = 12 / tr.scale;

  let best = null, bestD = radio;

  // Esquinas (V1..V4)
  verts.forEach(([x, z], i) => {
    const d = dist2D([wx, wz], [x, z]);
    if (d < bestD) { bestD = d; best = { tipo: "vertice", index: i }; }
  });

  // Paredes (punto medio de arista) — mover pared completa
  for (let i = 0; i < 4; i++) {
    const a = verts[i], b = verts[(i + 1) % 4];
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    const d = dist2D([wx, wz], [mx, mz]);
    if (d < bestD) { bestD = d; best = { tipo: "pared", index: i }; }
  }

  // Puertas
  // Izq: arista V4→V1 → verts[3] a verts[0]
  {
    const a = verts[3], b = verts[0];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    const ux = dx / len, uz = dz / len;
    const off = clamp(estado.puertaIzq.z, -len / 2 + 0.3, len / 2 - 0.3);
    const px = (a[0] + b[0]) / 2 + ux * off;
    const pz = (a[1] + b[1]) / 2 + uz * off;
    const d = dist2D([wx, wz], [px, pz]);
    if (d < bestD) { bestD = d; best = { tipo: "puertaIzq" }; }
  }
  // Der: arista V2→V3 → verts[1] a verts[2]
  {
    const a = verts[1], b = verts[2];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    const ux = dx / len, uz = dz / len;
    const off = clamp(estado.puertaDer.z, -len / 2 + 0.3, len / 2 - 0.3);
    const px = (a[0] + b[0]) / 2 + ux * off;
    const pz = (a[1] + b[1]) / 2 + uz * off;
    const d = dist2D([wx, wz], [px, pz]);
    if (d < bestD) { bestD = d; best = { tipo: "puertaDer" }; }
  }

  // Difusores
  const numActivos = clamp(parseInt(document.getElementById("numDifusores").value) || 1, 1, 4);
  for (let i = 0; i < numActivos; i++) {
    const p = estado.difusores[i];
    const d = dist2D([wx, wz], [p.x, p.z]);
    if (d < bestD) { bestD = d; best = { tipo: "difusor", index: i }; }
  }
  return best;
}

function moverElemento(target, wx, wz) {
  const verts = getVerticesActuales();

  if (target.tipo === "vertice") {
    const i = target.index;
    // Limitar a rango razonable
    const nx = clamp(wx, -20, 20);
    const nz = clamp(wz, -20, 20);
    verts[i] = [nx, nz];
    setVerticesInputs(verts);
  } else if (target.tipo === "pared") {
    // Mover toda la pared (ambos vértices de la arista) manteniendo su dirección
    const i = target.index;
    const a = verts[i];
    const b = verts[(i + 1) % 4];
    const ax0 = a[0], az0 = a[1];
    const dx = wx - ax0, dz = wz - az0;
    // Desplazamos los dos vértices de la arista con el mismo delta
    // pero como usamos el punto medio como referencia, aplicamos
    // desplazamiento desde la posición previa del mouse:
    // Simplificación: trasladamos la arista de modo que su punto medio siga al mouse.
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    const deltaX = wx - mx, deltaZ = wz - mz;
    // Nuevos puntos
    const aNew = [clamp(a[0] + deltaX, -20, 20), clamp(a[1] + deltaZ, -20, 20)];
    const bNew = [clamp(b[0] + deltaX, -20, 20), clamp(b[1] + deltaZ, -20, 20)];
    verts[i] = aNew;
    verts[(i + 1) % 4] = bNew;
    setVerticesInputs(verts);
  } else if (target.tipo === "puertaIzq") {
    const a = verts[3], b = verts[0];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    const ux = dx / len, uz = dz / len;
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    const proj = (wx - mx) * ux + (wz - mz) * uz;
    const zVal = clamp(proj, -len / 2 + 0.3, len / 2 - 0.3);
    estado.puertaIzq.z = zVal;
    document.getElementById("puertaIzqZ").value = zVal.toFixed(2);
  } else if (target.tipo === "puertaDer") {
    const a = verts[1], b = verts[2];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    const ux = dx / len, uz = dz / len;
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    const proj = (wx - mx) * ux + (wz - mz) * uz;
    const zVal = clamp(proj, -len / 2 + 0.3, len / 2 - 0.3);
    estado.puertaDer.z = zVal;
    document.getElementById("puertaDerZ").value = zVal.toFixed(2);
  } else if (target.tipo === "difusor") {
    const i = target.index;
    const g = geometriaPoligono(verts);
    const x = clamp(wx, g.bbox.minX + 0.3, g.bbox.maxX - 0.3);
    const z = clamp(wz, g.bbox.minZ + 0.3, g.bbox.maxZ - 0.3);
    estado.difusores[i].x = x;
    estado.difusores[i].z = z;
    document.getElementById(`dif${i+1}X`).value = x.toFixed(2);
    document.getElementById(`dif${i+1}Z`).value = z.toFixed(2);
  }

  reconstruirTodo();
}

function bindMinimap() {
  const canvas = document.getElementById("minimap");
  if (!canvas) return;

  canvas.addEventListener("mousedown", (ev) => {
    const [wx, wz] = eventoAMundo(ev);
    const target = buscarCercano(wx, wz);
    if (target) {
      arrastre = target;
      canvas.style.cursor = "grabbing";
      moverElemento(target, wx, wz);
    }
  });

  canvas.addEventListener("mousemove", (ev) => {
    if (!arrastre) {
      const [wx, wz] = eventoAMundo(ev);
      const target = buscarCercano(wx, wz);
      canvas.style.cursor = target ? "grab" : "default";
      return;
    }
    const [wx, wz] = eventoAMundo(ev);
    moverElemento(arrastre, wx, wz);
  });

  window.addEventListener("mouseup", () => {
    arrastre = null;
    canvas.style.cursor = "default";
  });

  canvas.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    const delta = ev.deltaY > 0 ? -0.1 : 0.1;
    estado.zoomMinimap = clamp(estado.zoomMinimap + delta, 0.5, 3.0);
    dibujarMinimapa();
  }, { passive: false });
}

// ============================================
//  EVENTOS GENERALES
// ============================================
function bindInputs() {
  // Vértices
  ["v1x", "v1z", "v2x", "v2z", "v3x", "v3z", "v4x", "v4z"].forEach(id => {
    document.getElementById(id).addEventListener("input", reconstruirTodo);
  });

  // Alto
  document.getElementById("alto").addEventListener("input", reconstruirTodo);

  // Otros parámetros
  const otros = [
    "puertaIzqZ", "puertaDerZ",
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
      reconstruirTodo();
    });
  });

  document.getElementById("btnCalcular").addEventListener("click", () => {
    leerEstadoDesdeInputs();
    reconstruirTodo();
  });

  // Botón: reset a forma rectangular
  document.getElementById("btnResetForma").addEventListener("click", () => {
    setVerticesInputs([
      [-3.55, -1.65],
      [ 3.55, -1.65],
      [ 3.55,  1.65],
      [-3.55,  1.65],
    ]);
    reconstruirTodo();
  });

  bindMinimap();
}

window.addEventListener("DOMContentLoaded", () => {
  init3D();
  bindInputs();
  leerEstadoDesdeInputs();
  reconstruirTodo();
});
