/* ============================================================
   flujo3d.js — Simulación de flujo de aire en 3D real (Three.js)
   Representa a escala real el recinto, los evaporadores del
   catálogo, la carga apilada, las puertas/cortinas y el campo de
   flujo (mapa térmico, chorros, líneas de corriente, flechas,
   partículas y succión) calculado en flujo.js.

   Ejes del mundo: X = planta X, Y = altura (m), Z = planta Y.
   El centro del recinto (centroide de la planta) es el origen.
   Si WebGL no está disponible se usa el canvas 2D de flujo.js.
   ============================================================ */

const flujo3d = {
  listo: false, fallo: false,
  cont: null, stage: null,
  renderer: null, scene: null, camera: null, controls: null,
  raiz: null, firma: "",
  ancho: 0, alto: 0, H: 2.1,
  centro: { x: 0, y: 0 },
  dims: null, camaraLista: false, vista: "perspectiva", vistaAplicada: false,
  heat: null, heatTex: null, heatCanvas: null,
  grupoPallets: null, etiquetas: null,
  particulas: null, estelas: null, lineas: null, flechas: null,
  rotores: [], anillos: [], chorros: [],
  ultimo: 0,
  _abajo: null, _arriba: null, _dummy: null, _color: null, _q: null, _puntoTex: null,
};

/* ---------- inicialización / respaldo 2D ---------- */
function initFlujo3D() {
  if (flujo3d.listo) return true;
  if (flujo3d.fallo) return false;

  const cont = document.getElementById("flujo3d");
  const canvas2d = document.getElementById("flujoCanvas");
  const hint = document.getElementById("flVistaHint");

  const sin3D = (motivo) => {
    flujo3d.fallo = true;
    flujo.modo3d = false;
    if (cont) { cont.hidden = true; cont.innerHTML = ""; }
    if (canvas2d) canvas2d.style.display = "block";
    // sin WebGL se mantienen las vistas 2D (planta / lateral)
    if (flujo.config.vista === "perspectiva") flujo.config.vista = "planta";
    const b3 = document.getElementById("flVista3D");
    if (b3) b3.hidden = true;
    if (hint) hint.textContent = `3D no disponible (${motivo}): se muestra la simulación 2D a escala real en planta y corte lateral.`;
    return false;
  };

  if (!cont) return sin3D("falta el contenedor");
  if (typeof THREE === "undefined") return sin3D("no cargó Three.js");
  if (typeof THREE.OrbitControls !== "function") return sin3D("no cargó OrbitControls");

  let renderer, scene, camera, controls;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
  } catch (err) {
    console.warn("Flujo 3D: WebGL no disponible:", err);
    return sin3D("WebGL desactivado");
  }

  try {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0xf2f6fb, 1);
    renderer.domElement.setAttribute("aria-label", "Simulación 3D del flujo de aire dentro del cuarto frío");

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf2f6fb);

    camera = new THREE.PerspectiveCamera(48, 1.6, 0.05, 300);
    camera.position.set(7, 6, 9);

    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.09;
    controls.rotateSpeed = 0.75;
    controls.zoomSpeed = 0.9;
    controls.panSpeed = 0.8;
    controls.minDistance = 0.6;
    controls.maxDistance = 80;
    controls.minPolarAngle = 0.004;
    controls.maxPolarAngle = Math.PI / 2 + 0.03;
    flujo3d.usuarioMovio = false;
    controls.addEventListener("start", () => { flujo3d.usuarioMovio = true; });

    scene.add(new THREE.AmbientLight(0xffffff, 0.72));
    const hemi = new THREE.HemisphereLight(0xffffff, 0xd5e2f0, 0.56);
    scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 0.86);
    dir.position.set(7, 12, 8);
    scene.add(dir);
    const rim = new THREE.DirectionalLight(0x93c5fd, 0.38);
    rim.position.set(-9, 5, -7);
    scene.add(rim);
  } catch (err) {
    console.warn("Flujo 3D: no se pudo crear la escena:", err);
    try { if (renderer && renderer.dispose) renderer.dispose(); } catch (_) { /* sin efecto */ }
    return sin3D("error al iniciar la escena");
  }

  flujo3d.cont = cont;
  flujo3d.stage = cont.closest(".flujo-stage") || cont.parentElement || cont;
  flujo3d.renderer = renderer;
  flujo3d.scene = scene;
  flujo3d.camera = camera;
  flujo3d.controls = controls;
  flujo3d._abajo = new THREE.Vector3(0, -1, 0);
  flujo3d._arriba = new THREE.Vector3(0, 1, 0);
  flujo3d._dummy = new THREE.Object3D();
  flujo3d._color = new THREE.Color();
  flujo3d._q = new THREE.Quaternion();

  cont.hidden = false;
  cont.appendChild(renderer.domElement);
  if (canvas2d) canvas2d.style.display = "none";
  flujo.modo3d = true;
  flujo3d.listo = true;

  if (typeof ResizeObserver !== "undefined") {
    const ro = new ResizeObserver(() => {
      // redimensionarFlujo3D reencuadra solo si cambió el aspecto y el usuario no orbitó
      const cambio = redimensionarFlujo3D();
      if (cambio && flujo.visible && flujo.geo && flujo.ajustado && !flujo.corriendo) renderFlujo3D();
    });
    ro.observe(flujo3d.stage);
  }

  return true;
}

