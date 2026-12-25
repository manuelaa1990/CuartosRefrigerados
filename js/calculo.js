/* ============================================================
   calculo.js — carga térmica simplificada, catálogo de evaporadores
   y pintado de resultados
   ============================================================ */

function actualizarTags(g, H) {
  const set = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
  set("tagL", `L: ${fmt(g.largo, 2)} m`);
  set("tagW", `W: ${fmt(g.ancho, 2)} m`);
  set("tagArea", `Área: ${fmt(g.area, 1)} m²`);
  set("tagH", `H: ${fmt(H, 2)} m`);
  set("shapeBadge", etiquetaFormaActual(g));
}

function etiquetaForma(g) {
  return etiquetaFormaActual(g);
}

function nombreAislamiento(lambda) {
  if (Math.abs(lambda - 0.022) < 0.001) return "Poliuretano inyectado";
  if (Math.abs(lambda - 0.025) < 0.001) return "Poliuretano panel";
  if (Math.abs(lambda - 0.030) < 0.001) return "Poliestireno";
  if (Math.abs(lambda - 0.040) < 0.001) return "Lana mineral";
  return `λ ${fmt(lambda, 3)} W/m·K`;
}

/**
 * Carga térmica y caudal de aire requerido. Lee los inputs del DOM; la usan
 * también el visor 3D y la simulación de flujo para dimensionar los equipos.
 */
