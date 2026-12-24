/* ============================================================
   main.js — lecturas de inputs, lista de lados, puertas y eventos
   ============================================================ */

function leerEstadoDesdeInputs() {
  estado.alto = num("alto", 2.10, 0.5, 15);
  estado.puertas[0].pos = num("puerta1Pos", 0, -100, 100);
  estado.puertas[1].pos = num("puerta2Pos", 0, -100, 100);
  // Las posiciones de los equipos se fijan arrastrándolos en el minimapa.
}

function leerPuertasDesdeSelects() {
  const n = estado.planta.puntos.length;
  for (let k = 0; k < 2; k++) {
    const sel = document.getElementById(`puerta${k + 1}Lado`);
    if (!sel) continue;
    const v = parseInt(sel.value, 10);
    estado.puertas[k].lado = clamp(Number.isFinite(v) ? v : 0, 0, n - 1);
  }
}

function poblarSelectPuertas() {
  const n = estado.planta.puntos.length;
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
    estado.puertas[k].lado = clamp(estado.puertas[k].lado, 0, n - 1);
    sel.value = String(estado.puertas[k].lado);
  }
}

/* ---------- lista de distancias reales por pared ---------- */
function construirInputsLados() {
  const cont = document.getElementById("ladosList");
  if (!cont) return;
  cont.innerHTML = "";
  const n = estado.planta.puntos.length;
  for (let i = 0; i < n; i++) {
    const row = document.createElement("div");
    row.className = "row lado-row";

    const lab = document.createElement("label");
    lab.textContent = `Lado ${i + 1}`;
    lab.setAttribute("for", `lado${i}`);

    const inp = document.createElement("input");
    inp.type = "number";
    inp.id = `lado${i}`;
    inp.step = "0.05";
    inp.min = "0.2";
    inp.max = "80";
    inp.inputMode = "decimal";
    inp.value = fmt(estado.planta.lados[i], 2);
    inp.addEventListener("input", () => {
      const v = parseFloat(inp.value.replace(",", "."));
      if (!Number.isFinite(v) || v <= 0.05) return;
      estado.planta.lados[i] = v;
      resolverPlanta(estado.planta.lados);
      reconstruirTodo();
    });

    row.appendChild(lab);
    row.appendChild(inp);
    cont.appendChild(row);
  }
}

function sincronizarInputsLados() {
  const cont = document.getElementById("ladosList");
  if (!cont) return;
  if (estado.planta.lados.length !== estado.planta.puntos.length) {
    estado.planta.lados = ladosDesdePuntos(estado.planta.puntos);
  }
  if (cont.children.length !== estado.planta.puntos.length) {
    construirInputsLados();
    return;
  }
  estado.planta.puntos.forEach((_, i) => {
    const inp = document.getElementById(`lado${i}`);
    if (inp && document.activeElement !== inp) {
      inp.value = fmt(estado.planta.lados[i], 2);
    }
  });
}

function pintarAvisoPlanta() {
  const el = document.getElementById("avisoPlanta");
  if (!el) return;
  el.textContent = avisoPlanta ? `⚠️ ${avisoPlanta}` : "";
  el.hidden = !avisoPlanta;
}

/* Con evaporador de piso hay un solo equipo centrado: no aplica el nº de equipos. */
function actualizarControlesDifusor() {
  const tipo = document.getElementById("tipoDifusor")?.value || "bajoperfil";
  const n = document.getElementById("numDifusores");
  if (n) n.disabled = tipo === "piso";
}

/* Muestra las medidas resultantes o deja editar las medidas reales del equipo. */
function mostrarMedidasEquipo(eq) {
  const auto = document.getElementById("eqAuto");
  const esAuto = !auto || auto.checked;
  const campos = ["eqL", "eqA", "eqP", "eqFans"].map((id) => document.getElementById(id));
  campos.forEach((el) => { if (el) el.disabled = esAuto; });
  if (!esAuto || !eq) return;
  const set = (el, v) => { if (el && document.activeElement !== el) el.value = v; };
  set(campos[0], fmt(eq.L, 2));
  set(campos[1], fmt(eq.A, 2));
  set(campos[2], fmt(eq.P, 2));
  set(campos[3], String(eq.nFans));
}