/** Ajusta el lienzo 3D al tamaño real de la sección. Devuelve true si cambió. */
function redimensionarFlujo3D(forzar) {
  if (!flujo3d.listo || !flujo3d.renderer) return false;
  const el = flujo3d.stage || flujo3d.cont;
  let w = el ? el.clientWidth : 0;
  let h = el ? el.clientHeight : 0;
  if (w < 20 || h < 20) {
    if (!forzar) return false;
    w = 900; h = 560;
  }
  const aspect = w / h;
  const cambio = flujo3d.ancho !== w || flujo3d.alto !== h;
  const cambioAspecto = Math.abs(flujo3d.camera.aspect - aspect) > 1e-4;
  if (!cambio && !forzar) return false;
  flujo3d.ancho = w;
  flujo3d.alto = h;
  const pr = Math.min(window.devicePixelRatio || 1, 2);
  flujo3d.renderer.setPixelRatio(pr);
  flujo3d.renderer.setSize(w, h);
  flujo3d.camera.aspect = aspect;
  flujo3d.camera.updateProjectionMatrix();
  // al cambiar la proporción del lienzo se reencuadra el recinto si el usuario no ha orbitado
  if (cambioAspecto && cambio && flujo.visible && flujo.geo && flujo.ajustado && !flujo3d.usuarioMovio) {
    setVistaFlujo3D(flujo3d.vista);
  }
  return true;
}

/** Coloca la cámara orbital en la vista pedida: perspectiva, planta o lateral. */
function setVistaFlujo3D(vista, forzar) {
  const v = vista === "planta" || vista === "lateral" ? vista : "perspectiva";
  flujo3d.vista = v;
  if (!flujo3d.listo || !flujo.geo) return;
  const geo = flujo.geo, cam = flujo3d.camera, ctl = flujo3d.controls;
  const H = geo.H;
  const b = geo.g.bbox;
  const spanX = Math.max(1, b.maxX - b.minX);
  const spanY = Math.max(1, b.maxY - b.minY);
  const fov = THREE.MathUtils.degToRad(cam.fov);
  const tan = Math.tan(fov / 2);
  const aspect = Math.max(0.45, cam.aspect || 1.6);
  // distancia mínima para que quepa el recinto en pantalla
  const distAncho = (spanX * 1.12) / (2 * tan * aspect);
  const distFondo = (spanY * 1.16) / (2 * tan);
  const distAlto = (H * 1.55) / (2 * tan);

  let pos, tgt;
  if (v === "planta") {
    // vista cenital: el recinto cabe entero con margen para los rótulos del HUD
    const dTop = Math.max((spanY * 1.30) / (2 * tan), (spanX * 1.24) / (2 * tan * aspect)) + 0.5;
    tgt = new THREE.Vector3(0, 0, 0);
    pos = new THREE.Vector3(0, dTop, 0.002 * dTop);
  } else if (v === "lateral") {
    const d = Math.max(distAlto, distAncho, H * 1.5) * 1.08;
    tgt = new THREE.Vector3(0, H * 0.5, 0);
    // se mira el eje mayor de frente: el corte vertical queda de lado
    pos = spanX >= spanY
      ? new THREE.Vector3(0, H * 0.5, d)
      : new THREE.Vector3(d, H * 0.5, 0);
  } else {
    const R = Math.max(spanX, spanY, H * 1.5);
    const d = Math.max(distAncho, distFondo, distAlto) * 1.22 + R * 0.35;
    const dir = new THREE.Vector3(0.58, 0.62, 0.86).normalize();
    tgt = new THREE.Vector3(0, H * 0.44, 0);
    pos = dir.multiplyScalar(d).add(tgt);
  }

  cam.position.copy(pos);
  cam.near = 0.05;
  cam.far = Math.max(120, Math.max(spanX, spanY, H) * 30);
  cam.updateProjectionMatrix();
  ctl.target.copy(tgt);
  ctl.minDistance = Math.max(0.35, Math.min(spanX, spanY) * 0.25);
  ctl.maxDistance = Math.max(18, Math.max(spanX, spanY, H) * 7);
  ctl.update();
  flujo3d.usuarioMovio = false;
  flujo3d.vistaAplicada = true;
  if (flujo3d.listo) renderFlujo3D();
}

/* ---------- firma del escenario (reconstrucción selectiva) ---------- */
function firmaEscenaFlujo3D() {
  const geo = flujo.geo, G = flujo.grid, carga = flujo.carga, cfg = flujo.config;
  if (!geo || !G || !carga) return "";
  const p = [];
  p.push(geo.g.largo.toFixed(3), geo.g.ancho.toFixed(3), geo.H.toFixed(3),
    geo.g.centroide[0].toFixed(3), geo.g.centroide[1].toFixed(3));
  p.push(geo.poligono.map((q) => `${q.x.toFixed(2)},${q.y.toFixed(2)}`).join(";"));
  geo.equipos.forEach((u) => p.push([
    u.eq.tipo, u.eq.ref || "", u.eq.etiqueta || "", u.eq.L.toFixed(3), u.eq.A.toFixed(3),
    u.eq.P.toFixed(3), u.eq.D.toFixed(3), u.eq.nFans,
    u.x.toFixed(3), u.z.toFixed(3), u.yaw.toFixed(3), u.bottomY.toFixed(3),
  ].join("|")));
  p.push("G", G.cols, G.rows, G.x0.toFixed(3), G.y0.toFixed(3), G.cell.toFixed(4));
  p.push("C", carga.tipo.id || carga.tipo.corto, carga.h.toFixed(3), carga.cantidad,
    carga.tapaTecho ? 1 : 0, carga.pct.toFixed(3));
  p.push("cfg", cfg.palletsMode, cfg.doorOpen ? 1 : 0, cfg.curtain,
    Number(cfg.fanSpeed).toFixed(2), Number(cfg.fanAngle).toFixed(1));
  p.push("P", flujo.pallets.length, flujo.pallets.map((q) =>
    `${q.x.toFixed(2)},${q.y.toFixed(2)},${q.w.toFixed(2)},${q.h.toFixed(2)}`).join(";"));
  p.push("D", geo.puertas.length, geo.puertas.map((d) =>
    `${d.mx.toFixed(2)},${d.my.toFixed(2)},${d.ancho.toFixed(2)},${d.ux.toFixed(2)},${d.uy.toFixed(2)},${d.nx.toFixed(2)},${d.ny.toFixed(2)}`).join(";"));
  p.push("L", (flujo.lineas || []).length, (flujo.jets || []).map((j) => j.L.toFixed(2)).join(","));
  p.push("S", (flujo.salidas || []).length, (flujo.succiones || []).length);
  return p.join("~");
}

