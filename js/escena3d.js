/* ============================================================
   escena3d.js — visor Three.js
   El dibujo del minimapa usa Y hacia abajo; el 3D usa Z = Y,
   por eso el Shape se construye con (x, -y) y se rota -90° en X.
   ============================================================ */

let scene, camera, renderer, controls;
let cuartoGroup = null;
let autoRotate = false;
let vistaEncuadrada = 0;

function init3D() {
  const container = document.getElementById("canvas3d");
  if (!container || typeof THREE === "undefined") return;

  scene = new THREE.Scene();
  const w = container.clientWidth || 800;
  const h = container.clientHeight || 600;

  camera = new THREE.PerspectiveCamera(50, w / h, 0.05, 1000);
  camera.position.set(9, 6, 11);

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setSize(w, h);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  container.appendChild(renderer.domElement);

  controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 1;
  controls.maxDistance = 60;
  controls.maxPolarAngle = Math.PI / 2 + 0.15;
  controls.autoRotate = autoRotate;
  controls.autoRotateSpeed = 1.0;

  scene.add(new THREE.AmbientLight(0xffffff, 0.75));
  const dir = new THREE.DirectionalLight(0xffffff, 0.85);
  dir.position.set(12, 18, 10);
  scene.add(dir);
  const rim = new THREE.DirectionalLight(0x38bdf8, 0.45);
  rim.position.set(-10, 6, -10);
  scene.add(rim);

  const grid = new THREE.GridHelper(60, 60, 0x334155, 0x1e293b);
  grid.position.y = -0.01;
  scene.add(grid);

  window.addEventListener("resize", onResize);
  window.addEventListener("keydown", (e) => {
    const t = e.target;
    if (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return;
    if (e.key.toLowerCase() === "r") {
      autoRotate = !autoRotate;
      controls.autoRotate = autoRotate;
    }
  });

  animate();
}

function onResize() {
  if (renderer && camera) {
    const container = document.getElementById("canvas3d");
    const w = container.clientWidth, h = container.clientHeight;
    if (w && h) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }
  }
  if (typeof ajustarCanvas === "function" && mini.canvas) {
    ajustarCanvas();
    dibujarMinimapa(geometriaTermica(), false);
  }
}

function animate() {
  requestAnimationFrame(animate);
  if (controls) controls.update();
  if (renderer && scene && camera) renderer.render(scene, camera);
}

/* ---------- limpieza de GPU ---------- */
function liberarGrupo(root) {
  root.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    const mats = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
    mats.forEach((m) => {
      if (!m) return;
      if (m.map) m.map.dispose();
      m.dispose();
    });
  });
}

/* ---------- reconstrucción del cuarto ---------- */
function construirCuarto(g, H) {
  if (!scene) return;

  if (cuartoGroup) {
    scene.remove(cuartoGroup);
    liberarGrupo(cuartoGroup);
    cuartoGroup = null;
  }

  cuartoGroup = new THREE.Group();
  const [cx, cy] = g.centroide;
  const pts = g.puntos.map((p) => ({ x: p.x - cx, y: p.y - cy }));

  // Tres.js: Shape en XY → rotación -90° en X lleva (x, s) a (x, 0, -s).
  // Usamos s = -y para que el mundo quede en (x, 0, y), igual que el minimapa.
  const shapePts = pts.map((p) => ({ x: p.x, y: -p.y }));
  let a2 = 0;
  for (let i = 0; i < shapePts.length; i++) {
    const a = shapePts[i], b = shapePts[(i + 1) % shapePts.length];
    a2 += a.x * b.y - b.x * a.y;
  }
  if (a2 < 0) shapePts.reverse(); // el contorno debe ser antihorario para el triangulado

  const shape = new THREE.Shape();
  shapePts.forEach((p, i) => {
    if (i === 0) shape.moveTo(p.x, p.y); else shape.lineTo(p.x, p.y);
  });
  shape.closePath();

  const piso = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshBasicMaterial({ color: 0x1e293b, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
  );
  piso.rotation.x = -Math.PI / 2;
  piso.position.y = 0.01;
  cuartoGroup.add(piso);

  const techo = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshBasicMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.10, side: THREE.DoubleSide, depthWrite: false })
  );
  techo.rotation.x = -Math.PI / 2;
  techo.position.y = H;
  cuartoGroup.add(techo);

  agregarAristas(pts, H);
  agregarPuertas(pts, H);
  agregarDifusores(pts, H);
  cuartoGroup.add(crearParticulas(pts, H));
  agregarEtiquetas(pts, H, g);

  scene.add(cuartoGroup);
  encuadrar(g, H, false);
}

