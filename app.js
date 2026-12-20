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
//  ESCENA 3D (THREE.JS)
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

  // Controles orbitales
  controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 3;
  controls.maxDistance = 40;
  controls.maxPolarAngle = Math.PI / 2 + 0.15;
  controls.autoRotate = autoRotate;
  controls.autoRotateSpeed = 1.2;

  // Luces
  const ambient = new THREE.AmbientLight(0xffffff, 0.55);
  scene.add(ambient);

  const dir = new THREE.DirectionalLight(0xffffff, 0.9);
  dir.position.set(10, 15, 8);
  dir.castShadow = true;
  dir.shadow.mapSize.width = 1024;
  dir.shadow.mapSize.height = 1024;
  dir.shadow.camera.left = -20;
  dir.shadow.camera.right = 20;
  dir.shadow.camera.top = 20;
  dir.shadow.camera.bottom = -20;
  scene.add(dir);

  const rim = new THREE.DirectionalLight(0x38bdf8, 0.5);
  rim.position.set(-8, 5, -8);
  scene.add(rim);

  // Piso (grid + plano)
  const grid = new THREE.GridHelper(40, 40, 0x334155, 0x1e293b);
  grid.position.y = -0.01;
  scene.add(grid);

  const groundGeo = new THREE.PlaneGeometry(40, 40);
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.9,
    metalness: 0.1,
    transparent: true,
    opacity: 0.6,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // Resize
  window.addEventListener("resize", onResize);
  window.addEventListener("keydown", (e) => {
    if (e.key.toLowerCase() === "r") {
      autoRotate = !autoRotate;
      controls.autoRotate = autoRotate;
    }
  });

  animate();
  construirCuarto(5, 4, 2.5);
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
//  CONSTRUIR CUARTO 3D
// ============================================
function construirCuarto(L, W, H) {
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

  const paredesMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    roughness: 0.15,
    metalness: 0.2,
    transmission: 0.6,
    transparent: true,
    opacity: 0.25,
    thickness: 0.5,
    side: THREE.DoubleSide,
    clearcoat: 1,
    clearcoatRoughness: 0.1,
  });

  const pisoMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.8,
    metalness: 0.3,
  });

  const techoMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    roughness: 0.4,
    metalness: 0.4,
    transparent: true,
    opacity: 0.5,
  });

  // PISO
  const pisoGeo = new THREE.BoxGeometry(L, 0.08, W);
  const piso = new THREE.Mesh(pisoGeo, pisoMat);
  piso.position.set(0, 0.04, 0);
  piso.receiveShadow = true;
  cuartoGroup.add(piso);

  // PAREDES (4 caras)
  const esp = 0.06;
  const paredTrasera = new THREE.Mesh(new THREE.BoxGeometry(L, H, esp), paredesMat);
  paredTrasera.position.set(0, H / 2, -W / 2);
  paredTrasera.castShadow = true;
  cuartoGroup.add(paredTrasera);

  const paredFrontal = new THREE.Mesh(new THREE.BoxGeometry(L, H, esp), paredesMat);
  paredFrontal.position.set(0, H / 2, W / 2);
  paredFrontal.castShadow = true;
  cuartoGroup.add(paredFrontal);

  const paredIzq = new THREE.Mesh(new THREE.BoxGeometry(esp, H, W), paredesMat);
  paredIzq.position.set(-L / 2, H / 2, 0);
  paredIzq.castShadow = true;
  cuartoGroup.add(paredIzq);

  const paredDer = new THREE.Mesh(new THREE.BoxGeometry(esp, H, W), paredesMat);
  paredDer.position.set(L / 2, H / 2, 0);
  paredDer.castShadow = true;
  cuartoGroup.add(paredDer);

  // TECHO
  const techo = new THREE.Mesh(new THREE.BoxGeometry(L, 0.05, W), techoMat);
  techo.position.set(0, H, 0);
  cuartoGroup.add(techo);

  // ARISTAS (edges)
  const edgesMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, linewidth: 2 });
  const boxEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(L, H, W));
  const edgesLine = new THREE.LineSegments(boxEdges, edgesMat);
  edgesLine.position.y = H / 2;
  cuartoGroup.add(edgesLine);

  // PUERTA (en pared frontal)
  const puertaMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.3,
    metalness: 0.7,
    emissive: 0x451a03,
    emissiveIntensity: 0.3,
  });
  const puertaW = Math.min(L * 0.25, 1.2);
  const puertaH = Math.min(H * 0.75, 2.0);
  const puerta = new THREE.Mesh(new THREE.BoxGeometry(puertaW, puertaH, 0.08), puertaMat);
  puerta.position.set(L / 2 - puertaW / 2 - 0.3, puertaH / 2, W / 2 + 0.02);
  cuartoGroup.add(puerta);

  // ELEMENTO FRÍO INTERIOR (icono evaporador)
  const frioMat = new THREE.MeshStandardMaterial({
    color: 0x60a5fa,
    emissive: 0x1e40af,
    emissiveIntensity: 0.6,
    roughness: 0.3,
  });
  const evaporador = new THREE.Mesh(new THREE.BoxGeometry(L * 0.3, 0.25, 0.15), frioMat);
  evaporador.position.set(0, H - 0.35, -W / 2 + 0.2);
  cuartoGroup.add(evaporador);

  // Partículas "frío" (nieve suave)
  const coldPoints = crearParticulasFrio(L, W, H);
  cuartoGroup.add(coldPoints);

  scene.add(cuartoGroup);

  // Ajustar cámara automáticamente
  const size = Math.max(L, W, H);
  const dist = size * 2.2;
  camera.position.set(dist, dist * 0.7, dist);
  controls.target.set(0, H / 2, 0);
  controls.update();
  controls.maxDistance = size * 6;
  controls.minDistance = size * 0.8;

  // Actualizar etiquetas HTML
  document.getElementById("tagL").textContent = `L: ${L.toFixed(1)} m`;
  document.getElementById("tagW").textContent = `A: ${W.toFixed(1)} m`;
  document.getElementById("tagH").textContent = `H: ${H.toFixed(1)} m`;
}