/* ---------- textura del mapa térmico ---------- */
function crearTexturaCalor3D() {
  const off = flujo.off;
  if (!off || !off.canvas) return null;
  if (flujo3d.heatTex && flujo3d.heatCanvas === off.canvas) return flujo3d.heatTex;
  if (flujo3d.heatTex) flujo3d.heatTex.dispose();
  const tex = new THREE.CanvasTexture(off.canvas);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.flipY = true;
  tex.needsUpdate = true;
  flujo3d.heatTex = tex;
  flujo3d.heatCanvas = off.canvas;
  return tex;
}

/* ---------- distancia desde un punto al borde del polígono a lo largo de un rayo ---------- */
function distanciaAPoligonoFlujo3D(px, py, dx, dy, pol) {
  if (!pol || !pol.length) return Infinity;
  let best = Infinity;
  for (let i = 0; i < pol.length; i++) {
    const a = pol[i], b = pol[(i + 1) % pol.length];
    const ex = b.x - a.x, ey = b.y - a.y;
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-9) continue;
    const qx = a.x - px, qy = a.y - py;
    const t = (qx * ey - qy * ex) / den;
    const u = (qx * dy - qy * dx) / den;
    if (t > 1e-4 && u >= -1e-4 && u <= 1 + 1e-4) best = Math.min(best, t);
  }
  return best;
}

/* ---------- altura del flujo en el volumen del recinto ---------- */
function alturaFlujo3D(x, y, base) {
  const geo = flujo.geo;
  if (!geo) return base;
  const H = geo.H;
  let h = clamp(base, 0.08, H - 0.08);
  // cerca de una boca de descarga → altura del evaporador
  let tocaBoca = false;
  for (const s of flujo.salidas) {
    if (!s.u) continue;
    const r = s.frente ? Math.max(0.42, s.r * 2.2) : Math.max(0.35, s.r * 1.5);
    if (Math.hypot(x - s.x, y - s.y) < r) {
      h = clamp(s.u.bottomY + s.u.eq.A * 0.5, 0.08, H - 0.08);
      tocaBoca = true;
      break;
    }
  }
  if (!tocaBoca) {
    for (const s of flujo.succiones) {
      const r = Math.max(0.36, (s.r || 0.3) * 1.7);
      if (Math.hypot(x - s.x, y - s.y) < r) {
        // la succión tira del aire hacia la boca de retorno del equipo
        let best = null, bd = Infinity;
        for (const u of geo.equipos) {
          const d = Math.hypot(u.x - s.x, u.z - s.y);
          if (d < bd) { bd = d; best = u; }
        }
        if (best && bd < 1.2) h = clamp(best.bottomY + 0.12, 0.08, H - 0.08);
        break;
      }
    }
  }
  // nunca atraviesa la carga apilada: pasa por encima
  const hCarga = flujo.carga ? Math.min(flujo.carga.h, H - 0.04) : 0;
  if (hCarga > 0.06) {
    for (const p of flujo.pallets) {
      if (x > p.x && x < p.x + p.w && y > p.y && y < p.y + p.h) {
        h = Math.max(h, hCarga + 0.05);
        break;
      }
    }
  }
  return clamp(h, 0.05, H - 0.05);
}

/* ---------- etiquetas 3D (sprites con la referencia y las medidas reales) ---------- */
function crearSpriteEtiquetaFlujo3D(texto, colorHex, anchoM) {
  const canvas = document.createElement("canvas");
  canvas.width = 512; canvas.height = 96;
  const ctx = canvas.getContext("2d");
  // tarjeta blanca con borde de color, legible sobre el lienzo claro
  ctx.fillStyle = "rgba(255,255,255,0.94)";
  const r = 20;
  ctx.beginPath();
  ctx.moveTo(r, 6); ctx.lineTo(512 - r, 6); ctx.quadraticCurveTo(506, 6, 506, 6 + r);
  ctx.lineTo(506, 90 - r); ctx.quadraticCurveTo(506, 90, 512 - r, 90);
  ctx.lineTo(r, 90); ctx.quadraticCurveTo(6, 90, 6, 90 - r);
  ctx.lineTo(6, 6 + r); ctx.quadraticCurveTo(6, 6, r, 6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.font = "bold 38px 'Segoe UI', system-ui, sans-serif";
  ctx.fillStyle = colorHex;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(texto, 256, 50, 480);
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex, transparent: true, depthTest: false, depthWrite: false,
  }));
  const w = Math.max(0.9, anchoM || 1);
  sprite.scale.set(w, w * (96 / 512), 1);
  sprite.renderOrder = 10;
  return sprite;
}

// ancho real (m) de la etiqueta según la longitud del texto
function anchoEtiquetaFlujo3D(texto) {
  return clamp(0.42 + texto.length * 0.054, 0.8, 2.6);
}

/* ---------- disco suave para las partículas de aire ---------- */
function crearTexturaPuntoFlujo3D() {
  if (flujo3d._puntoTex) return flujo3d._puntoTex;
  const c = document.createElement("canvas");
  c.width = 64; c.height = 64;
  const g = c.getContext("2d");
  g.beginPath(); g.arc(32, 32, 25, 0, Math.PI * 2);
  g.fillStyle = "#ffffff"; g.fill();
  g.lineWidth = 5; g.strokeStyle = "rgba(255,255,255,0.55)"; g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  flujo3d._puntoTex = tex;
  return tex;
}