function encuadrar(g, H, forzar) {
  if (!camera || !controls) return;
  const maxDim = Math.max(g.largo, g.ancho, H, 1);
  controls.maxDistance = maxDim * 6;
  controls.minDistance = Math.max(0.5, maxDim * 0.35);

  const cambio = vistaEncuadrada > 0 ? Math.abs(maxDim - vistaEncuadrada) / vistaEncuadrada : 1;
  if (!forzar && cambio < 0.3) return; // no mover la cámara si el usuario está explorando

  vistaEncuadrada = maxDim;
  const dist = maxDim * 1.75;
  camera.position.set(dist * 0.7, dist * 0.78, dist);
  controls.target.set(0, H / 2, 0);
  controls.update();
}

/* ---------- aristas ---------- */
function agregarAristas(pts, H) {
  const points = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    points.push(new THREE.Vector3(a.x, 0.02, a.y), new THREE.Vector3(b.x, 0.02, b.y));
    points.push(new THREE.Vector3(a.x, H, a.y), new THREE.Vector3(b.x, H, b.y));
    points.push(new THREE.Vector3(a.x, 0.02, a.y), new THREE.Vector3(a.x, H, a.y));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(points);
  cuartoGroup.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x38bdf8 })));
}

/* ---------- puertas ---------- */
function agregarPuertas(pts, H) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  const pH = Math.min(H * 0.78, 2.0);
  const n = pts.length;

  estado.puertas.forEach((pu) => {
    const ia = clamp(Math.round(pu.lado) || 0, 0, n - 1);
    const a = pts[ia], b = pts[(ia + 1) % n];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1e-6;
    const ux = dx / len, uy = dy / len;
    const off = clamp(pu.pos || 0, -(len / 2 - 0.35), len / 2 - 0.35);
    const px = (a.x + b.x) / 2 + ux * off;
    const pz = (a.y + b.y) / 2 + uy * off;
    const w = Math.min(1.1, len * 0.4);

    const puerta = new THREE.Mesh(new THREE.BoxGeometry(w, pH, 0.08), mat);
    puerta.position.set(px, pH / 2, pz);
    puerta.rotation.y = Math.atan2(-dy, dx); // ancho local X → dirección (dx, dy) en el plano XZ
    cuartoGroup.add(puerta);
  });
}

/* ---------- difusores ---------- */
function agregarDifusores(pts, H) {
  const tipo = document.getElementById("tipoDifusor")?.value || "bajoperfil";
  const nPedidos = clamp(Math.round(num("numDifusores", 1, 1, 4)), 1, 4);
  const g = geometriaTermica();
  const [cx, cy] = g.centroide;

  if (tipo === "piso") { agregarEvaporadorPiso(); return; }

  for (let i = 0; i < nPedidos; i++) {
    const pos = estado.difusores[i];
    if (!puntoDentroPoligono(pos.x, pos.y, g.puntos)) continue;
    const xc = pos.x - cx, yc = pos.y - cy;
    if (tipo === "bajoperfil") agregarDifusorBajoPerfil(xc, yc, H);
    else if (tipo === "biflujo") agregarDifusorBiflujo(xc, yc, H);
    else if (tipo === "tobera") agregarDifusorTobera(xc, yc, H);
  }
}

