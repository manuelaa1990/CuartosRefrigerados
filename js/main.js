/* ============================================================
   main.js — recinto, forma en cm, catálogo, puertas y eventos
   ============================================================ */

/* ---------- dimensiones en centímetros del cuarto aislado ---------- */
function leerDimsCm() {
  return {
    largo: num("largoCm", 710, 50, 6000) / 100,
    ancho: num("anchoCm", 330, 50, 6000) / 100,
    anchoMenor: num("anchoMenorCm", 260, 30, 6000) / 100,
    brazoH: num("brazoHCm", 180, 20, 6000) / 100,
    brazoV: num("brazoVCm", 220, 20, 6000) / 100,
    alto: num("altoCm", 210, 50, 1500) / 100,
  };
}

function pintarDimsCm(d, forzar) {
  const set = (id, m, step) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (!forzar && document.activeElement === el) return;
    const cm = Math.round(m * 100);
    el.value = String(step ? Math.round(cm / step) * step : cm);
  };
  set("largoCm", d.largo, 1);
  set("anchoCm", d.ancho, 1);
  set("anchoMenorCm", d.anchoMenor, 1);
  set("brazoHCm", d.brazoH, 1);
  set("brazoVCm", d.brazoV, 1);
  set("altoCm", d.alto, 1);
}

function leerSeparaciones() {
  estado.equipos.sepPared = clamp(Math.round(num("sepPared", 0.3, 0.1, 0.5) * 10) / 10, 0.1, 0.5);
  estado.equipos.sepLados = clamp(Math.round(num("sepLados", 0.6, 0.2, 2.0) * 5) / 5, 0.2, 2.0);
}

function leerEstadoDesdeInputs() {
  leerSeparaciones();
  if (estado.recinto.tipo === "aislado") {
    for (let k = 0; k < 2; k++) {
      if (estado.puertas[k]) estado.puertas[k].pos = num(`puerta${k + 1}Pos`, 0, -100, 100);
    }
  }
}

/* ---------- puertas ---------- */
function leerPuertasDesdeSelects() {
  const n = estado.planta.puntos.length;
  if (estado.recinto.tipo !== "aislado") {
    estado.puertas = [{ lado: Math.min(1, n - 1), pos: 0 }];
    return;
  }
  for (let k = 0; k < 2; k++) {
    const sel = document.getElementById(`puerta${k + 1}Lado`);
    if (!sel || !estado.puertas[k]) continue;
    const v = parseInt(sel.value, 10);
    estado.puertas[k].lado = clamp(Number.isFinite(v) ? v : 0, 0, n - 1);
  }
}

function poblarSelectPuertas() {
  const n = estado.planta.puntos.length;
  const esAislado = estado.recinto.tipo === "aislado";
  if (!esAislado) estado.puertas = [{ lado: Math.min(1, n - 1), pos: 0 }];
  if (esAislado && estado.puertas.length < 2) {
    estado.puertas = [
      { lado: Math.min(3, n - 1), pos: 0 },
      { lado: Math.min(1, n - 1), pos: 0 },
    ];
  }
  for (let k = 0; k < 2; k++) {
    const sel = document.getElementById(`puerta${k + 1}Lado`);
    if (!sel) continue;
    if (sel.options.length !== n) {
      sel.innerHTML = "";
      for (let i = 0; i < n; i++) {
        const o = document.createElement("option");
        o.value = String(i);
        o.textContent = `Lado ${i + 1}`;
        sel.appendChild(o);
      }
    }
    const pu = esAislado ? estado.puertas[k] : estado.puertas[0];
    if (pu) {
      pu.lado = clamp(pu.lado, 0, n - 1);
      sel.value = String(pu.lado);
    }
    sel.disabled = !esAislado;
  }
  if (esAislado) {
    for (let k = 0; k < 2; k++) {
      const inp = document.getElementById(`puerta${k + 1}Pos`);
      if (inp) {
        inp.disabled = false;
        if (document.activeElement !== inp) inp.value = fmt(estado.puertas[k].pos, 1).replace(/\.0$/, "");
      }
    }
  } else {
    for (let k = 0; k < 2; k++) {
      const inp = document.getElementById(`puerta${k + 1}Pos`);
      if (inp) { inp.disabled = true; inp.value = "0"; }
    }
  }
}