/* ---------- reconstrucción de la escena a escala real ---------- */
function reconstruirEscenaFlujo3D(firma) {
  const scene = flujo3d.scene;
  if (!scene) return;
  const geo = flujo.geo, G = flujo.grid, carga = flujo.carga, cfg = flujo.config;
  const H = geo.H;
  const cx = geo.g.centroide[0], cy = geo.g.centroide[1];

  if (flujo3d.raiz) {
    scene.remove(flujo3d.raiz);
    liberarGrupo(flujo3d.raiz);
    flujo3d.raiz = null;
  }
  flujo3d._puntoTex = null;
  // la textura del mapa térmico se recrea (su canvas puede seguir vivo)
  flujo3d.heatTex = null;
  flujo3d.heatCanvas = null;
  flujo3d.heat = null;
  flujo3d.grupoPallets = null;
  flujo3d.etiquetas = null;
  flujo3d.particulas = null;
  flujo3d.estelas = null;
  flujo3d.lineas = null;
  flujo3d.flechas = null;
  flujo3d.rotores = [];
  flujo3d.anillos = [];
  flujo3d.chorros = [];

  flujo3d.centro.x = cx;
  flujo3d.centro.y = cy;
  flujo3d.H = H;

  const raiz = new THREE.Group();
  raiz.name = "flujo3d-raiz";
  const pol = geo.poligono;
  const ptsCentrados = pol.map((q) => ({ x: q.x - cx, y: q.y - cy }));
  const n = ptsCentrados.length;

  /* ----- suelo ----- */
  const shapePts = ptsCentrados.map((q) => ({ x: q.x, y: -q.y }));
  let a2 = 0;
  for (let i = 0; i < shapePts.length; i++) {
    const a = shapePts[i], b = shapePts[(i + 1) % shapePts.length];
    a2 += a.x * b.y - b.x * a.y;
  }
  if (a2 < 0) shapePts.reverse();
  const shape = new THREE.Shape();
  shapePts.forEach((q, i) => { if (i === 0) shape.moveTo(q.x, q.y); else shape.lineTo(q.x, q.y); });
  shape.closePath();

  const piso = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshStandardMaterial({ color: 0xe8eef6, roughness: 0.95, metalness: 0.02, side: THREE.DoubleSide })
  );
  piso.rotation.x = -Math.PI / 2;
  piso.position.y = 0;
  raiz.add(piso);

  // mapa térmico (canvas cols×rows) proyectado sobre el suelo
  const heatTex = crearTexturaCalor3D();
  if (heatTex) {
    const wHeat = G.cols * G.cell, hHeat = G.rows * G.cell;
    const mallaCalor = new THREE.Mesh(
      new THREE.PlaneGeometry(wHeat, hHeat),
      new THREE.MeshBasicMaterial({
        map: heatTex, transparent: true, opacity: 0.92, depthWrite: false,
        side: THREE.DoubleSide, toneMapped: false,
      })
    );
    mallaCalor.rotation.x = -Math.PI / 2;
    mallaCalor.position.set(G.x0 + wHeat / 2 - cx, 0.022, G.y0 + hHeat / 2 - cy);
    mallaCalor.renderOrder = 1;
    raiz.add(mallaCalor);
    flujo3d.heat = { mesh: mallaCalor };
  }

  /* ----- techo y muros translúcidos ----- */
  const techo = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshBasicMaterial({
      color: 0x60a5fa, transparent: true, opacity: 0.045, side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  techo.rotation.x = -Math.PI / 2;
  techo.position.y = H;
  raiz.add(techo);

  const matPared = new THREE.MeshBasicMaterial({
    color: 0x3b82f6, transparent: true, opacity: 0.055, side: THREE.DoubleSide, depthWrite: false,
  });
  const aristas = [];
  for (let i = 0; i < n; i++) {
    const a = ptsCentrados[i], b = ptsCentrados[(i + 1) % n];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) continue;
    const mx = (a.x + b.x) / 2, mz = (a.y + b.y) / 2;
    const muro = new THREE.Mesh(new THREE.PlaneGeometry(len, H), matPared);
    muro.position.set(mx, H / 2, mz);
    muro.rotation.y = Math.atan2(-dy, dx);
    muro.renderOrder = 2;
    raiz.add(muro);

    aristas.push(
      new THREE.Vector3(a.x, 0.015, a.y), new THREE.Vector3(b.x, 0.015, b.y),
      new THREE.Vector3(a.x, H, a.y), new THREE.Vector3(b.x, H, b.y),
      new THREE.Vector3(a.x, 0.015, a.y), new THREE.Vector3(a.x, H, a.y)
    );
  }
  const mallaAristas = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(aristas),
    new THREE.LineBasicMaterial({ color: 0x1f6fd1, transparent: true, opacity: 0.62 })
  );
  raiz.add(mallaAristas);

  /* ----- evaporadores del catálogo a escala real ----- */
  if (geo.equipos.length) {
    const matsEq = crearMaterialesEquipo();
    geo.equipos.forEach((u) => {
      const grupoEq = construirEquipo3D(u.eq, matsEq, false);
      grupoEq.position.set(u.x - cx, u.bottomY, u.z - cy);
      grupoEq.rotation.y = u.yaw;
      grupoEq.traverse((o) => {
        if (o.userData && o.userData.rotor) flujo3d.rotores.push(o);
      });
      raiz.add(grupoEq);
    });
  }

  /* ----- carga apilada (pallets reales con altura real) ----- */
  const grupoPallets = new THREE.Group();
  const hCarga = Math.max(0.02, Math.min(carga.h || 0, H));
  if (flujo.pallets.length && hCarga > 0.01) {
    const matMadera = new THREE.MeshStandardMaterial({ color: 0x8b5e34, roughness: 0.88, metalness: 0.02 });
    const matCarga = new THREE.MeshStandardMaterial({
      color: 0xd9b382, roughness: 0.76, metalness: 0.02, transparent: true, opacity: 0.92,
    });
    const matBorde = new THREE.LineBasicMaterial({ color: 0x7a5230, transparent: true, opacity: 0.38 });
    const altoPallet = Math.min(0.14, hCarga * 0.16);
    const altoCarga = Math.max(0.02, hCarga - altoPallet);
    const geoBase = new THREE.BoxGeometry(1, 1, 1);
    const geoCaja = new THREE.BoxGeometry(1, 1, 1);
    const geoBorde = new THREE.EdgesGeometry(geoCaja);
    flujo.pallets.forEach((p) => {
      if (p.w < 0.02 || p.h < 0.02) return;
      const g = new THREE.Group();
      const base = new THREE.Mesh(geoBase, matMadera);
      base.scale.set(p.w * 0.985, altoPallet, p.h * 0.985);
      base.position.y = altoPallet / 2;
      g.add(base);
      const caja = new THREE.Mesh(geoCaja, matCarga);
      caja.scale.set(p.w * 0.94, altoCarga, p.h * 0.94);
      caja.position.y = altoPallet + altoCarga / 2;
      g.add(caja);
      const borde = new THREE.LineSegments(geoBorde, matBorde);
      borde.scale.copy(caja.scale);
      borde.position.y = caja.position.y;
      g.add(borde);
      g.position.set(p.x + p.w / 2 - cx, 0, p.y + p.h / 2 - cy);
      grupoPallets.add(g);
    });
  }
  raiz.add(grupoPallets);
  flujo3d.grupoPallets = grupoPallets;

  /* ----- puertas, cortinas de aire / PVC e infiltración ----- */
  const cortina = cfg.doorOpen ? cortinaFlujo() : "ninguna";
  const pH = Math.min(H * 0.80, 2.0);
  geo.puertas.forEach((pu) => {
    const theta = Math.atan2(-pu.uy, pu.ux);
    const mx = pu.mx - cx, mz = pu.my - cy;
    const nx = pu.nx, ny = pu.ny, ux = pu.ux, uy = pu.uy;
    const w = pu.ancho * 0.97;

    // marco de la puerta (siempre visible)
    const marcoPts = [
      new THREE.Vector3(pu.x1 - cx, 0.02, pu.y1 - cy), new THREE.Vector3(pu.x1 - cx, pH + 0.05, pu.y1 - cy),
      new THREE.Vector3(pu.x2 - cx, 0.02, pu.y2 - cy), new THREE.Vector3(pu.x2 - cx, pH + 0.05, pu.y2 - cy),
      new THREE.Vector3(pu.x1 - cx, pH + 0.05, pu.y1 - cy), new THREE.Vector3(pu.x2 - cx, pH + 0.05, pu.y2 - cy),
    ];
    const marco = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(marcoPts),
      new THREE.LineBasicMaterial({ color: 0xc2410c, transparent: true, opacity: 0.9 })
    );
    raiz.add(marco);

    if (!cfg.doorOpen) {
      // puerta cerrada: hoja metálica
      const hoja = new THREE.Mesh(
        new THREE.BoxGeometry(w, pH, 0.07),
        new THREE.MeshStandardMaterial({ color: 0x8ea2b8, metalness: 0.5, roughness: 0.42 })
      );
      hoja.position.set(mx, pH / 2, mz);
      hoja.rotation.y = theta;
      raiz.add(hoja);
      return;
    }

    // puerta abierta: halo cálido en el umbral (más intenso sin cortina)
    const halo = new THREE.Mesh(
      new THREE.PlaneGeometry(w, pH * 0.92),
      new THREE.MeshBasicMaterial({
        color: 0xf97316, transparent: true, opacity: cortina === "ninguna" ? 0.13 : 0.06,
        depthWrite: false, side: THREE.DoubleSide,
      })
    );
    halo.position.set(mx + nx * 0.03, pH * 0.46, mz + ny * 0.03);
    halo.rotation.y = theta;
    halo.renderOrder = 3;
    raiz.add(halo);

    const mancha = new THREE.Mesh(
      new THREE.CircleGeometry(pu.ancho * (cortina === "ninguna" ? 0.85 : 0.55), 24),
      new THREE.MeshBasicMaterial({
        color: 0xf97316, transparent: true, opacity: cortina === "ninguna" ? 0.20 : 0.08,
        depthWrite: false,
      })
    );
    mancha.rotation.x = -Math.PI / 2;
    mancha.position.set(mx + nx * (cortina === "ninguna" ? 0.45 : 0.28), 0.03, mz + ny * (cortina === "ninguna" ? 0.45 : 0.28));
    mancha.renderOrder = 1;
    raiz.add(mancha);

    if (cortina === "aire") {
      // cortina de aire: rejilla superior + lámina de aire direccional
      const caja = new THREE.Mesh(
        new THREE.BoxGeometry(w * 1.04, 0.10, 0.20),
        new THREE.MeshStandardMaterial({ color: 0xdbeafe, metalness: 0.45, roughness: 0.32 })
      );
      caja.position.set(mx + nx * 0.12, pH + 0.10, mz + ny * 0.12);
      caja.rotation.y = theta;
      raiz.add(caja);
      const lamina = new THREE.Mesh(
        new THREE.PlaneGeometry(w * 0.94, pH * 0.90),
        new THREE.MeshBasicMaterial({
          color: 0x0284c7, transparent: true, opacity: 0.24, depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      lamina.position.set(mx + nx * 0.12, pH * 0.48, mz + ny * 0.12);
      lamina.rotation.y = theta;
      lamina.renderOrder = 4;
      raiz.add(lamina);
    } else if (cortina === "pvc") {
      // cortina de PVC: riel superior + láminas flexibles
      const riel = new THREE.Mesh(
        new THREE.BoxGeometry(w * 1.02, 0.05, 0.06),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.65, roughness: 0.32 })
      );
      riel.position.set(mx + nx * 0.05, pH + 0.02, mz + ny * 0.05);
      riel.rotation.y = theta;
      raiz.add(riel);
      const nTiras = clamp(Math.round(pu.ancho / 0.16), 5, 9);
      const anchoTira = (w * 0.98) / nTiras;
      const matTira = new THREE.MeshBasicMaterial({
        color: 0x3b82f6, transparent: true, opacity: 0.26, depthWrite: false,
        side: THREE.DoubleSide,
      });
      const altoTira = pH * 0.88;
      for (let k = 0; k < nTiras; k++) {
        const off = -w * 0.49 + (k + 0.5) * anchoTira;
        const tira = new THREE.Mesh(new THREE.PlaneGeometry(anchoTira * 0.88, altoTira), matTira);
        tira.position.set(mx + ux * off + nx * 0.05, altoTira / 2 + 0.02, mz + uy * off + ny * 0.05);
        tira.rotation.y = theta;
        tira.renderOrder = 4;
        raiz.add(tira);
      }
    }
  });

  /* ----- etiquetas 3D: referencia y medidas reales de cada evaporador y del recinto ----- */
  {
    const grupoEtiquetas = new THREE.Group();
    grupoEtiquetas.name = "flujo3d-etiquetas";
    geo.equipos.forEach((u) => {
      const eq = u.eq;
      const txt = `${eq.ref || eq.corto || eq.serie} · ${fmt(eq.L, 2)}×${fmt(eq.A, 2)}×${fmt(eq.P, 2)} m`;
      const sp = crearSpriteEtiquetaFlujo3D(txt, "#0369a1", anchoEtiquetaFlujo3D(txt));
      // etiquetas separadas del centro: se abren hacia fuera y se escalonan en altura
      const ladoEt = u.x >= cx ? 1 : -1;
      sp.position.set(
        u.x - cx + ladoEt * 0.55,
        u.bottomY + eq.A + 0.20 + ((u.indice || 0) % 2) * 0.40,
        u.z - cy
      );
      grupoEtiquetas.add(sp);
    });
    const txtRecinto = `Recinto ${fmt(geo.g.largo, 2)} × ${fmt(geo.g.ancho, 2)} × ${fmt(H, 2)} m`;
    const spR = crearSpriteEtiquetaFlujo3D(txtRecinto, "#b45309", anchoEtiquetaFlujo3D(txtRecinto) * 1.05);
    // el rótulo del recinto va sobre la esquina superior para no tapar los equipos
    const bR = geo.g.bbox;
    spR.position.set((bR.minX + bR.maxX) / 2 - cx + (bR.maxX - bR.minX) / 2 - 1.0, H + 0.24, (bR.minY + bR.maxY) / 2 - cy - (bR.maxY - bR.minY) / 2 + 0.25);
    grupoEtiquetas.add(spR);
    raiz.add(grupoEtiquetas);
    flujo3d.etiquetas = grupoEtiquetas;
  }

  /* ----- chorros fríos de descarga (volumen 3D) ----- */
  const grupoChorros = new THREE.Group();
  const fuenteChorros = (flujo.jets && flujo.jets.length)
    ? flujo.jets
    : flujo.frentes.map((f) => ({ ox: f.ox, oy: f.oy, fx: f.fx, fy: f.fy, L: (f.alcance || 1.2) * 0.9, ancho: f.ancho }));
  const matChorro = new THREE.MeshBasicMaterial({
    color: 0x2563eb, transparent: true, opacity: 0.19, depthWrite: false,
    side: THREE.DoubleSide,
  });
  fuenteChorros.forEach((j, fi) => {
    const f = flujo.frentes[fi];
    const u = f ? f.u : null;
    const radio = Math.max(0.16, (j.ancho || 0.8) * 0.42);
    // el cono se recorta en el borde del recinto para no atravesar las paredes
    const borde = distanciaAPoligonoFlujo3D(j.ox, j.oy, j.fx, j.fy, geo.poligono);
    const L = Math.max(0.18, Math.min(Math.max(0.25, j.L), borde - radio * 0.35));
    const yBoca = u ? clamp(u.bottomY + u.eq.A * 0.5, 0.12, H - 0.1) : H * 0.7;
    const cono = new THREE.Mesh(new THREE.ConeGeometry(radio, L, 20, 1, true), matChorro);
    const dir = new THREE.Vector3(j.fx, 0, j.fy);
    cono.quaternion.setFromUnitVectors(flujo3d._abajo, dir);
    cono.position.set(j.ox + j.fx * (L / 2) - cx, yBoca, j.oy + j.fy * (L / 2) - cy);
    cono.renderOrder = 5;
    grupoChorros.add(cono);
    flujo3d.chorros.push(cono);
  });
  raiz.add(grupoChorros);

  /* ----- líneas de corriente en 3D (coloreadas por temperatura) ----- */
  if (flujo.lineas && flujo.lineas.length) {
    const lpos = [], lcol = [];
    flujo.lineas.forEach((linea, li) => {
      for (let j = 0; j < linea.length - 1; j++) {
        const a = linea[j], b = linea[j + 1];
        const ha = alturaFlujo3D(a.x, a.y, H * 0.42 + 0.15 * Math.sin(j * 0.16 + li * 1.7));
        const hb = alturaFlujo3D(b.x, b.y, H * 0.42 + 0.15 * Math.sin((j + 1) * 0.16 + li * 1.7));
        const ta = clamp(muestrearTempFlujo(a.x, a.y, G.temp, 0), 0, 1);
        const tb = clamp(muestrearTempFlujo(b.x, b.y, G.temp, 0), 0, 1);
        const ca = colorFlujoRGB(ta), cb = colorFlujoRGB(tb);
        lpos.push(a.x - cx, ha, a.y - cy, b.x - cx, hb, b.y - cy);
        lcol.push(ca[0] / 255, ca[1] / 255, ca[2] / 255, cb[0] / 255, cb[1] / 255, cb[2] / 255);
      }
    });
    if (lpos.length) {
      const geoL = new THREE.BufferGeometry();
      geoL.setAttribute("position", new THREE.Float32BufferAttribute(lpos, 3));
      geoL.setAttribute("color", new THREE.Float32BufferAttribute(lcol, 3));
      const matL = new THREE.LineBasicMaterial({
        vertexColors: true, transparent: true, opacity: 0.80, depthWrite: false,
      });
      const mallaL = new THREE.LineSegments(geoL, matL);
      mallaL.frustumCulled = false;
      mallaL.renderOrder = 6;
      raiz.add(mallaL);
      flujo3d.lineas = mallaL;
    }
  }

  /* ----- flechas de velocidad (campo vectorial 3D) ----- */
  {
    const paso = Math.max(2, Math.round(0.55 / G.cell));
    const ini = Math.floor(paso / 2);
    const items = [];
    const hFlecha = clamp(Math.max(hCarga + 0.12, H * 0.36), 0.25, Math.max(0.3, H - 0.16));
    for (let r = ini; r < G.rows; r += paso) {
      for (let c = ini; c < G.cols; c += paso) {
        const i = r * G.cols + c;
        if (!G.activo[i] || G.pallet[i] >= 0) continue;
        const m = G.vel[i];
        if (m < 0.12) continue;
        items.push({
          x: G.x0 + (c + 0.5) * G.cell - cx,
          z: G.y0 + (r + 0.5) * G.cell - cy,
          ux: G.vx[i] / m, uy: G.vy[i] / m,
          f: Math.min(1, m / 2.4), temp: G.temp[i],
        });
      }
    }
    if (items.length) {
      const geoA = new THREE.ConeGeometry(0.042, 0.16, 8);
      geoA.translate(0, 0.03, 0);
      const matA = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false });
      const inst = new THREE.InstancedMesh(geoA, matA, items.length);
      const dummy = flujo3d._dummy, q = flujo3d._q, col = flujo3d._color;
      const up = flujo3d._arriba, dir = new THREE.Vector3();
      items.forEach((it, k) => {
        dir.set(it.ux, 0, it.uy).normalize();
        q.setFromUnitVectors(up, dir);
        dummy.position.set(it.x, hFlecha, it.z);
        dummy.quaternion.copy(q);
        dummy.scale.setScalar(0.72 + 0.55 * it.f);
        dummy.updateMatrix();
        inst.setMatrixAt(k, dummy.matrix);
        const cc = colorFlujoRGB(it.temp);
        col.setRGB(cc[0] / 255, cc[1] / 255, cc[2] / 255);
        inst.setColorAt(k, col);
      });
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.frustumCulled = false;
      inst.renderOrder = 6;
      raiz.add(inst);
      flujo3d.flechas = inst;
    }
  }

  /* ----- anillos de succión (retorno cálido) ----- */
  {
    const grupoAnillos = new THREE.Group();
    const matAnillo = new THREE.MeshBasicMaterial({
      color: 0xf97316, transparent: true, opacity: 0.62, depthWrite: false,
      side: THREE.DoubleSide,
    });
    const lista = [];
    (flujo.succiones || []).forEach((s) => {
      const radio = Math.max(0.15, (s.r || 0.3) * 1.35);
      const anillo = new THREE.Mesh(new THREE.TorusGeometry(radio, Math.max(0.010, radio * 0.06), 6, 26), matAnillo);
      anillo.rotation.x = -Math.PI / 2;
      anillo.position.set(s.x - cx, 0.06, s.y - cy);
      anillo.renderOrder = 4;
      grupoAnillos.add(anillo);
      lista.push({ mesh: anillo, fase: lista.length * 0.9 });
    });
    raiz.add(grupoAnillos);
    flujo3d.anillos = lista;
  }

  /* ----- partículas de aire (3D) y sus estelas ----- */
  {
    const ps = flujo.particles || [];
    const nP = ps.length;
    const MAX_TRAIL = 26;
    const MAX_SEG = nP * (MAX_TRAIL - 1);
    if (nP > 0) {
      const posP = new Float32Array(nP * 3);
      const colP = new Float32Array(nP * 3);
      const geoP = new THREE.BufferGeometry();
      geoP.setAttribute("position", new THREE.BufferAttribute(posP, 3));
      geoP.setAttribute("color", new THREE.BufferAttribute(colP, 3));
      const matP = new THREE.PointsMaterial({
        size: 0.105, map: crearTexturaPuntoFlujo3D(), alphaTest: 0.22,
        vertexColors: true, transparent: true, opacity: 0.98,
        depthWrite: false, sizeAttenuation: true,
      });
      const points = new THREE.Points(geoP, matP);
      points.frustumCulled = false;
      points.renderOrder = 7;
      raiz.add(points);

      const posT = new Float32Array(Math.max(1, MAX_SEG) * 2 * 3);
      const colT = new Float32Array(Math.max(1, MAX_SEG) * 2 * 3);
      const geoT = new THREE.BufferGeometry();
      geoT.setAttribute("position", new THREE.BufferAttribute(posT, 3));
      geoT.setAttribute("color", new THREE.BufferAttribute(colT, 3));
      const matT = new THREE.LineBasicMaterial({
        vertexColors: true, transparent: true, opacity: 0.34, depthWrite: false,
      });
      const lines = new THREE.LineSegments(geoT, matT);
      lines.frustumCulled = false;
      lines.renderOrder = 6;
      raiz.add(lines);

      flujo3d.particulas = { points, geo: geoP, pos: posP, col: colP, n: nP };
      flujo3d.estelas = { lines, geo: geoT, pos: posT, col: colT, maxVerts: Math.max(1, MAX_SEG) * 2 };
    }
  }

  scene.add(raiz);
  flujo3d.raiz = raiz;
  flujo3d.firma = firma;

  const dims = { largo: geo.g.largo, ancho: geo.g.ancho, H };
  const prev = flujo3d.dims;
  const cambioCuarto = !prev ||
    Math.abs(prev.largo - dims.largo) > 0.02 ||
    Math.abs(prev.ancho - dims.ancho) > 0.02 ||
    Math.abs(prev.H - dims.H) > 0.02;
  flujo3d.dims = dims;
  if (cambioCuarto || !flujo3d.camaraLista) {
    flujo3d.camaraLista = true;
    setVistaFlujo3D(flujo.config.vista || "perspectiva");
  }
}

