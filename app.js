// Constantes termodinámicas
const RHO_AIRE = 1.2;        // kg/m³
const CP_AIRE = 1.005;       // kJ/(kg·K)
const H_LV = 2501;           // kJ/kg calor latente agua
const CALOR_PERSONA = 270;   // W por persona (aprox. en cámara)
const CFM_A_W = 0.33;        // aprox. W por W de motor en cámara

// Presión de saturación del vapor de agua (kPa) - Tetens
function psat(T) {
  return 0.61078 * Math.exp((17.27 * T) / (T + 237.3));
}

// Humedad absoluta (kg agua / kg aire seco) aprox.
function humedadAbs(T, HR) {
  const P = 101.325;
  const pv = (HR / 100) * psat(T);
  return (0.62198 * pv) / (P - pv);
}

function calcular() {
  // --- Entradas ---
  const L = parseFloat(document.getElementById("largo").value);
  const W = parseFloat(document.getElementById("ancho").value);
  const H = parseFloat(document.getElementById("alto").value);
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

  // --- Validaciones ---
  if ([L, W, H, Tint, Text, espesor_m].some(v => isNaN(v) || v <= 0)) {
    alert("Revisa los datos: dimensiones y espesor deben ser > 0.");
    return;
  }

  // --- Geometría ---
  const volumen = L * W * H;
  const areaParedes = 2 * (L * W) + 2 * (L * H) + 2 * (W * H);
  const areaSuelo = L * W;

  // --- Transmisión por paredes (W) ---
  const U = lambda / espesor_m;                   // W/(m²·K)
  const Q_paredes = U * areaParedes * (Text - Tint);

  // --- Infiltración de aire (por renovaciones) ---
  // Estimación práctica: 0.3-1 renov/h según uso; usamos 0.5 como base
  const renovaciones = 0.5; // 1/h
  const caudal_m3_h = volumen * renovaciones;
  const caudal_kg_s = (caudal_m3_h * RHO_AIRE) / 3600;

  // Carga sensible y latente por infiltración
  const Q_inf_sens = caudal_kg_s * CP_AIRE * 1000 * (Text - Tint); // W
  const wExt = humedadAbs(Text, HR);
  const wInt = humedadAbs(Tint, 90); // interior ~90% HR
  const Q_inf_lat = caudal_kg_s * (wExt - wInt) * H_LV * 1000; // W

  // --- Carga por producto ---
  // Enfriamiento desde temperatura de entrada (~Text) hasta Tint
  // Se asume entrada del producto a 20 °C (ajustable)
  const Tprod = 20;
  const Q_producto = (masa * cpProd * Math.max(0, Tprod - Tint) * 1000) / (24 * 3600);

  // --- Carga interna ---
  const Q_personas = personas * CALOR_PERSONA;
  const Q_luces = (potLuz * horasLuz) / 24;
  const Q_motores = motores * CFM_A_W;

  // --- Totales ---
  const Q_sens_total = Q_paredes + Q_inf_sens + Q_producto + Q_personas + Q_luces + Q_motores;
  const Q_total = Q_sens_total + Q_inf_lat;
  const Q_seguro = Q_total * (1 + seg);

  // --- Conversiones ---
  const kW = Q_seguro / 1000;
  const BTU_h = Q_seguro * 3.412;
  const TR = BTU_h / 12000; // Toneladas de refrigeración
  const kcal_h = Q_seguro * 0.86;

  // --- Caudal de aire del evaporador ---
  // Delta T evaporador ~ 6 K; caudal (m³/h) = Q / (ρ·cp·ΔT) · 3600
  const deltaT_evap = 6;
  const caudal_evap_m3_h = (Q_seguro / (RHO_AIRE * CP_AIRE * 1000 * deltaT_evap)) * 3600;

  // --- Recomendación de espesor según ΔT ---
  const deltaT = Text - Tint;
  let espesorRec;
  if (deltaT < 25) espesorRec = 75;
  else if (deltaT < 40) espesorRec = 100;
  else if (deltaT < 55) espesorRec = 125;
  else espesorRec = 150;

  // --- Render ---
  const r = document.getElementById("resultados");
  r.innerHTML = `
    <h2>Resultados</h2>

    <h3 style="margin:.8rem 0 .4rem;color:#38bdf8;font-size:.95rem;">Geometría</h3>
    <div class="result-item"><span>Volumen</span><span>${volumen.toFixed(2)} m³</span></div>
    <div class="result-item"><span>Superficie paredes</span><span>${areaParedes.toFixed(2)} m²</span></div>
    <div class="result-item"><span>Transmitancia U</span><span>${U.toFixed(3)} W/(m²·K)</span></div>

    <h3 style="margin:.8rem 0 .4rem;color:#38bdf8;font-size:.95rem;">Cargas térmicas (W)</h3>
    <div class="result-item"><span>Transmisión paredes</span><span>${Q_paredes.toFixed(0)} W</span></div>
    <div class="result-item"><span>Infiltración sensible</span><span>${Q_inf_sens.toFixed(0)} W</span></div>
    <div class="result-item"><span>Infiltración latente</span><span>${Q_inf_lat.toFixed(0)} W</span></div>
    <div class="result-item"><span>Producto</span><span>${Q_producto.toFixed(0)} W</span></div>
    <div class="result-item"><span>Personas</span><span>${Q_personas.toFixed(0)} W</span></div>
    <div class="result-item"><span>Iluminación</span><span>${Q_luces.toFixed(0)} W</span></div>
    <div class="result-item"><span>Motores / ventiladores</span><span>${Q_motores.toFixed(0)} W</span></div>

    <div class="total">
      <span>Carga total (con ${ (seg*100).toFixed(0)}% seguridad)</span><br>
      <span class="big">${Q_seguro.toFixed(0)} W</span>
      <div class="result-item"><span>Equivalente</span><span>${kW.toFixed(2)} kW</span></div>
      <div class="result-item"><span>BTU/h</span><span>${BTU_h.toFixed(0)}</span></div>
      <div class="result-item"><span>Toneladas refrigeración</span><span>${TR.toFixed(2)} TR</span></div>
      <div class="result-item"><span>kcal/h</span><span>${kcal_h.toFixed(0)}</span></div>
    </div>

    <h3 style="margin:.8rem 0 .4rem;color:#38bdf8;font-size:.95rem;">Dimensionamiento</h3>
    <div class="result-item"><span>Caudal evaporador (ΔT≈${deltaT_evap}K)</span><span>${caudal_evap_m3_h.toFixed(0)} m³/h</span></div>
    <div class="result-item"><span>Espesor aislamiento rec.</span><span>${espesorRec} mm</span></div>
    <div class="result-item"><span>ΔT interior-exterior</span><span>${deltaT.toFixed(1)} K</span></div>

    <p class="warn">
      ⚠️ Cálculo orientativo. Verifica con software especializado (CoolPack, Danfoss, Bitzer) 
      y normativa local antes de comprar equipos.
    </p>
  `;
}