/* ---------- forma, recinto y aislamiento ---------- */
function actualizarFilasForma() {
  const forma = estado.recinto.forma || "rect";
  const esAislado = estado.recinto.tipo === "aislado";
  const mostrar = (id, on) => { const el = document.getElementById(id); if (el) el.hidden = !on; };
  mostrar("filaAnchoMenor", !esAislado || forma === "trapecio");
  mostrar("filaBrazoH", !esAislado || forma === "L");
  mostrar("filaBrazoV", !esAislado || forma === "L");
  const btns = { rect: "btnFormaRect", trapecio: "btnFormaTrapecio", L: "btnFormaL" };
  Object.keys(btns).forEach((k) => {
    const b = document.getElementById(btns[k]);
    if (!b) return;
    b.classList.toggle("activo", k === forma);
    b.disabled = !esAislado;
  });
  ["largoCm", "anchoCm", "anchoMenorCm", "brazoHCm", "brazoVCm", "altoCm"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.disabled = !esAislado;
  });
}

/** Actualiza la interfaz según el recinto activo (aislado / contáiner / reefer). */
function sincronizarRecintoUI() {
  const r = estado.recinto;
  const esAislado = r.tipo === "aislado";
  const rec = recintoEstandarActual();
  const setBtn = (id, on) => {
    const b = document.getElementById(id);
    if (!b) return;
    b.classList.toggle("activo", on);
    b.setAttribute("aria-pressed", on ? "true" : "false");
  };
  setBtn("recintoAislado", esAislado);
  setBtn("recintoContenedor", r.tipo === "contenedor");
  setBtn("recintoReefer", r.tipo === "reefer");

  const rowVar = document.getElementById("rowRecintoVar");
  if (rowVar) rowVar.hidden = esAislado;
  const selVar = document.getElementById("recintoVariante");
  if (selVar) {
    selVar.disabled = esAislado;
    if (r.variante) selVar.value = r.variante;
  }

  // dimensiones en cm
  let dims;
  if (esAislado) {
    dims = sanearDimsForma(r.forma || "rect", estado.aislado);
  } else {
    dims = { ...sanearDimsForma("rect", estado.aislado), largo: rec.variante.largo, ancho: rec.variante.ancho, alto: rec.variante.alto };
  }
  pintarDimsCm(dims, true);
  actualizarFilasForma();

  const notaRec = document.getElementById("recintoNota");
  if (notaRec) {
    if (esAislado) {
      notaRec.textContent = "Cuarto frío aislado: elige la forma, escribe las medidas interiores en centímetros y ajusta puertas y aislamiento.";
    } else {
      notaRec.textContent = `${rec.nota} Medidas interiores ${rec.variante.etiqueta}: ${Math.round(rec.variante.largo * 100)} × ${Math.round(rec.variante.ancho * 100)} × ${Math.round(rec.variante.alto * 100)} cm (L × A × H).`;
    }
  }
  const hintDims = document.getElementById("dimsHint");
  if (hintDims) {
    hintDims.textContent = esAislado
      ? "Medidas interiores en centímetros. Elige una forma estándar o cambia largo, ancho y alto."
      : "Dimensiones interiores de catálogo del contáiner/reefer: no editables (se asumen al seleccionar el recinto).";
  }

  // aislamiento
  const selMat = document.getElementById("aislamiento");
  const inpEsp = document.getElementById("espesor");
  const notaAis = document.getElementById("aislamientoNota");
  if (esAislado) {
    if (selMat) {
      selMat.disabled = false;
      if (estado.aislado.material) selMat.value = String(estado.aislado.material);
    }
    if (inpEsp) {
      inpEsp.disabled = false;
      if (document.activeElement !== inpEsp) inpEsp.value = String(Math.round(estado.aislado.espesor || 150));
    }
    if (notaAis) notaAis.hidden = true;
  } else {
    if (selMat) { selMat.value = String(rec.material); selMat.disabled = true; }
    if (inpEsp) { inpEsp.value = String(rec.espesor); inpEsp.disabled = true; }
    if (notaAis) {
      notaAis.hidden = false;
      notaAis.textContent = `Aislamiento asumido de catálogo: poliuretano inyectado de ${rec.espesor} mm (λ ${fmt(rec.material, 3)} W/m·K).`;
    }
  }

  // puertas
  const wrap = document.getElementById("puertasWrap");
  const notaPu = document.getElementById("puertasNota");
  if (wrap) wrap.hidden = !esAislado;
  if (notaPu) notaPu.hidden = esAislado;
}