/* ---------- capas visibles ---------- */
function actualizarCapas3D() {
  const cap = flujo.capas;
  if (flujo3d.heat) flujo3d.heat.mesh.visible = !!cap.heat;
  if (flujo3d.grupoPallets) flujo3d.grupoPallets.visible = !!cap.pallets;
  if (flujo3d.etiquetas) flujo3d.etiquetas.visible = !!cap.labels;
  if (flujo3d.particulas) flujo3d.particulas.points.visible = !!cap.particles;
  if (flujo3d.estelas) flujo3d.estelas.lines.visible = !!cap.particles;
  if (flujo3d.lineas) flujo3d.lineas.visible = !!cap.stream;
  if (flujo3d.flechas) flujo3d.flechas.visible = !!cap.arrows;
  flujo3d.anillos.forEach((a) => { a.mesh.visible = !!cap.arrows || !!cap.stream; });
}

/* ---------- actualización de partículas y estelas ---------- */
function actualizarParticulas3D() {
  const P = flujo3d.particulas, E = flujo3d.estelas, ps = flujo.particles, G = flujo.grid;
  if (!P || !ps || !G) return;
  const cx = flujo3d.centro.x, cy = flujo3d.centro.y, H = flujo3d.H;
  const pos = P.pos, col = P.col;
  const n = Math.min(P.n, ps.length);
  const MAX_TRAIL = 26;

  let ti = 0;
  const tpos = E ? E.pos : null, tcol = E ? E.col : null;

  for (let k = 0; k < n; k++) {
    const q = ps[k];
    const zq = q.z === undefined ? H * 0.5 : q.z;
    const wy = clamp(zq, 0.04, Math.max(0.1, H - 0.04));
    pos[k * 3] = q.x - cx;
    pos[k * 3 + 1] = wy;
    pos[k * 3 + 2] = q.y - cy;
    const c = colorFlujoRGB(q.t);
    col[k * 3] = c[0] / 255; col[k * 3 + 1] = c[1] / 255; col[k * 3 + 2] = c[2] / 255;

    if (tpos) {
      const tr = q.trail || [];
      const lim = Math.min(tr.length, MAX_TRAIL);
      for (let j = 1; j < lim; j++) {
        const a = tr[j - 1], b = tr[j];
        if (ti + 1 >= E.maxVerts) break;
        const ya = clamp(a.z === undefined ? wy : a.z, 0.04, Math.max(0.1, H - 0.04));
        const yb = clamp(b.z === undefined ? wy : b.z, 0.04, Math.max(0.1, H - 0.04));
        tpos[ti * 3] = a.x - cx; tpos[ti * 3 + 1] = ya; tpos[ti * 3 + 2] = a.y - cy;
        tpos[(ti + 1) * 3] = b.x - cx; tpos[(ti + 1) * 3 + 1] = yb; tpos[(ti + 1) * 3 + 2] = b.y - cy;
        const ta = clamp(muestrearTempFlujo(a.x, a.y, G.temp, 0), 0, 1);
        const tb = clamp(muestrearTempFlujo(b.x, b.y, G.temp, 0), 0, 1);
        const ca = colorFlujoRGB(ta), cb = colorFlujoRGB(tb);
        tcol[ti * 3] = ca[0] / 255; tcol[ti * 3 + 1] = ca[1] / 255; tcol[ti * 3 + 2] = ca[2] / 255;
        tcol[(ti + 1) * 3] = cb[0] / 255; tcol[(ti + 1) * 3 + 1] = cb[1] / 255; tcol[(ti + 1) * 3 + 2] = cb[2] / 255;
        ti += 2;
      }
    }
  }
  // partículas sobrantes (si cambiara el nº): al origen sin brillo
  for (let k = n; k < P.n; k++) {
    pos[k * 3] = 0; pos[k * 3 + 1] = -10; pos[k * 3 + 2] = 0;
  }
  P.geo.attributes.position.needsUpdate = true;
  P.geo.attributes.color.needsUpdate = true;

  if (E) {
    for (let i = ti; i < E.maxVerts; i++) {
      tpos[i * 3] = 0; tpos[i * 3 + 1] = -10; tpos[i * 3 + 2] = 0;
    }
    E.geo.attributes.position.needsUpdate = true;
    E.geo.attributes.color.needsUpdate = true;
  }
}

