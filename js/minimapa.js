/* ============================================================
   minimapa.js — editor de planta sobre canvas
   Arrastrar vértices · doble clic en lado = agregar · doble clic
   en vértice = quitar · arrastrar equipos = fijar su lugar.
   Las cotas muestran el largo real de cada lado.
   ============================================================ */

const mini = {
  canvas: null, ctx: null, dpr: 1, w: 300, h: 260,
  vista: null, drag: -1, hover: -1, hoverEq: -1, dragEq: -1,
  equipos: [], eqOff: null,
};

function initMinimapa() {
  mini.canvas = document.getElementById("minimap");
  if (!mini.canvas) return;
  mini.ctx = mini.canvas.getContext("2d");
  ajustarCanvas();

  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(() => {
      ajustarCanvas();
      dibujarMinimapa(geometriaTermica(), false);
    }).observe(mini.canvas);
  }

  mini.canvas.addEventListener("pointerdown", onMiniDown);
  mini.canvas.addEventListener("pointermove", onMiniMove);
  mini.canvas.addEventListener("pointerup", onMiniUp);
  mini.canvas.addEventListener("pointercancel", onMiniUp);
  mini.canvas.addEventListener("pointerleave", () => {
    if (mini.drag < 0 && mini.dragEq < 0 && (mini.hover !== -1 || mini.hoverEq !== -1)) {
      mini.hover = -1;
      mini.hoverEq = -1;
      mini.canvas.style.cursor = "crosshair";
      dibujarMinimapa(geometriaTermica(), true);
    }
  });
  mini.canvas.addEventListener("dblclick", onMiniDbl);
  mini.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
}

function ajustarCanvas() {
  if (!mini.canvas) return;
  const r = mini.canvas.getBoundingClientRect();
  const w = Math.max(60, Math.round(r.width || mini.canvas.clientWidth || 300));
  const h = Math.max(60, Math.round(r.height || (w * 260) / 300));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (mini.dpr === dpr && mini.w === w && mini.h === h) return;
  mini.dpr = dpr;
  mini.w = w;
  mini.h = h;
  mini.canvas.width = Math.round(w * dpr);
  mini.canvas.height = Math.round(h * dpr);
}

function calcularVista(g) {
  const W = mini.w, H = mini.h, m = 44;
  const { minX, maxX, minY, maxY } = g.bbox;
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const escala = Math.max(0.5, Math.min((W - 2 * m) / spanX, (H - 2 * m) / spanY));
  return {
    escala,
    ox: W / 2,
    oy: H / 2,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  };
}

function aPantalla(p) {
  const v = mini.vista;
  return {
    x: v.ox + (p.x - v.cx) * v.escala,
    y: v.oy + (p.y - v.cy) * v.escala,
  };
}

function aMundo(sx, sy) {
  const v = mini.vista;
  return {
    x: v.cx + (sx - v.ox) / v.escala,
    y: v.cy + (sy - v.oy) / v.escala,
  };
}