/** Aplica forma y dimensiones actuales (aislado desde cm; contáiner/reefer de catálogo). */
function aplicarFormaActual() {
  avisoPlanta = "";
  if (estado.recinto.tipo === "aislado") {
    const raw = leerDimsCm();
    const forma = estado.recinto.forma || "rect";
    const sane = sanearDimsForma(forma, raw);
    const cambio = ["largo", "ancho", "anchoMenor", "brazoH", "brazoV", "alto"]
      .some((k) => Math.abs(raw[k] - sane[k]) > 1e-6);
    estado.aislado = { ...estado.aislado, ...sane, forma };
    estado.alto = sane.alto;
    estado.planta.puntos = puntosDeForma(forma, sane);
    estado.planta.lados = ladosDesdePuntos(estado.planta.puntos);
    if (cambio) avisoPlanta = "Algunas medidas se ajustaron para que la forma estándar cierre.";
    pintarDimsCm(sane, false);
  } else {
    const info = aplicarFormaEstado();
    void info;
    pintarDimsCm({ largo: 0, ancho: 0, anchoMenor: 0, brazoH: 0, brazoV: 0, alto: estado.alto }, true);
    sincronizarRecintoUI();
  }
}

function elegirRecinto(tipo) {
  const r = estado.recinto;
  if (tipo === r.tipo) return;
  if (r.tipo === "aislado") {
    // guardar el cuarto aislado tal como está en pantalla
    const raw = leerDimsCm();
    estado.aislado = {
      ...estado.aislado,
      ...sanearDimsForma(r.forma || "rect", raw),
      forma: r.forma || "rect",
      material: document.getElementById("aislamiento")?.value || estado.aislado.material,
      espesor: num("espesor", 150, 20, 500),
      puertas: estado.puertas.map((p) => ({ ...p })),
    };
  }
  r.tipo = tipo;
  if (tipo === "aislado") {
    const a = estado.aislado;
    r.forma = a.forma || "rect";
    estado.puertas = (a.puertas && a.puertas.length ? a.puertas : [{ lado: 3, pos: 0 }, { lado: 1, pos: 0 }])
      .map((p) => ({ ...p }));
  } else {
    const rec = RECINTOS_ESTANDAR[tipo];
    if (!rec.variantes[r.variante]) r.variante = "20";
    r.forma = "rect";
    estado.puertas = [{ lado: 1, pos: 0 }];
  }
  aplicarFormaEstado();
  sincronizarRecintoUI();
  sincronizarPuertasYInputs();
  reconstruirTodo();
  if (typeof encuadrar === "function") encuadrar(geometriaTermica(), estado.alto, true);
}

function elegirVariante(variante) {
  if (estado.recinto.tipo === "aislado") return;
  const rec = RECINTOS_ESTANDAR[estado.recinto.tipo];
  if (!rec || !rec.variantes[variante]) return;
  estado.recinto.variante = variante;
  aplicarFormaEstado();
  sincronizarRecintoUI();
  reconstruirTodo();
  if (typeof encuadrar === "function") encuadrar(geometriaTermica(), estado.alto, true);
}

function elegirForma(forma) {
  if (estado.recinto.tipo !== "aislado") return;
  const raw = leerDimsCm();
  estado.aislado = { ...estado.aislado, ...sanearDimsForma(estado.recinto.forma || "rect", raw) };
  estado.aislado.forma = forma;
  estado.recinto.forma = forma;
  aplicarFormaActual();
  actualizarFilasForma();
  reconstruirTodo();
}

/** Tras un ajuste de geometría: sincroniza puertas, inputs y avisos. */
function sincronizarPuertasYInputs() {
  poblarSelectPuertas();
  pintarAvisoPlanta();
}

function pintarAvisoPlanta() {
  const el = document.getElementById("avisoPlanta");
  if (!el) return;
  el.textContent = avisoPlanta ? `⚠️ ${avisoPlanta}` : "";
  el.hidden = !avisoPlanta;
}

/* ---------- evaporadores ---------- */
function actualizarControlesDifusor() {
  const tipo = document.getElementById("tipoDifusor")?.value || "bajoperfil";
  const n = document.getElementById("numDifusores");
  if (n) n.disabled = tipo === "piso";
  const gama = document.getElementById("gamaFrio");
  if (gama) gama.title = "Gama de temperatura estándar: HBP (0 a +10 °C), MBP (−10 a 0 °C), LBP (−25 a −15 °C).";
  // La serie DJ del PDF es solo de baja temperatura: al elegirla se fija LBP.
  if (tipo === "dj" && gama && gama.value !== "LBP") gama.value = "LBP";
  // La referencia comercial se repuebla con los modelos del PDF Lanxicool
  // (DD en MBP/HBP y media temperatura en LBP; DJ en baja temperatura) o,
  // para el resto de series, con el catálogo genérico por HP.
  if (typeof poblarSelectEquipo === "function") poblarSelectEquipo(false);
}