/* Posición actual de cada equipo (se fija arrastrando en el minimapa). */
function pintarPosicionesEquipos() {
  const el = document.getElementById("equiposPos");
  if (!el) return;
  const tipo = document.getElementById("tipoDifusor")?.value || "bajoperfil";
  if (tipo === "piso") {
    el.textContent = "El evaporador de piso es único y va centrado en la planta.";
    return;
  }
  const n = clamp(Math.round(num("numDifusores", 2, 1, 4)), 1, 4);
  const g = geometriaTermica();
  const partes = [];
  for (let i = 0; i < n; i++) {
    const d = estado.difusores[i];
    const dentro = puntoDentroPoligono(d.x, d.y, g.puntos);
    partes.push(`E${i + 1} (${fmt(d.x, 2)}, ${fmt(d.y, 2)})${dentro ? "" : " ⚠️ fuera"}`);
  }
  el.textContent = `Posición: ${partes.join(" · ")}`;
}

/* ---------- reconstrucción completa ---------- */
function reconstruirTodo() {
  actualizarControlesDifusor();
  const g = geometriaTermica();
  const H = estado.alto;
  construirCuarto(g, H);
  calcular(g, H);
  actualizarTags(g, H);
  dibujarMinimapa(g, false);
  poblarSelectPuertas();
  sincronizarInputsLados();
  pintarAvisoPlanta();
  pintarPosicionesEquipos();
  if (typeof notificarCambioPlantaFlujo === "function") notificarCambioPlantaFlujo();
}

/* ---------- pestañas: cálculo térmico / simulación de flujo ---------- */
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
  if (typeof activarFlujo === "function") activarFlujo(esFlujo);
}

/* ---------- edición de la planta ---------- */
function aplicarPreset(puntos) {
  estado.planta.puntos = puntos.map((p) => ({ ...p }));
  estado.planta.lados = ladosDesdePuntos(estado.planta.puntos);
  estado.puertas[0].lado = Math.min(3, estado.planta.puntos.length - 1);
  estado.puertas[1].lado = Math.min(1, estado.planta.puntos.length - 1);
  avisoPlanta = "";
  reconstruirTodo();
  encuadrar(geometriaTermica(), estado.alto, true);
}

function agregarVertice() {
  const pts = estado.planta.puntos;
  const n = pts.length;
  if (n >= 24) return;
  let idx = 0, max = -1;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L > max) { max = L; idx = i; }
  }
  const a = pts[idx], b = pts[(idx + 1) % n];
  pts.splice(idx + 1, 0, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  estado.planta.lados = ladosDesdePuntos(pts);
  avisoPlanta = "";
  reconstruirTodo();
}

/* ---------- eventos ---------- */
const IDS_ENTRADA = [
  "alto", "puerta1Pos", "puerta2Pos",
  "tipoDifusor", "numDifusores",
  "eqFans", "eqL", "eqA", "eqP",
  "velDifusor", "deltaTaire",
  "tint", "text", "hr", "hrInt",
  "aislamiento", "espesor",
  "producto", "tempProducto", "masa", "personas", "luces", "potluz", "motores", "seguridad",
];

function bindInputs() {
  const refrescar = () => {
    leerEstadoDesdeInputs();
    reconstruirTodo();
  };

  IDS_ENTRADA.forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("input", refrescar);
  });

  ["puerta1Lado", "puerta2Lado"].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener("change", () => {
      leerPuertasDesdeSelects();
      reconstruirTodo();
    });
  });

  const eqAuto = document.getElementById("eqAuto");
  if (eqAuto) {
    eqAuto.addEventListener("change", () => {
      // Al pasar a medidas reales, partir de las dimensiones calculadas.
      reconstruirTodo();
    });
  }

  const btn = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("click", fn);
  };

  btn("btnCalcular", refrescar);
  btn("btnCentrar", () => encuadrar(geometriaTermica(), estado.alto, true));
  btn("btnRect", () => aplicarPreset(PLANTA_RECTANGULO));
  btn("btnTrapecio", () => aplicarPreset(PLANTA_TRAPECIO));
  btn("btnL", () => aplicarPreset(PLANTA_L));
  btn("btnResetPlanta", () => aplicarPreset(PLANTA_TRAPECIO));
  btn("btnAddVertice", agregarVertice);
  btn("tabCalculo", () => mostrarSeccion("calculo"));
  btn("tabFlujo", () => mostrarSeccion("flujo"));
  btn("btnSimularFlujo", () => mostrarSeccion("flujo"));
}

window.addEventListener("DOMContentLoaded", () => {
  estado.planta.lados = ladosDesdePuntos(estado.planta.puntos);
  initMinimapa();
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
  leerEstadoDesdeInputs();
  reconstruirTodo();
});