function posLocal(e) {
  const r = mini.canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

function hitVertice(s) {
  const pts = estado.planta.puntos;
  for (let i = 0; i < pts.length; i++) {
    const p = aPantalla(pts[i]);
    if (Math.hypot(s.x - p.x, s.y - p.y) <= 11) return i;
  }
  return -1;
}

function hitLado(s) {
  const pts = estado.planta.puntos;
  const n = pts.length;
  let best = -1, bestD = 9;
  for (let i = 0; i < n; i++) {
    const a = aPantalla(pts[i]);
    const b = aPantalla(pts[(i + 1) % n]);
    const dx = b.x - a.x, dy = b.y - a.y;
    const L2 = dx * dx + dy * dy || 1;
    const t = clamp(((s.x - a.x) * dx + (s.y - a.y) * dy) / L2, 0, 1);
    const d = Math.hypot(s.x - (a.x + dx * t), s.y - (a.y + dy * t));
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

/* ---------- dibujo ---------- */
function dibujarMinimapa(g, congelar) {
  if (!mini.canvas || !mini.ctx) return;
  if (!congelar || !mini.vista) mini.vista = calcularVista(g);

  const ctx = mini.ctx;
  const W = mini.w, H = mini.h;
  ctx.setTransform(mini.dpr, 0, 0, mini.dpr, 0, 0);
  ctx.fillStyle = "#0b1120";
  ctx.fillRect(0, 0, W, H);

  // Grilla en metros
  const w0 = aMundo(0, 0), w1 = aMundo(W, H);
  const step = mini.vista.escala >= 26 ? 0.5 : 1;
  ctx.strokeStyle = "rgba(51,65,85,0.45)";
  ctx.lineWidth = 1;
  for (let x = Math.ceil(w0.x / step) * step; x <= w1.x; x += step) {
    const p = aPantalla({ x, y: 0 });
    ctx.beginPath(); ctx.moveTo(p.x, 0); ctx.lineTo(p.x, H); ctx.stroke();
  }
  for (let y = Math.ceil(w0.y / step) * step; y <= w1.y; y += step) {
    const p = aPantalla({ x: 0, y });
    ctx.beginPath(); ctx.moveTo(0, p.y); ctx.lineTo(W, p.y); ctx.stroke();
  }

  // Polígono
  const n = g.puntos.length;
  ctx.beginPath();
  g.puntos.forEach((p, i) => {
    const s = aPantalla(p);
    if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
  });
  ctx.closePath();
  ctx.fillStyle = "rgba(56,189,248,0.10)";
  ctx.fill();
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Cotas por lado
  const cen = aPantalla({ x: g.centroide[0], y: g.centroide[1] });
  for (let i = 0; i < n; i++) {
    const a = aPantalla(g.puntos[i]);
    const b = aPantalla(g.puntos[(i + 1) % n]);
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    let nx = -(b.y - a.y), ny = b.x - a.x;
    const L = Math.hypot(nx, ny) || 1;
    nx /= L; ny /= L;
    if ((mx - cen.x) * nx + (my - cen.y) * ny < 0) { nx = -nx; ny = -ny; }

    const off = 16 + (i % 2) * 12;
    ctx.strokeStyle = "rgba(56,189,248,0.6)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(a.x + nx * 4, a.y + ny * 4); ctx.lineTo(a.x + nx * (off + 4), a.y + ny * (off + 4));
    ctx.moveTo(b.x + nx * 4, b.y + ny * 4); ctx.lineTo(b.x + nx * (off + 4), b.y + ny * (off + 4));
    ctx.moveTo(a.x + nx * off, a.y + ny * off); ctx.lineTo(b.x + nx * off, b.y + ny * off);
    ctx.stroke();

    const txt = `${fmt(g.lados[i], 2)} m`;
    ctx.font = "bold 10px system-ui, sans-serif";
    const tw = ctx.measureText(txt).width;
    let lx = (a.x + b.x) / 2 + nx * (off + 9);
    let ly = (a.y + b.y) / 2 + ny * (off + 9);
    lx = clamp(lx, tw / 2 + 4, W - tw / 2 - 4);
    ly = clamp(ly, 9, H - 9);
    ctx.fillStyle = "rgba(11,17,32,0.88)";
    ctx.fillRect(lx - tw / 2 - 3, ly - 7, tw + 6, 14);
    ctx.fillStyle = "#7dd3fc";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(txt, lx, ly);
  }

  // Puertas
  const mat = estado.puertas || [];
  mat.forEach((pu) => {
    const ia = clamp(Math.round(pu.lado) || 0, 0, n - 1);
    const a = g.puntos[ia], b = g.puntos[(ia + 1) % n];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
    const off = clamp(pu.pos || 0, -(len / 2 - 0.35), len / 2 - 0.35);
    const wPuerta = Math.min(0.95, len * 0.35);
    const p1 = aPantalla({ x: (a.x + b.x) / 2 + ux * (off - wPuerta / 2), y: (a.y + b.y) / 2 + uy * (off - wPuerta / 2) });
    const p2 = aPantalla({ x: (a.x + b.x) / 2 + ux * (off + wPuerta / 2), y: (a.y + b.y) / 2 + uy * (off + wPuerta / 2) });
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
    ctx.lineCap = "butt";
  });

  // Equipos evaporadores a escala (huella real L×P, ventiladores y descarga)
  let equipos = [];
  try {
    equipos = equiposPlanta(g, estado.alto || 2.10);
  } catch (_) { equipos = []; }
  const tipoEq = document.getElementById("tipoDifusor")?.value || "bajoperfil";
  const eqArrastrable = tipoEq !== "piso";
  mini.equipos = [];

  equipos.forEach((u) => {
    const eq = u.eq;
    const cs = Math.cos(u.yaw), sn = Math.sin(u.yaw);
    const pt = (lx, lz) => aPantalla({
      x: u.x + lx * cs + lz * sn,
      y: u.z - lx * sn + lz * cs,
    });
    const hx = eq.L / 2, hz = eq.P / 2;
    const corners = [pt(-hx, -hz), pt(hx, -hz), pt(hx, hz), pt(-hx, hz)];
    const activo = eqArrastrable && (mini.dragEq === u.indice || mini.hoverEq === u.indice);
    const fuera = !!u.fuera;

    ctx.beginPath();
    corners.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
    ctx.closePath();
    ctx.fillStyle = fuera
      ? "rgba(248,113,113,0.24)"
      : activo ? "rgba(192,132,252,0.45)" : "rgba(168,85,247,0.26)";
    ctx.fill();
    ctx.strokeStyle = fuera ? "#f87171" : activo ? "#fde68a" : "#c084fc";
    ctx.lineWidth = activo ? 2.2 : 1.4;
    if (fuera) ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    mini.equipos.push({ indice: u.indice, corners, fuera });

    const colorFrente = fuera ? "#f87171" : "#38bdf8";
    const rFan = (eq.D * 0.42) * mini.vista.escala;
    if (eq.tipo === "tobera") {
      const R = eq.D * 0.62;
      for (let j = 0; j < eq.nFans; j++) {
        const lx = -eq.L / 2 + eq.L * (j + 0.5) / eq.nFans;
        const p = pt(lx, 0);
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(2.5, R * mini.vista.escala), 0, Math.PI * 2);
        ctx.fillStyle = "rgba(168,85,247,0.55)";
        ctx.fill();
        ctx.strokeStyle = "#e9d5ff";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    } else {
      const frentes = eq.tipo === "biflujo" ? [0.40, -0.40] : [0.40];
      frentes.forEach((fz) => {
        for (let j = 0; j < eq.nFans; j++) {
          const lx = -eq.L / 2 + eq.L * (j + 0.5) / eq.nFans;
          const p = pt(lx, eq.P * fz);
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(2, rFan), 0, Math.PI * 2);
          ctx.fillStyle = "#1e1b4b";
          ctx.fill();
          ctx.strokeStyle = "#e9d5ff";
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        // flecha de descarga de aire
        const a0 = pt(0, eq.P * fz);
        const a1 = pt(0, eq.P * (fz + (fz > 0 ? 0.34 : -0.34)));
        ctx.strokeStyle = colorFrente;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(a0.x, a0.y); ctx.lineTo(a1.x, a1.y); ctx.stroke();
        const ang = Math.atan2(a1.y - a0.y, a1.x - a0.x);
        ctx.beginPath();
        ctx.moveTo(a1.x, a1.y);
        ctx.lineTo(a1.x - 5 * Math.cos(ang - 0.45), a1.y - 5 * Math.sin(ang - 0.45));
        ctx.moveTo(a1.x, a1.y);
        ctx.lineTo(a1.x - 5 * Math.cos(ang + 0.45), a1.y - 5 * Math.sin(ang + 0.45));
        ctx.stroke();
      });
    }

    const c = pt(0, 0);
    ctx.fillStyle = fuera ? "#fecaca" : "#f5d0fe";
    ctx.font = "bold 8px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String((u.indice ?? 0) + 1), c.x, c.y);
  });

  // Vértices
  g.puntos.forEach((p, i) => {
    const s = aPantalla(p);
    const activo = i === mini.drag || i === mini.hover;
    ctx.beginPath(); ctx.arc(s.x, s.y, activo ? 8 : 6, 0, Math.PI * 2);
    ctx.fillStyle = activo ? "#f59e0b" : "#38bdf8";
    ctx.fill();
    ctx.strokeStyle = "#0b1120"; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = "#0b1120";
    ctx.font = "bold 8px system-ui, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(String(i + 1), s.x, s.y + 0.5);
  });

  // Pie: área y perímetro
  ctx.fillStyle = "#94a3b8";
  ctx.font = "10px system-ui, sans-serif";
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  ctx.fillText(`Área ${fmt(g.area, 1)} m² · Perím. ${fmt(g.perimetro, 1)} m · ${n} lados`, 8, H - 7);
}

/* ---------- interacción ---------- */
function hitEquipo(s) {
  const tipo = document.getElementById("tipoDifusor")?.value || "bajoperfil";
  if (tipo === "piso") return -1;
  const eqs = mini.equipos || [];
  for (let k = eqs.length - 1; k >= 0; k--) {
    if (puntoDentroPoligono(s.x, s.y, eqs[k].corners)) return eqs[k].indice;
  }
  return -1;
}

function onMiniDown(e) {
  if (e.button !== undefined && e.button !== 0) return;
  const s = posLocal(e);
  const i = hitVertice(s);
  if (i >= 0) {
    mini.drag = i;
    mini.hover = i;
    mini.hoverEq = -1;
    mini.canvas.setPointerCapture(e.pointerId);
    mini.canvas.style.cursor = "grabbing";
    dibujarMinimapa(geometriaTermica(), true);
    return;
  }
  const ie = hitEquipo(s);
  if (ie >= 0) {
    const tipo = document.getElementById("tipoDifusor")?.value || "bajoperfil";
    mini.dragEq = ie;
    mini.hoverEq = ie;
    mini.hover = -1;
    if (tipo === "pared") {
      mini.eqOff = { x: 0, y: 0 }; // se apoya en la pared más cercana al cursor
    } else {
      const w = aMundo(s.x, s.y);
      mini.eqOff = { x: estado.difusores[ie].x - w.x, y: estado.difusores[ie].y - w.y };
    }
    mini.canvas.setPointerCapture(e.pointerId);
    mini.canvas.style.cursor = "grabbing";
    dibujarMinimapa(geometriaTermica(), true);
  }
}

function onMiniMove(e) {
  if (!mini.vista) return;
  const s = posLocal(e);
  if (mini.drag >= 0) {
    const w = aMundo(s.x, s.y);
    estado.planta.puntos[mini.drag] = { x: w.x, y: w.y };
    estado.planta.lados = ladosDesdePuntos(estado.planta.puntos);
    avisoPlanta = "";
    if (typeof sincronizarInputsLados === "function") sincronizarInputsLados();
    dibujarMinimapa(geometriaTermica(), true);
    return;
  }
  if (mini.dragEq >= 0) {
    const w = aMundo(s.x, s.y);
    estado.difusores[mini.dragEq] = { x: w.x + mini.eqOff.x, y: w.y + mini.eqOff.y };
    if (typeof pintarPosicionesEquipos === "function") pintarPosicionesEquipos();
    dibujarMinimapa(geometriaTermica(), true);
    return;
  }
  const i = hitVertice(s);
  if (i >= 0) {
    if (mini.hover !== i || mini.hoverEq !== -1) {
      mini.hover = i;
      mini.hoverEq = -1;
      mini.canvas.style.cursor = "grab";
      dibujarMinimapa(geometriaTermica(), true);
    }
    return;
  }
  const ie = hitEquipo(s);
  if (ie >= 0) {
    if (mini.hoverEq !== ie || mini.hover !== -1) {
      mini.hover = -1;
      mini.hoverEq = ie;
      mini.canvas.style.cursor = "grab";
      dibujarMinimapa(geometriaTermica(), true);
    }
    return;
  }
  if (mini.hover !== -1 || mini.hoverEq !== -1) {
    mini.hover = -1;
    mini.hoverEq = -1;
    mini.canvas.style.cursor = "crosshair";
    dibujarMinimapa(geometriaTermica(), true);
  }
}

function onMiniUp(e) {
  if (mini.drag < 0 && mini.dragEq < 0) return;
  mini.drag = -1;
  mini.dragEq = -1;
  mini.hover = -1;
  mini.hoverEq = -1;
  mini.eqOff = null;
  mini.canvas.style.cursor = "crosshair";
  try { mini.canvas.releasePointerCapture(e.pointerId); } catch (_) { /* nada */ }
  reconstruirTodo();
}

function onMiniDbl(e) {
  e.preventDefault();
  const s = posLocal(e);
  const i = hitVertice(s);

  if (i >= 0) {
    if (estado.planta.puntos.length <= 3) {
      avisoPlanta = "La planta necesita al menos 3 vértices.";
      reconstruirTodo();
      return;
    }
    estado.planta.puntos.splice(i, 1);
  } else if (hitEquipo(s) >= 0) {
    return; // doble clic sobre un equipo: no modifica la planta
  } else {
    const idx = hitLado(s);
    if (idx < 0) return;
    const n = estado.planta.puntos.length;
    const a = estado.planta.puntos[idx], b = estado.planta.puntos[(idx + 1) % n];
    estado.planta.puntos.splice(idx + 1, 0, {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
    });
  }
  estado.planta.lados = ladosDesdePuntos(estado.planta.puntos);
  avisoPlanta = "";
  reconstruirTodo();
}