function calcularCarga(g, H) {
  /* ---------- entradas (nunca NaN) ---------- */
  const Tint = num("tint", 2, -40, 40);
  const Text = num("text", 30, -40, 60);
  const HR = num("hr", 60, 0, 100);
  const HRint = num("hrInt", 90, 0, 100);
  const lambda = num("aislamiento", 0.025, 0.005, 0.12);
  const espesor_mm = num("espesor", 150, 20, 500);
  const espesor_m = espesor_mm / 1000;

  const selProd = document.getElementById("producto");
  const cpProd = num("producto", 2.1, 0, 6);
  const latente = parseFloat(selProd?.selectedOptions?.[0]?.dataset?.lat || "0") || 0;
  const tEntrada = num("tempProducto", 20, -40, 60);
  const masa = num("masa", 500, 0, 1e7);
  const personas = num("personas", 2, 0, 200);
  const horasLuz = num("luces", 4, 0, 24);
  const potLuz = num("potluz", 100, 0, 1e6);
  const motores = num("motores", 400, 0, 1e6);
  const seg = num("seguridad", 15, 0, 50) / 100;
  const deltaTaire = num("deltaTaire", 6, 1, 20);
  const velDif = num("velDifusor", 2.5, 0.5, 10);
  const numPedidos = clamp(Math.round(num("numDifusores", 1, 1, 4)), 1, 4);

  const tipo = document.getElementById("tipoDifusor")?.value || "bajoperfil";
  const gamaSel = document.getElementById("gamaFrio")?.value || "HBP";
  const gama = GAMAS_FRIO[gamaSel] ? gamaSel : "HBP";
  const gInfo = GAMAS_FRIO[gama];
  const hpSel = document.getElementById("hpEquipo")?.value || "auto";

  /* ---------- envolvente ---------- */
  const area = g.area;
  const perimetro = g.perimetro;
  const volumen = area * H;
  const areaEnvolvente = 2 * area + perimetro * H;

  const U = lambda / espesor_m;
  const qPared = U * (Text - Tint);
  const Q_paredes = qPared * areaEnvolvente;

  /* ---------- infiltración ---------- */
  const caudal_kg_s = (volumen * ACH_INFILTRACION * RHO_AIRE) / 3600;
  const Q_inf_sens = caudal_kg_s * CP_AIRE * 1000 * (Text - Tint);
  const wExt = humedadAbs(Text, HR);
  const wInt = humedadAbs(Tint, HRint);
  const Q_inf_lat = caudal_kg_s * Math.max(0, wExt - wInt) * H_LV * 1000;

  /* ---------- producto ---------- */
  const dTprod = Math.max(0, tEntrada - Tint);
  const latAplic = tEntrada > 0 && Tint < 0 ? latente : 0; // solo si cruza 0 °C
  const Q_producto = (masa * (cpProd * dTprod + latAplic) * 1000) / 86400;

  /* ---------- internas ---------- */
  const Q_personas = personas * CALOR_PERSONA;
  const Q_luces = (potLuz * horasLuz) / 24;
  const Q_motores = motores; // potencia eléctrica dentro del recinto → calor

  const Q_sens = Q_paredes + Q_inf_sens + Q_producto + Q_personas + Q_luces + Q_motores;
  const Q_total = Q_sens + Q_inf_lat;
  const Q_seg = Q_total * (1 + seg);

  const kW = Q_seg / 1000;
  const BTU_h = Q_seg * 3.412;
  const TR = BTU_h / 12000;
  const kcal_h = Q_seg * 0.86;

  /* ---------- evaporadores (catálogo estándar) ---------- */
  const etiqTipo = ETIQ_DIFUSOR[tipo] || tipo;
  const nCalc = tipo === "piso" ? 1 : numPedidos;

  const caudal_m3_h = (Q_seg / (RHO_AIRE * CP_AIRE * 1000 * deltaTaire)) * 3600;
  const caudal_m3_s = caudal_m3_h / 3600;
  const areaDescargaTotal = caudal_m3_s / velDif;
  const areaPorDifusor = areaDescargaTotal / nCalc;
  const ladoDifusor = Math.sqrt(areaPorDifusor);

  const K = THROW_K[tipo] || 10;
  const alcance = K * ladoDifusor * Math.sqrt(velDif / 2);
  const distPared = Math.max(1, Math.min(g.largo, g.ancho));

  /* ---------- recomendaciones ---------- */
  const dT = Math.abs(Text - Tint);
  const espRec = clamp(Math.ceil(((lambda * dT) / Q_MAX_PARED) * 1000 / 25) * 25, 50, 300);
  const capUtil = Math.round(area * H * 160);

  return {
    Tint, Text, HR, HRint, lambda, espesor_mm, cpProd, latente, tEntrada, masa,
    personas, horasLuz, potLuz, motores, seg, deltaTaire, velDif, numPedidos,
    tipo, etiqTipo, gama, gamaEtiqueta: gInfo.etiqueta, gamaRango: [gInfo.tMin, gInfo.tMax], hpSel,
    recinto: recintoEstandarActual(),
    area, perimetro, volumen, areaEnvolvente, U, qPared, Q_paredes,
    Q_inf_sens, Q_inf_lat, Q_producto, latAplic, dTprod, Q_personas, Q_luces, Q_motores,
    Q_sens, Q_total, Q_seg, kW, BTU_h, TR, kcal_h,
    numValidos: nCalc, fuera: [], nCalc,
    caudal_m3_h, caudal_m3_s, areaDescargaTotal, areaPorDifusor, ladoDifusor,
    alcance, distPared, dT, espRec, capUtil,
  };
}