/** Datos de catálogo PDF del evaporador (área, motor, presión, tiro, desescarche). */
function textoDatosCatalogoPDF(eq) {
  if (!eq || eq.catalogo !== "lanxicool") return "";
  const partes = [];
  if (eq.area) partes.push(`${fmt(eq.area, 0)} m²`);
  if (eq.motorW) partes.push(`motor ${fmt(eq.motorW, 0)} W`);
  if (eq.presion) partes.push(`${fmt(eq.presion, 0)} Pa`);
  if (eq.tiroM) partes.push(`tiro ${fmt(eq.tiroM, 0)} m`);
  if (eq.descongelacionKw) partes.push(`desescarche ${fmt(eq.descongelacionKw, 1)} kW`);
  return partes.length ? ` · ${partes.join(" · ")}` : "";
}

function pintarPosicionesEquipos() {
  const el = document.getElementById("equiposPos");
  const cat = document.getElementById("equipoCatalogo");
  if (!el && !cat) return;
  const g = geometriaTermica();
  const H = estado.alto;
  const equipos = equiposPlanta(g, H);
  const eq = equipos[0] ? equipos[0].eq : null;
  if (cat && eq) {
    const dentro = equipos.filter((u) => !u.fuera).length;
    const excedeSep = equipos[0] && equipos[0].colocacion.excedePared;
    const fuente = eq.catalogo === "lanxicool" ? " · catálogo PDF Lanxicool" : "";
    cat.innerHTML = `<b>${eq.etiqueta}</b> · ${fmt(eq.L, 2)} × ${fmt(eq.A, 2)} × ${fmt(eq.P, 2)} m (L×A×F) · ` +
      `${eq.nFans} ventilador(es) axial(es) Ø ${Math.round(eq.D * 100)} cm · ` +
      `${fmt(eq.caudalNominal, 0)} m³/h · ${fmt(eq.capacidad, 1)} kW · ${fmt(eq.qFanReal, 0)} m³/h/vent.` +
      textoDatosCatalogoPDF(eq) + fuente +
      (dentro < equipos.length ? ' <span class="aviso-inline">⚠️ no cabe completo en el recinto</span>' : "") +
      (excedeSep ? ' <span class="aviso-inline">⚠️ con la separación a pared pedida no cabe</span>' : "");
  } else if (cat) {
    cat.textContent = "—";
  }
  if (!el) return;
  const sep = separacionesEquipos();
  const cm = (v) => `${Math.floor(v * 100 + 1e-6)} cm`;
  if (!equipos.length) { el.textContent = ""; return; }
  const partes = equipos.map((u, i) =>
    `E${i + 1} (${fmt(u.x, 2)}, ${fmt(u.z, 2)})${u.fuera ? " ⚠️ fuera" : ""}`);
  const c = equipos[0].colocacion;
  const avisos = [];
  if (c.excedePared && c.cabe) {
    avisos.push(`<span class="aviso-inline">⚠️ no cabe a ${cm(sep.sepPared)} de la pared: queda a ${cm(c.sepPared)} como mínimo</span>`);
  }
  if (!c.cabe) {
    avisos.push('<span class="aviso-inline">⚠️ no cabe completo: reduce equipos, referencia o separación</span>');
  } else if (c.lateralReducida) {
    avisos.push(`<span class="aviso-inline">⚠️ separación lateral reducida a ${cm(c.sepLados)} (pedida ${cm(sep.sepLados)})</span>`);
  }
  const paredTxt = !c.cabe ? "no cabe" : c.excedePared ? `${cm(sep.sepPared)} pedidos · ${cm(c.sepPared)} reales` : cm(sep.sepPared);
  const latTxt = !c.cabe ? "no cabe" : c.lateralReducida ? `${cm(sep.sepLados)} pedidos · ${cm(c.sepLados)} reales` : cm(sep.sepLados);
  el.innerHTML = `Ubicación: ${partes.join(" · ")}.<br>` +
    `Pared ${paredTxt} (pasos de 10 cm) · laterales/entre equipos ${latTxt} (pasos de 20 cm)` +
    (avisos.length ? " · " + avisos.join(" · ") : "");
}

/* ---------- reconstrucción completa ---------- */
function reconstruirTodo() {
  actualizarControlesDifusor();
  const g = geometriaTermica();
  const H = estado.alto;
  construirCuarto(g, H);
  calcular(g, H);
  actualizarTags(g, H);
  poblarSelectPuertas();
  pintarAvisoPlanta();
  pintarPosicionesEquipos();
  if (typeof notificarCambioPlantaFlujo === "function") notificarCambioPlantaFlujo();
}

