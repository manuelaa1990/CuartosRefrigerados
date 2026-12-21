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

function calcular(g, H) {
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

  /* ---------- avisos ---------- */
  const avisos = [];
  if (velDif < 1.5) avisos.push("Velocidad baja: riesgo de estratificación del aire.");
  else if (velDif > 3.5) avisos.push("Velocidad alta: ruido y corrientes de aire.");
  if (alcance > distPared * 1.25) avisos.push("Alcance excesivo: posible cortocircuito contra la pared opuesta.");
  else if (alcance < distPared * 0.35) avisos.push("Alcance corto: mala distribución del aire.");
  if (fuera.length) avisos.push(`Difusor(es) ${fuera.join(", ")} fuera de la planta: no se cuentan en el cálculo.`);
  if (espesor_mm < espRec * 0.9) avisos.push(`Espesor menor al recomendado (${espRec} mm): subirá la carga por paredes.`);
  if (g.desvioMax > 0.03) avisos.push("Las distancias escritas no coinciden con el dibujo; se usó la geometría resultante.");
  if (Text < Tint) avisos.push("La temperatura exterior es menor que la interior: revisa los datos.");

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
    ${fila("Área en planta", `${fmt(area, 2)} m²`)}
    ${fila("Perímetro", `${fmt(perimetro, 2)} m`)}
    ${fila("Volumen", `${fmt(volumen, 1)} m³`)}
    ${fila("Capacidad útil est.", `${capUtil.toLocaleString("es")} kg`)}

    <div class="section-title">Cargas térmicas</div>
    ${fila("Transmisión paredes", `${fmt(Q_paredes, 0)} W`)}
    ${fila("Infiltración sensible", `${fmt(Q_inf_sens, 0)} W`)}
    ${fila("Infiltración latente", `${fmt(Q_inf_lat, 0)} W`)}
    ${fila("Producto" + (latAplic ? " (incl. congelación)" : ""), `${fmt(Q_producto, 0)} W`)}
    ${fila("Personas", `${fmt(Q_personas, 0)} W`)}
    ${fila("Iluminación", `${fmt(Q_luces, 0)} W`)}
    ${fila("Motores", `${fmt(Q_motores, 0)} W`)}

    <div class="total">
      <div class="label">Carga total (+${fmt(seg * 100, 0)}% seguridad)</div>
      <div class="big">${fmt(Q_seg, 0)} W</div>
      <div class="sub">${fmt(kW, 2)} kW · ${fmt(BTU_h, 0)} BTU/h</div>
      <div class="sub">${fmt(TR, 2)} TR · ${fmt(kcal_h, 0)} kcal/h</div>
    </div>

    <div class="section-title">🌀 Difusor / Evaporador</div>
    ${fila("Tipo", etiqTipo)}
    ${fila("Caudal de aire", `${fmt(caudal_m3_h, 0)} m³/h`)}
    ${fila("Nº difusores en planta", `${numValidos} de ${tipo === "piso" ? 1 : numPedidos}`)}
    ${fila("Área descarga total", `${fmt(areaDescargaTotal, 3)} m²`)}
    ${fila("Área por difusor", `${fmt(areaPorDifusor, 3)} m²`)}
    ${fila("Lado equivalente", `${fmt(ladoDifusor * 100, 0)} cm`)}
    ${fila("Velocidad descarga", `${fmt(velDif, 1)} m/s`)}
    ${fila("Alcance (throw) est.", `${fmt(alcance, 1)} m`)}
    ${avisosHtml}

    <div class="section-title">Recomendaciones</div>
    ${fila("Espesor recomendado", `${espRec} mm (${espRec < espesor_mm ? "por debajo del actual" : "actual o mayor"})`)}
    ${fila("Espesor actual", `${fmt(espesor_mm, 0)} mm · U ${fmt(U, 3)} W/m²K`)}
    ${fila("Flujo por pared", `${fmt(qPared, 1)} W/m²`)}
    ${fila("ΔT int-ext", `${fmt(Text - Tint, 1)} K`)}
    ${fila("Vel. óptima", "1.5 – 3.5 m/s")}
    ${fila("Throw útil aprox.", `0.35 – 1.25 × ${fmt(distPared, 1)} m`)}
    <p class="warn">⚠️ Cálculo orientativo. Verifica con software especializado (CoolPack, Bitzer, Danfoss) y normativa local antes de comprar equipos.</p>
  `;

  const badge = document.getElementById("difusorBadge");
  if (badge) {
    badge.textContent = `🌀 ${nCalc} × ${etiqTipo} · ${fmt(caudal_m3_h, 0)} m³/h`;
    badge.classList.remove("difusor-ok", "difusor-warn");
    const ok = velDif >= 1.5 && velDif <= 3.5 && !fuera.length;
    badge.classList.add(ok ? "difusor-ok" : "difusor-warn");
  }
}
