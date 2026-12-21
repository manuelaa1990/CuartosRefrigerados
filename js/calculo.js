/* ============================================================
   calculo.js — carga térmica, difusores y pintado de resultados
   ============================================================ */

function actualizarTags(g, H) {
  const set = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
  set("tagL", `L: ${fmt(g.largo, 2)} m`);
  set("tagW", `W: ${fmt(g.ancho, 2)} m`);
  set("tagArea", `Área: ${fmt(g.area, 1)} m²`);
  set("tagH", `H: ${fmt(H, 2)} m`);
  set("shapeBadge", g.esRect ? "Rectangular" : g.esTrapecio ? "Trapecio" : `Polígono de ${g.nLados} lados`);
}

function etiquetaForma(g) {
  return g.esRect ? "Rectangular" : g.esTrapecio ? "Trapecio" : `Polígono de ${g.nLados} lados`;
}

/**
 * Carga térmica y caudal de aire requerido. Función pura respecto al DOM
 * (solo lee inputs): la usan también el visor 3D y el minimapa para
 * dimensionar los equipos con el mismo caudal.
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

  /* ---------- difusores ---------- */
  const tipo = document.getElementById("tipoDifusor")?.value || "bajoperfil";
  const etiqTipo = ETIQ_DIFUSOR[tipo] || tipo;

  let numValidos = 0;
  const fuera = [];
  if (tipo === "piso") {
    numValidos = 1;
  } else {
    for (let i = 0; i < numPedidos; i++) {
      const d = estado.difusores[i];
      if (puntoDentroPoligono(d.x, d.y, g.puntos)) numValidos++;
      else fuera.push(i + 1);
    }
  }
  const nCalc = Math.max(1, numValidos);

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
    area, perimetro, volumen, areaEnvolvente, U, qPared, Q_paredes,
    Q_inf_sens, Q_inf_lat, Q_producto, latAplic, dTprod, Q_personas, Q_luces, Q_motores,
    Q_sens, Q_total, Q_seg, kW, BTU_h, TR, kcal_h,
    tipo, etiqTipo, numValidos, fuera, nCalc,
    caudal_m3_h, caudal_m3_s, areaDescargaTotal, areaPorDifusor, ladoDifusor,
    alcance, distPared, dT, espRec, capUtil,
  };
}