/* ---------- pestañas: simulador (principal) y cálculo térmico (submenú) ---------- */
function mostrarSeccion(nombre) {
  const esFlujo = nombre === "flujo";
  const sc = document.getElementById("seccionCalculo");
  const sf = document.getElementById("seccionFlujo");
  const tc = document.getElementById("tabCalculo");
  const tf = document.getElementById("tabFlujo");
  if (sc) sc.hidden = esFlujo;
  if (sf) sf.hidden = !esFlujo;
  if (tc) {
    tc.classList.toggle("activo", !esFlujo);
    tc.setAttribute("aria-selected", String(!esFlujo));
  }
  if (tf) {
    tf.classList.toggle("activo", esFlujo);
    tf.setAttribute("aria-selected", String(esFlujo));
  }
  if (!esFlujo && typeof onResize === "function") {
    requestAnimationFrame(() => onResize());
  }
  if (typeof activarFlujo === "function") activarFlujo(esFlujo);
}

/* ---------- eventos ---------- */
const IDS_ENTRADA = [
  "largoCm", "anchoCm", "anchoMenorCm", "brazoHCm", "brazoVCm", "altoCm",
  "puerta1Pos", "puerta2Pos",
  "tipoDifusor", "gamaFrio", "hpEquipo", "numDifusores", "sepPared", "sepLados",
  "velDifusor", "deltaTaire",
  "tint", "text", "hr", "hrInt",
  "aislamiento", "espesor",
  "producto", "tempProducto", "masa", "personas", "luces", "potluz", "motores", "seguridad",
];

function refrescarDesdeInputs() {
  if (estado.recinto.tipo === "aislado") {
    // guardar aislamiento y puertas elegidos por el usuario
    const mat = document.getElementById("aislamiento");
    if (mat && mat.value) estado.aislado.material = mat.value;
    estado.aislado.espesor = num("espesor", 150, 20, 500);
    aplicarFormaActual();
    if (estado.puertas.length >= 2) {
      estado.aislado.puertas = estado.puertas.map((p) => ({ ...p }));
    }
  }
  leerEstadoDesdeInputs();
  reconstruirTodo();
}

function bindInputs() {
  IDS_ENTRADA.forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    const ev = el.tagName === "SELECT" ? "change" : "input";
    el.addEventListener(ev, refrescarDesdeInputs);
  });

  ["puerta1Lado", "puerta2Lado"].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener("change", () => {
      leerPuertasDesdeSelects();
      if (estado.recinto.tipo === "aislado") {
        estado.aislado.puertas = estado.puertas.map((p) => ({ ...p }));
      }
      reconstruirTodo();
    });
  });

  const click = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("click", fn);
  };

  click("recintoAislado", () => elegirRecinto("aislado"));
  click("recintoContenedor", () => elegirRecinto("contenedor"));
  click("recintoReefer", () => elegirRecinto("reefer"));

  const selVar = document.getElementById("recintoVariante");
  if (selVar) selVar.addEventListener("change", () => elegirVariante(selVar.value));

  click("btnFormaRect", () => elegirForma("rect"));
  click("btnFormaTrapecio", () => elegirForma("trapecio"));
  click("btnFormaL", () => elegirForma("L"));

  click("btnCalcular", refrescarDesdeInputs);
  click("btnCentrar", () => encuadrar(geometriaTermica(), estado.alto, true));
  click("tabCalculo", () => mostrarSeccion("calculo"));
  click("tabFlujo", () => mostrarSeccion("flujo"));
  click("btnSimularFlujo", () => mostrarSeccion("flujo"));
}

window.addEventListener("DOMContentLoaded", () => {
  // estado inicial coherente con el DOM: cuarto aislado rectangular 710×330×210 cm
  estado.recinto.tipo = "aislado";
  estado.recinto.forma = estado.recinto.forma || "rect";
  estado.aislado = { ...estado.aislado, ...leerDimsCm(), forma: estado.recinto.forma };
  sincronizarRecintoUI();
  aplicarFormaActual();
  poblarSelectPuertas();
  leerEstadoDesdeInputs();

  try {
    init3D();
  } catch (err) {
    // Sin WebGL/CDN la planta y los cálculos siguen funcionando.
    console.error("No se pudo iniciar el visor 3D:", err);
  }
  try {
    if (typeof initFlujo === "function") initFlujo();
  } catch (err) {
    console.error("No se pudo iniciar la simulación de flujo:", err);
  }
  bindInputs();
  reconstruirTodo();
  mostrarSeccion("flujo");
});