function agregarDifusorBajoPerfil(x, y, H) {
  const grupo = new THREE.Group();
  grupo.position.set(x, H - 0.09, y);
  grupo.add(new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.16, 0.45),
    new THREE.MeshBasicMaterial({ color: 0x1e40af })
  ));
  for (let i = 0; i < 4; i++) {
    const lama = new THREE.Mesh(
      new THREE.BoxGeometry(0.02, 0.02, 0.4),
      new THREE.MeshBasicMaterial({ color: 0x94a3b8 })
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

function agregarDifusorBiflujo(x, y, H) {
  const grupo = new THREE.Group();
  grupo.position.set(x, H - 0.1, y);
  grupo.add(new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.2, 0.55),
    new THREE.MeshBasicMaterial({ color: 0x7c3aed })
  ));
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 3; i++) {
      const lama = new THREE.Mesh(
        new THREE.BoxGeometry(0.02, 0.025, 0.48),
        new THREE.MeshBasicMaterial({ color: 0x94a3b8 })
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

function agregarDifusorTobera(x, y, H) {
  const grupo = new THREE.Group();
  grupo.position.set(x, H - 0.18, y);
  grupo.add(new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.28, 0.3, 16),
    new THREE.MeshBasicMaterial({ color: 0x0ea5e9 })
  ));
  const cono = new THREE.Mesh(
    new THREE.ConeGeometry(0.15, 0.4, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
  );
  cono.position.set(0.35, 0, 0);
  cono.rotation.z = -Math.PI / 2;
  grupo.add(cono);
  cuartoGroup.add(grupo);
}

function agregarEvaporadorPiso() {
  const grupo = new THREE.Group();
  const evapW = 1.6, evapD = 0.7, evapH = 0.45;
  const cuerpo = new THREE.Mesh(
    new THREE.BoxGeometry(evapW, evapH, evapD),
    new THREE.MeshBasicMaterial({ color: 0x1e40af })
  );
  cuerpo.position.set(0, evapH / 2, 0);
  grupo.add(cuerpo);

  const marco = new THREE.Mesh(
    new THREE.BoxGeometry(evapW + 0.08, 0.05, evapD + 0.08),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  marco.position.set(0, evapH + 0.025, 0);
  grupo.add(marco);

  const radio = Math.min(evapD * 0.35, evapW * 0.18);
  const offsetX = evapW * 0.25;
  [-offsetX, offsetX].forEach((dx) => {
    const anillo = new THREE.Mesh(
      new THREE.TorusGeometry(radio, 0.025, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0x0ea5e9 })
    );
    anillo.rotation.x = Math.PI / 2;
    anillo.position.set(dx, evapH + 0.06, 0);
    grupo.add(anillo);
    for (let i = 0; i < 4; i++) {
      const aspa = new THREE.Mesh(
        new THREE.BoxGeometry(radio * 1.6, 0.01, 0.06),
        new THREE.MeshBasicMaterial({ color: 0x94a3b8 })
      );
      aspa.position.set(dx, evapH + 0.07, 0);
      aspa.rotation.y = (Math.PI / 4) * i;
      grupo.add(aspa);
    }
    for (let k = -1; k <= 1; k++) {
      const cono = new THREE.Mesh(
        new THREE.ConeGeometry(0.05, 0.28, 8),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65 })
      );
      cono.position.set(dx + k * 0.18, evapH + 0.35, 0);
      grupo.add(cono);
    }
  });
  grupo.position.set(0, 0.02, 0);
  cuartoGroup.add(grupo);
}

/* ---------- etiquetas ---------- */
function hacerSpriteTexto(texto, color = "#38bdf8") {
  const canvas = document.createElement("canvas");
  canvas.width = 256; canvas.height = 64;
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
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sprite.scale.set(1.6, 0.4, 1);
  return sprite;
}

function agregarEtiquetas(pts, H, g) {
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    let nx = -(b.y - a.y), ny = b.x - a.x;
    const L = Math.hypot(nx, ny) || 1;
    nx /= L; ny /= L;
    if (mx * nx + my * ny < 0) { nx = -nx; ny = -ny; }
    const s = hacerSpriteTexto(`${fmt(g.lados[i], 2)} m`, "#38bdf8");
    s.position.set(mx + nx * 0.55, 0.35, my + ny * 0.55);
    cuartoGroup.add(s);
  }

  const sH = hacerSpriteTexto(`H = ${fmt(H, 2)} m`, "#f59e0b");
  let maxX = -Infinity, minY = Infinity;
  pts.forEach((p) => { maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); });
  sH.position.set(maxX + 0.9, H / 2, minY - 0.4);
  cuartoGroup.add(sH);
}

/* ---------- partículas ---------- */
function crearParticulas(pts, H) {
  const count = 130;
  const positions = new Float32Array(count * 3);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  pts.forEach((p) => {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  });
  for (let i = 0; i < count; i++) {
    positions[i * 3]     = minX + Math.random() * (maxX - minX);
    positions[i * 3 + 1] = 0.2 + Math.random() * Math.max(0.1, H - 0.3);
    positions[i * 3 + 2] = minY + Math.random() * (maxY - minY);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  return new THREE.Points(geo, new THREE.PointsMaterial({
    color: 0x93c5fd, size: 0.06, transparent: true, opacity: 0.55, depthWrite: false,
  }));
}
