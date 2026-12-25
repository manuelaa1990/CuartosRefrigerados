/* ============================================================
   escena3d.js — visor Three.js
   La planta usa Y hacia abajo; el 3D usa Z = Y,
   por eso el Shape se construye con (x, -y) y se rota -90° en X.
   ============================================================ */

let scene, camera, renderer, controls;
let cuartoGroup = null;
let autoRotate = false;
let vistaEncuadrada = 0;
let ultimoTick3D = 0;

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

  scene.add(new THREE.AmbientLight(0xffffff, 0.78));
  const dir = new THREE.DirectionalLight(0xffffff, 0.82);
  dir.position.set(12, 18, 10);
  scene.add(dir);
  const rim = new THREE.DirectionalLight(0x93c5fd, 0.36);
  rim.position.set(-10, 6, -10);
  scene.add(rim);
  const relleno = new THREE.HemisphereLight(0xffffff, 0xd5e2f0, 0.45);
  scene.add(relleno);

  const grid = new THREE.GridHelper(60, 60, 0x9db6d0, 0xd7e2ee);
  grid.material.transparent = true;
  grid.material.opacity = 0.75;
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
}

function animate() {
  requestAnimationFrame(animate);
  const ahora = performance.now();
  const dt = Math.min(0.05, Math.max(0, (ahora - ultimoTick3D) / 1000));
  ultimoTick3D = ahora;
  if (cuartoGroup && dt > 0) {
    cuartoGroup.traverse((obj) => {
      if (obj.userData && obj.userData.rotor) {
        const vel = typeof flujo !== "undefined" && flujo.visible ? 0.55 + 0.35 * (flujo.config.fanSpeed || 1) : 1;
        obj.rotation.z -= (obj.userData.vel || 5) * vel * dt;
      }
    });
  }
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
  // Usamos s = -y para que el mundo quede en (x, 0, y), igual que la planta 2D.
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
    new THREE.MeshBasicMaterial({ color: 0xe8eef6, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
  );
  piso.rotation.x = -Math.PI / 2;
  piso.position.y = 0.01;
  cuartoGroup.add(piso);

  const techo = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.06, side: THREE.DoubleSide, depthWrite: false })
  );
  techo.rotation.x = -Math.PI / 2;
  techo.position.y = H;
  cuartoGroup.add(techo);

  agregarAristas(pts, H);
  agregarPuertas(pts, H);
  if (estado.recinto.tipo === "reefer") agregarEquipoReefer(pts, H);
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
  cuartoGroup.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x1f6fd1 })));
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
    const w = estado.recinto.tipo === "aislado" ? Math.min(1.1, len * 0.4) : 0.90;

    const puerta = new THREE.Mesh(new THREE.BoxGeometry(w, pH, 0.08), mat);
    puerta.position.set(px, pH / 2, pz);
    puerta.rotation.y = Math.atan2(-dy, dx); // ancho local X → dirección (dx, dy) en el plano XZ
    cuartoGroup.add(puerta);
  });
}

/* ---------- equipo frigorífico del contáiner reefer (testero delantero) ---------- */
function agregarEquipoReefer(pts, H) {
  let maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  pts.forEach((p) => {
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  });
  const ancho = clamp((maxY - minY) * 0.62, 0.9, 1.8);
  const alto = clamp(H * 0.56, 0.9, 1.6);
  const G = new THREE.Group();
  const chapa = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.5, roughness: 0.4 });
  const tapa = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.4, roughness: 0.45 });
  const rejilla = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.65, roughness: 0.32 });
  const cuerpo = new THREE.Mesh(new THREE.BoxGeometry(0.34, alto, ancho), chapa);
  cuerpo.position.set(maxX + 0.19, 0.42 + alto / 2, 0);
  G.add(cuerpo);
  const marco = new THREE.Mesh(new THREE.BoxGeometry(0.03, alto * 0.86, ancho * 0.88), tapa);
  marco.position.set(maxX + 0.37, 0.42 + alto / 2, 0);
  G.add(marco);
  for (let k = 0; k < 5; k++) {
    const lamina = new THREE.Mesh(new THREE.BoxGeometry(0.025, alto * 0.7, ancho * 0.80), rejilla);
    lamina.position.set(maxX + 0.39, 0.42 + alto / 2, -ancho * 0.36 + (ancho * 0.72 * k) / 4);
    lamina.scale.z = 0.12;
    G.add(lamina);
  }
  const ventilador = new THREE.Mesh(new THREE.CylinderGeometry(alto * 0.24, alto * 0.24, 0.05, 24), tapa);
  ventilador.rotation.z = Math.PI / 2;
  ventilador.position.set(maxX + 0.39, 0.42 + alto * 0.66, 0);
  G.add(ventilador);
  const aro = new THREE.Mesh(new THREE.TorusGeometry(alto * 0.24, 0.025, 8, 28), rejilla);
  aro.rotation.y = Math.PI / 2;
  aro.position.set(maxX + 0.42, 0.42 + alto * 0.66, 0);
  G.add(aro);
  cuartoGroup.add(G);
}

/* ---------- difusores / evaporadores a escala ---------- */
function agregarDifusores(pts, H) {
  const g = geometriaTermica();
  const [cx, cy] = g.centroide;
  const equipos = equiposPlanta(g, H);
  if (!equipos.length) return;

  const mats = crearMaterialesEquipo();
  equipos.forEach((u) => {
    if (u.fuera) return; // los equipos fuera de la planta no se dibujan en 3D
    const grupo = construirEquipo3D(u.eq, mats, true);
    grupo.position.set(u.x - cx, u.bottomY, u.z - cy);
    grupo.rotation.y = u.yaw;
    cuartoGroup.add(grupo);
  });
}

/* ---------- etiquetas ---------- */
function hacerSpriteTexto(texto, color = "#0369a1") {
  const canvas = document.createElement("canvas");
  canvas.width = 256; canvas.height = 64;
  const ctx = canvas.getContext("2d");
  // tarjeta blanca con borde de color para el lienzo claro
  ctx.fillStyle = "rgba(255,255,255,0.94)";
  const r = 12;
  ctx.beginPath();
  ctx.moveTo(r + 2, 4); ctx.lineTo(256 - r - 2, 4); ctx.quadraticCurveTo(252, 4, 252, 4 + r);
  ctx.lineTo(252, 60 - r); ctx.quadraticCurveTo(252, 60, 256 - r - 2, 60);
  ctx.lineTo(r + 2, 60); ctx.quadraticCurveTo(4, 60, 4, 60 - r);
  ctx.lineTo(4, 4 + r); ctx.quadraticCurveTo(4, 4, r + 2, 4);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.stroke();
  ctx.font = "bold 30px 'Segoe UI', system-ui, sans-serif";
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(texto, 128, 33, 226);

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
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
    const s = hacerSpriteTexto(`${fmt(g.lados[i], 2)} m`, "#0369a1");
    s.position.set(mx + nx * 0.55, 0.35, my + ny * 0.55);
    cuartoGroup.add(s);
  }

  const sH = hacerSpriteTexto(`H = ${fmt(H, 2)} m`, "#b45309");
  let maxX = -Infinity, minY = Infinity;
  pts.forEach((p) => { maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); });
  sH.position.set(maxX + 0.42, H / 2, minY - 0.3);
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
    color: 0x2563eb, size: 0.075, transparent: true, opacity: 0.62, depthWrite: false,
  }));
}