function calcular(g, H) {
  const c = calcularCarga(g, H);

  /* ---------- equipo dimensionado a escala ---------- */
  const real = medidasRealesEquipo();
  const eq = dimensionarEquipo(c.tipo, c.caudal_m3_h / c.nCalc, g, H, real);
  const equipos = planEquipos(g, H, c.caudal_m3_h, c.tipo, c.numPedidos, real);
  const colocados = equipos.filter((u) => !u.fuera);
  const nColocados = colocados.length;
  const nVentiladores = colocados.reduce((s, u) => s + u.eq.nFans, 0);
  mostrarMedidasEquipo(eq);

  /* ---------- avisos ---------- */
  const avisos = [];
  if (c.velDif < 1.5) avisos.push("Velocidad baja: riesgo de estratificación del aire.");
  else if (c.velDif > 3.5) avisos.push("Velocidad alta: ruido y corrientes de aire.");
  if (c.alcance > c.distPared * 1.25) avisos.push("Alcance excesivo: posible cortocircuito contra la pared opuesta.");
  else if (c.alcance < c.distPared * 0.35) avisos.push("Alcance corto: mala distribución del aire.");
  if (c.fuera.length) avisos.push(`Difusor(es) ${c.fuera.join(", ")} fuera de la planta: no se cuentan en el cálculo.`);
  if (c.tipo !== "piso" && nColocados === 0) avisos.push("Ningún equipo queda dentro de la planta: coloca al menos uno.");
  if (eq.insuficiente) avisos.push(`Caudal alto para ${eq.corto}: añade más equipos o usa ventiladores de mayor caudal.`);
  if (eq.limitada) avisos.push("El equipo se redujo a escala para caber en el cuarto.");
  if (eq.noCabe) avisos.push("Las medidas reales del equipo (L×A×F) no caben en el cuarto: revisa los valores.");
  if (c.espesor_mm < c.espRec * 0.9) avisos.push(`Espesor menor al recomendado (${c.espRec} mm): subirá la carga por paredes.`);
  if (g.desvioMax > 0.03) avisos.push("Las distancias escritas no coinciden con el dibujo; se usó la geometría resultante.");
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

  r.innerHTML = `
    <h2>📊 Resultados</h2>

    <div class="section-title">Geometría de la planta</div>
    ${fila("Forma", etiquetaForma(g))}
    ${fila("Largo (X)", `${fmt(g.largo, 2)} m`)}
    ${fila("Ancho (Y)", `${fmt(g.ancho, 2)} m`)}
    ${ladosHtml}
    ${fila("Área en planta", `${fmt(c.area, 2)} m²`)}
    ${fila("Perímetro", `${fmt(c.perimetro, 2)} m`)}
    ${fila("Volumen", `${fmt(c.volumen, 1)} m³`)}
    ${fila("Capacidad útil est.", `${c.capUtil.toLocaleString("es")} kg`)}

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

    <div class="section-title">🌀 Evaporador dimensionado a escala</div>
    ${fila("Modelo", eq.etiqueta)}
    ${fila("Medidas", eq.manual ? "Reales ingresadas (escala 1:1)" : "Automáticas (caudal y cuarto)")}
    ${fila("Equipos en planta", `${nColocados} de ${c.tipo === "piso" ? 1 : c.numPedidos} · ${nVentiladores} ventiladores`)}
    ${fila("Ventiladores por equipo", `${eq.nFans} por equipo`)}
    ${fila("Medidas por equipo", `${fmt(eq.L, 2)} × ${fmt(eq.A, 2)} × ${fmt(eq.P, 2)} m (L×A×F)`)}
    ${fila("Caudal total de aire", `${fmt(c.caudal_m3_h, 0)} m³/h`)}
    ${fila("Caudal por equipo", `${fmt(eq.qUnidad, 0)} m³/h · ${fmt(eq.qFanReal, 0)} m³/h por ventilador`)}
    ${fila("Área descarga total", `${fmt(c.areaDescargaTotal, 3)} m²`)}
    ${fila("Área por difusor", `${fmt(c.areaPorDifusor, 3)} m²`)}
    ${fila("Lado equivalente", `${fmt(c.ladoDifusor * 100, 0)} cm`)}
    ${fila("Velocidad descarga", `${fmt(c.velDif, 1)} m/s`)}
    ${fila("Alcance (throw) est.", `${fmt(c.alcance, 1)} m`)}
    ${avisosHtml}

    <div class="section-title">Recomendaciones</div>
    ${fila("Espesor recomendado", `${c.espRec} mm (${c.espRec < c.espesor_mm ? "por debajo del actual" : "actual o mayor"})`)}
    ${fila("Espesor actual", `${fmt(c.espesor_mm, 0)} mm · U ${fmt(c.U, 3)} W/m²K`)}
    ${fila("Flujo por pared", `${fmt(c.qPared, 1)} W/m²`)}
    ${fila("ΔT int-ext", `${fmt(c.Text - c.Tint, 1)} K`)}
    ${fila("Vel. óptima", "1.5 – 3.5 m/s")}
    ${fila("Throw útil aprox.", `0.35 – 1.25 × ${fmt(c.distPared, 1)} m`)}
    <p class="warn">⚠️ Cálculo orientativo. Verifica con software especializado (CoolPack, Bitzer, Danfoss) y normativa local antes de comprar equipos.</p>
  `;

  const badge = document.getElementById("difusorBadge");
  if (badge) {
    badge.textContent = `❄️ ${nColocados || 0} × ${eq.corto} · ${fmt(c.caudal_m3_h, 0)} m³/h`;
    badge.classList.remove("difusor-ok", "difusor-warn");
    const ok = c.velDif >= 1.5 && c.velDif <= 3.5 && !c.fuera.length && eq.nFans > 0 && !eq.insuficiente;
    badge.classList.add(ok ? "difusor-ok" : "difusor-warn");
  }
}