/* ---------- fotograma 3D ---------- */
function renderFlujo3D() {
  if (!flujo3d.listo || !flujo3d.renderer || !flujo3d.scene || !flujo3d.camera) return;
  const ahora = typeof performance !== "undefined" ? performance.now() : Date.now();
  const dt = Math.min(0.06, Math.max(0, (ahora - (flujo3d.ultimo || ahora)) / 1000));
  flujo3d.ultimo = ahora;
  const fan = flujo.geo ? (flujo.config.fanSpeed || 1) : 1;
  for (const rotor of flujo3d.rotores) {
    rotor.rotation.z -= (rotor.userData.vel || 5) * (0.35 + 0.65 * fan) * dt;
  }
  const tt = ahora / 1000;
  flujo3d.anillos.forEach((a) => {
    const k = 0.86 + 0.22 * Math.sin(tt * 2.6 + a.fase);
    a.mesh.scale.setScalar(k);
  });
  if (flujo3d.controls) flujo3d.controls.update();
  flujo3d.renderer.render(flujo3d.scene, flujo3d.camera);
}

/** Dibuja la simulación de flujo en 3D real (la llama dibujarFlujo de flujo.js). */
function dibujarFlujo3D() {
  if (!flujo3d.listo) {
    if (!initFlujo3D()) return;
  }
  const geo = flujo.geo, G = flujo.grid;
  if (!geo || !G || !flujo.ajustado) return;
  // si el contenedor cambió de tamaño se actualiza el lienzo; si aún no tiene medidas se conserva el anterior
  redimensionarFlujo3D(false);
  const firma = firmaEscenaFlujo3D();
  if (!flujo3d.raiz || firma !== flujo3d.firma) reconstruirEscenaFlujo3D(firma);
  if (!flujo3d.raiz) return;

  if (flujo.capas.heat) {
    actualizarHeatFlujo();
    const tex = crearTexturaCalor3D();
    if (tex) tex.needsUpdate = true;
  }
  actualizarCapas3D();
  actualizarParticulas3D();
  renderFlujo3D();
}