function crearParticulasFrio(L, W, H) {
  const count = 120;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3]     = (Math.random() - 0.5) * L * 0.85;
    positions[i * 3 + 1] = Math.random() * H * 0.9 + 0.2;
    positions[i * 3 + 2] = (Math.random() - 0.5) * W * 0.85;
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
  const W = parseFloat(document.getElementById("ancho").value) || 4;
  const H = parseFloat(document.getElementById("alto").value) || 2.5;
  const Tint = parseFloat(document.getElementById("tint").value);
  const Text = parseFloat(document.getElementById("text").value);
  const HR = parseFloat(document.getElementById("hr").value);
  const lambda = parseFloat(document.getElementById("aislamiento").value);
  const espesor_m = parseFloat(document.getElementById("espesor").value) / 1000;
  const cpProd = parseFloat(document.getElementById("producto").value);
  const masa = parseFloat(document.getElementById("masa").value);
  const personas = parseFloat(document.getElementById("personas").value);
  const horasLuz = parseFloat(document.getElementById("luces").value);
  const potLuz = parseFloat(document.getElementById("potluz").value);
  const motores = parseFloat(document.getElementById("motores").value);
  const seg = parseFloat(document.getElementById("seguridad").value) / 100;

  // Geometría
  const volumen = L * W * H;
  const areaParedes = 2 * (L * W) + 2 * (L * H) + 2 * (W * H);

  // Transmisión
  const U = lambda / espesor_m;
  const Q_paredes = U * areaParedes * (Text - Tint);

  // Infiltración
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

  // Caudal evaporador (ΔT=6K)
  const deltaT_evap = 6;
  const caudal_evap = (Q_seg / (RHO_AIRE * CP_AIRE * 1000 * deltaT_evap)) * 3600;

  // Espesor recomendado
  const deltaT = Text - Tint;
  let espesorRec;
  if (deltaT < 25) espesorRec = 75;
  else if (deltaT < 40) espesorRec = 100;
  else if (deltaT < 55) espesorRec = 125;
  else espesorRec = 150;

  // Render resultados
  const r = document.getElementById("resultados");
  r.innerHTML = `
    <h2>📊 Resultados</h2>

    <div class="section-title">Geometría</div>
    <div class="result-item"><span>Volumen</span><span>${volumen.toFixed(2)} m³</span></div>
    <div class="result-item"><span>Superficie</span><span>${areaParedes.toFixed(2)} m²</span></div>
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
//  EVENTOS DE INPUT (tiempo real)
// ============================================
function bindInputs() {
  const ids = ["largo", "ancho", "alto"];
  ids.forEach(id => {
    document.getElementById(id).addEventListener("input", () => {
      const L = parseFloat(document.getElementById("largo").value) || 5;
      const W = parseFloat(document.getElementById("ancho").value) || 4;
      const H = parseFloat(document.getElementById("alto").value) || 2.5;
      construirCuarto(L, W, H);
      calcular();
    });
  });

  // Resto de inputs -> solo recalcular
  const otros = [
    "tint", "text", "hr", "aislamiento", "espesor", "producto",
    "masa", "personas", "luces", "potluz", "motores", "seguridad"
  ];
  otros.forEach(id => {
    document.getElementById(id).addEventListener("input", calcular);
  });

  document.getElementById("btnCalcular").addEventListener("click", () => {
    const L = parseFloat(document.getElementById("largo").value) || 5;
    const W = parseFloat(document.getElementById("ancho").value) || 4;
    const H = parseFloat(document.getElementById("alto").value) || 2.5;
    construirCuarto(L, W, H);
    calcular();
  });
}

// ============================================
//  INICIO
// ============================================
window.addEventListener("DOMContentLoaded", () => {
  init3D();
  bindInputs();
  calcular();
});