function calcular(g, H) {
  const c = calcularCarga(g, H);
  const n = Math.max(1, c.nCalc);

  /* ---------- equipo de catálogo y ubicación normalizada ---------- */
  const opts = { gama: c.gama, hp: c.hpSel, kwUnidad: c.Q_seg / 1000 / n };
  const eq = dimensionarEquipo(c.tipo, c.caudal_m3_h / n, g, H, null, opts);
  const equipos = planEquipos(g, H, c.caudal_m3_h, c.tipo, c.numPedidos, null, opts);
  const colocados = equipos.filter((u) => !u.fuera);
  const nColocados = colocados.length;
  const nVentiladores = colocados.reduce((s, u) => s + u.eq.nFans, 0);
  const sep = separacionesEquipos();
  const coloc = equipos[0] ? equipos[0].colocacion : null;

  /* ---------- avisos ---------- */
  const avisos = [];
  const gamaSug = gamaPorTemperatura(c.Tint);
  if (c.Tint < c.gamaRango[0] || c.Tint > c.gamaRango[1]) {
    avisos.push(`La gama ${c.gama} es para ${fmt(c.gamaRango[0], 0)} a ${fmt(c.gamaRango[1], 0)} °C y la temperatura interior es ${fmt(c.Tint, 1)} °C: se sugiere gama ${gamaSug}.`);
  }
  if (c.velDif < 1.5) avisos.push("Velocidad baja: riesgo de estratificación del aire.");
  else if (c.velDif > 3.5) avisos.push("Velocidad alta: ruido y corrientes de aire.");
  if (c.alcance > c.distPared * 1.25) avisos.push("Alcance excesivo: posible cortocircuito contra la pared opuesta.");
  else if (c.alcance < c.distPared * 0.35) avisos.push("Alcance corto: mala distribución del aire.");
  if (eq.insuficiente) {
    if (eq.forzado) {
      avisos.push(`La referencia forzada ${eq.ref} (${eq.gama}) no cubre la demanda: caudal ${fmt(c.caudal_m3_h / n, 0)} m³/h y ${fmt(opts.kwUnidad, 1)} kW por equipo frente a ${fmt(eq.caudalNominal, 0)} m³/h y ${fmt(eq.capacidad, 1)} kW de catálogo.`);
    } else {
      avisos.push("La carga supera el mayor evaporador del catálogo: añade más equipos o divide el recinto.");
    }
  }
  if (eq.noCabe) avisos.push(`El modelo ${eq.ref} (${fmt(eq.L, 2)} × ${fmt(eq.A, 2)} × ${fmt(eq.P, 2)} m) no cabe holgado en el recinto: reduce la referencia o revisa las dimensiones.`);
  if (coloc && coloc.cabe === false) avisos.push("Los evaporadores no caben completos dentro del recinto con esta configuración: reduce el nº de equipos, la referencia o la separación.");
  else if (coloc && coloc.lateralReducida) avisos.push(`La separación lateral pedida (${Math.round(sep.sepLados * 100)} cm) no cabe: se reduce a ${Math.floor(coloc.sepLados * 100 + 1e-6)} cm como mínimo.`);
  if (coloc && coloc.excedePared && coloc.cabe !== false) avisos.push(`Con la separación a pared pedida (${Math.round(sep.sepPared * 100)} cm) el evaporador no cabe: la separación real mínima queda en ${Math.floor(coloc.sepPared * 100 + 1e-6)} cm.`);
  if (nColocados < equipos.length) avisos.push("Algún evaporador queda fuera de la planta: reduce el nº de equipos o la referencia.");
  if (c.espesor_mm < c.espRec * 0.9) avisos.push(`Espesor menor al recomendado (${c.espRec} mm): subirá la carga por paredes.`);
  if (c.Text < c.Tint) avisos.push("La temperatura exterior es menor que la interior: revisa los datos.");

  /* ---------- pintar resultados ---------- */
  const r = document.getElementById("resultados");
  if (!r) return;
  const fila = (k, v) => `<div class="result-item"><span>${k}</span><span>${v}</span></div>`;
  const ladosHtml = g.lados
    .map((v, i) => fila(`Lado ${i + 1}`, `${fmt(v, 2)} m`))
    .join("");
  const avisosHtml = avisos.length
    ? avisos.map((a) => `<p class="warn">⚠️ ${a}</p>`).join("")
    : "";

  const recTxt = c.recinto
    ? `${c.recinto.etiqueta} · ${c.recinto.variante.etiqueta}`
    : "Cuarto frío aislado";
  let puertasTxt;
  if (c.recinto) {
    puertasTxt = "1 puerta frontal de 0,90 m en el testero (lado 1)";
  } else {
    puertasTxt = estado.puertas
      .map((p, i) => `P${i + 1}: lado ${p.lado + 1}, pos ${fmt(p.pos, 2)} m`)
      .join(" · ") || "—";
  }
  const posTxt = equipos
    .map((u, i) => `E${i + 1} (${fmt(u.x, 2)}, ${fmt(u.z, 2)})${u.fuera ? " fuera" : ""}`)
    .join(" · ");

  r.innerHTML = `
    <h2>📊 Resultados</h2>

    <div class="section-title">Recinto y geometría</div>
    ${fila("Recinto", recTxt)}
    ${fila("Forma", etiquetaForma(g))}
    ${fila("Largo (X)", `${fmt(g.largo, 2)} m`)}
    ${fila("Ancho (Y)", `${fmt(g.ancho, 2)} m`)}
    ${ladosHtml}
    ${fila("Área en planta", `${fmt(c.area, 2)} m²`)}
    ${fila("Perímetro", `${fmt(c.perimetro, 2)} m`)}
    ${fila("Volumen", `${fmt(c.volumen, 1)} m³`)}
    ${fila("Capacidad útil est.", `${c.capUtil.toLocaleString("es")} kg`)}

    <div class="section-title">Aislamiento y puertas</div>
    ${fila("Material", nombreAislamiento(c.lambda))}
    ${fila("Espesor", `${fmt(c.espesor_mm, 0)} mm${c.recinto ? " (de catálogo)" : ""}`)}
    ${fila("Transmitancia U", `${fmt(c.U, 3)} W/m²K`)}
    ${fila("Espesor recomendado", `${c.espRec} mm`)}
    ${fila("Puertas", puertasTxt)}

    <div class="section-title">Cargas térmicas</div>
    ${fila("Transmisión paredes", `${fmt(c.Q_paredes, 0)} W`)}
    ${fila("Infiltración sensible", `${fmt(c.Q_inf_sens, 0)} W`)}
    ${fila("Infiltración latente", `${fmt(c.Q_inf_lat, 0)} W`)}
    ${fila("Producto" + (c.latAplic ? " (incl. congelación)" : ""), `${fmt(c.Q_producto, 0)} W`)}
    ${fila("Personas", `${fmt(c.Q_personas, 0)} W`)}
    ${fila("Iluminación", `${fmt(c.Q_luces, 0)} W`)}
    ${fila("Motores", `${fmt(c.Q_motores, 0)} W`)}

    <div class="total">
      <div class="label">Carga total (+${fmt(c.seg * 100, 0)}% seguridad)</div>
      <div class="big">${fmt(c.Q_seg, 0)} W</div>
      <div class="sub">${fmt(c.kW, 2)} kW · ${fmt(c.BTU_h, 0)} BTU/h</div>
      <div class="sub">${fmt(c.TR, 2)} TR · ${fmt(c.kcal_h, 0)} kcal/h</div>
    </div>

    <div class="section-title">🌀 Evaporador de catálogo ${eq.catalogo === "lanxicool" ? "(Lanxicool · PDF)" : "(HP genérico)"}</div>
    ${fila("Modelo", eq.etiqueta)}
    ${fila("Referencia comercial", `${eq.ref}${eq.forzado ? " (forzada)" : " (auto)"}`)}
    ${fila("Gama de temperatura", c.gamaEtiqueta)}
    ${fila("Capacidad nominal", `${fmt(eq.capacidad, 1)} kW · demanda ${fmt(opts.kwUnidad, 1)} kW/equipo`)}
    ${fila("Equipos ubicados", `${nColocados} de ${n} · ${nVentiladores} ventiladores axiales`)}
    ${fila("Ventiladores por equipo", `${eq.nFans} · Ø ${Math.round(eq.D * 100)} cm`)}
    ${fila("Medidas por equipo", `${fmt(eq.L, 2)} × ${fmt(eq.A, 2)} × ${fmt(eq.P, 2)} m (L×A×F)`)}
    ${fila("Caudal requerido", `${fmt(c.caudal_m3_h, 0)} m³/h · ${fmt(c.caudal_m3_h / n, 0)} m³/h por equipo`)}
    ${fila("Caudal de catálogo", `${fmt(eq.caudalNominal, 0)} m³/h · ${fmt(eq.qFanReal, 0)} m³/h por ventilador`)}
    ${eq.catalogo === "lanxicool" ? fila("Datos de catálogo PDF", [
      eq.area ? `superficie ${fmt(eq.area, 0)} m²` : "",
      eq.presion ? `presión ${fmt(eq.presion, 0)} Pa` : "",
      eq.motorW ? `motor ${fmt(eq.motorW, 0)} W` : "",
      eq.tiroM ? `tiro ${fmt(eq.tiroM, 0)} m` : "",
      eq.descongelacionKw ? `desescarche ${fmt(eq.descongelacionKw, 1)} kW` : "",
      eq.fpi || "",
    ].filter(Boolean).join(" · ")) : ""}
    ${eq.catalogo === "lanxicool" ? fila("Fuente", `${eq.fuentePDF} · aletas ${eq.fpi}`) : ""}
    ${fila("Separación a pared", `${Math.round(sep.sepPared * 100)} cm (pasos de 10 cm)${coloc && coloc.excedePared ? ` · real mín. ${Math.floor(coloc.sepPared * 100 + 1e-6)} cm` : ""}`)}
    ${fila("Separación lateral / equipos", `${Math.round(sep.sepLados * 100)} cm (pasos de 20 cm)${coloc && coloc.lateralReducida ? ` · real min. ${Math.floor(coloc.sepLados * 100 + 1e-6)} cm` : ""}`)}
    ${coloc ? fila("Disposición en planta", coloc.disposicion === "muro" ? `adosado a la pared (lado ${coloc.pared + 1})` : coloc.disposicion === "pared-larga" ? "fila adosada a una pared larga (eje mayor)" : "fila centrada (sin holgura para la separación pedida)") : ""}
    ${fila("Ubicación", posTxt || "—")}
    ${fila("Área descarga total", `${fmt(c.areaDescargaTotal, 3)} m²`)}
    ${fila("Lado equivalente", `${fmt(c.ladoDifusor * 100, 0)} cm`)}
    ${fila("Velocidad descarga", `${fmt(c.velDif, 1)} m/s`)}
    ${fila("Alcance (throw) est.", `${fmt(c.alcance, 1)} m`)}
    ${avisosHtml}

    <div class="section-title">Recomendaciones</div>
    ${fila("Espesor recomendado", `${c.espRec} mm (${c.espRec < c.espesor_mm ? "por debajo del actual" : "actual o mayor"})`)}
    ${fila("Flujo por pared", `${fmt(c.qPared, 1)} W/m²`)}
    ${fila("ΔT int-ext", `${fmt(c.Text - c.Tint, 1)} K`)}
    ${fila("Vel. óptima", "1.5 – 3.5 m/s")}
    ${fila("Gama sugerida por Tint", `${gamaSug} (${GAMAS_FRIO[gamaSug].etiqueta})`)}
    <p class="warn">⚠️ Cálculo y catálogo orientativos. Verifica con el fabricante, software especializado (CoolPack, Bitzer, Danfoss) y la normativa local antes de comprar equipos.</p>
  `;

  const badge = document.getElementById("difusorBadge");
  if (badge) {
    badge.textContent = `❄️ ${nColocados || 0} × ${eq.ref} ${eq.gama} · ${fmt(c.caudal_m3_h, 0)} m³/h`;
    badge.classList.remove("difusor-ok", "difusor-warn");
    const gamaOk = c.Tint >= c.gamaRango[0] && c.Tint <= c.gamaRango[1];
    const ok = c.velDif >= 1.5 && c.velDif <= 3.5 && nColocados === n && !eq.insuficiente && !eq.noCabe && gamaOk;
    badge.classList.add(ok ? "difusor-ok" : "difusor-warn");
  }
}
