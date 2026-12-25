# 🧊 Cuarto Frío 3D — Simulador de flujo de aire y carga térmica

App web interactiva para cuartos fríos con dos secciones:

- **🌬️ Simulación de flujo de aire (sección principal)**: **3D real a escala** con Three.js (recinto, evaporadores, carga apilada, puertas y cortinas), con vistas **3D en perspectiva (orbital), Planta y Lateral (corte vertical)** y respaldo 2D si no hay WebGL; mapa térmico, chorro frío, retorno, infiltración por puerta y **cortinas de aire / PVC**.
- **🧮 Cálculo de carga térmica (submenú simplificado)**: recinto **cuarto frío aislado / contáiner / reefer**, formas estándar con medidas en **centímetros**, puertas, cálculo de carga, espesor de aislamiento y selección del evaporador con **catálogo Lanxicool de las tablas PDF (series DD y DJ)** y series genéricas por HP, más un **visor 3D en tiempo real** (Three.js) con ventiladores axiales realistas.

Sitio publicado: https://manuelaa1990.github.io/CuartosRefrigerados/

## 🎨 Interfaz

- **Tema claro científico inspirado en AeroJAX**: fondo gris azulado claro, paneles `#f8f9fa` y blancos, texto `#2c3e50`, bordes `#dee2e6`, acento azul `#007bff`, botones primarios azules, campos blancos con foco azul y valores en tipografía monoespaciada.
- **Grupos plegables** tipo `QGroupBox` (cabecera con tirador `▸ / ▾` y marco oscuro) en los paneles de flujo y de cálculo; todos abiertos por defecto para ver los controles de un vistazo.
- **HUD y diagnóstico como tarjetas**: métricas del simulador en tarjetas blancas con borde azul, etiquetas de dimensiones/equipo/carga en insignias suaves, avisos con borde izquierdo de color (verde/ámbar/rojo) y escala térmica con marcas reales de impulsión, interior y exterior.
- **Lienzos claros**: la escena 3D (Three.js), el visor de cálculo y el respaldo 2D usan fondo claro, muros y aristas azul/grafito, etiquetas como tarjetas blancas con borde de color y mapa térmico con paleta viva oscurecida para leerse bien sobre blanco.

## ✨ Características

### 🌬️ Sección principal: simulación de flujo de aire

- **Tres vistas del mismo escenario 3D** (Three.js, arrastra para orbitar y usa la rueda para zoom):
  - **🧊 3D (perspectiva)**: recinto, evaporadores con sus ventiladores girando, carga apilada a altura real, puertas (hoja cerrada o abierta), cortinas de aire / PVC y flujo en el volumen; el mapa térmico se proyecta en el suelo y las partículas, líneas de corriente, flechas y chorros vuelan en altura.
  - **🗺️ Planta**: vista cenital del recinto a escala real con evaporadores, huella de la carga, mapa térmico, chorros, succión, flechas y partículas.
  - **📐 Lateral**: corte vertical a lo largo del eje mayor con la **altura real de la mercancía** (capas apiladas), paso libre sobre la carga, **chorro frío a techo**, descenso por la pared opuesta, retorno cálido y puerta con su cortina.
  - *Respaldo 2D*: si el navegador no tiene WebGL se muestran el mapa 2D en planta y el corte lateral con la misma física.
- **Tipo de carga y altura**: pallet EUR 1,20 × 0,80 × 1,05 m, cesta 600×400×180, cesta 400×300×150 o caja 600×400×300; la cantidad apilada define la altura de carga (se compara con H; ≥ 82 % de H la carga tapa el techo y bloquea el barrido superior).
- **Escenario editable**: carga *Bloqueados / Espaciados*, puerta *Abierta / Cerrada*, **cortina en puerta** (*Sin cortina / Aire / PVC*), velocidad del ventilador (baja/media/alta) y ángulo de descarga.
- **Cortinas en puerta con efecto térmico**:
  - *Sin cortina*: entra ~85 % del penacho cálido exterior por el umbral.
  - *Cortina de aire*: corta ~90 % de la infiltración (queda ~10 %), suma ~5 % de calor por el motor del ventilador y frena el penacho.
  - *Cortina de PVC*: las láminas frenan el penacho (queda ~32 % de infiltración) sin consumo de motor.
- **Métricas en vivo** (temperatura media, uniformidad, cortocircuito y zonas muertas), diagnóstico con propuestas de mejora, alertas y panel de ajuste al cuarto.
- **Capas**: mapa térmico, partículas, líneas de corriente, flechas, etiquetas/cotas y pallets.
- Al cambiar cualquier dato del recinto o de los equipos la simulación se reajusta sola (o con el botón **Ajustar a la planta actual**).

### 🧮 Submenú: cálculo de carga térmica

- **Recinto**:
  - **Cuarto frío aislado**: se elige forma y medidas interiores en **cm**.
  - **Contáiner** (20 pies / 40 pies HC) y **Reefer** (20 pies / 40 pies HC): se asumen las **dimensiones interiores estándar**, el **aislamiento de poliuretano inyectado (100–120 mm)** y una **puerta frontal de 0,90 m en el testero**, según catálogo.
- **Formas estándar con botones**: **Rectángulo**, **Trapecio** (largo, ancho, ancho del lado menor) y **Forma en L** (largo, ancho, brazos horizontal y vertical). Las medidas se ingresan en centímetros (largo, ancho, alto H).
- **Puertas por pared** (lado y posición en metros) en cuarto aislado; en contáiner/reefer se usa la puerta frontal estándar.
- **Evaporadores (catálogo Lanxicool de tablas PDF + series genéricas)**:
  - **Series del catálogo PDF**:
    - **DD · techo bajo perfil**: *TABLA EVAPORADORES SERIE DD (MBP).pdf* (30 modelos DD-1.4/7 … DD-105.0/600, 1,4–105 kW, 7–600 m², 1–4 ventiladores Ø300–650 mm, caudal, presión, motor, tiro y desescarche de tabla) en HBP/MBP; en LBP se usa la serie DD de media temperatura de *tabla evap chinitos-1.pdf* (16 modelos DD-1.4/7 … DD-63/360, 1,4–63 kW).
    - **DJ · techo baja temperatura**: *tabla evap chinitos-1.pdf*, Tabla 2 (15 modelos DJ-1.9/12 … DJ-47/300, 1,9–46,5 kW, 2–4 ventiladores Ø350–600 mm, tiro 8–20 m y desescarche eléctrico de bobina/bandeja). Al elegir DJ la gama se fija en **LBP**.
    - Cada modelo lleva su **referencia comercial** (p. ej. `DD-8.0/40`, `DD-44/250`, `DJ-26/170`), capacidad, superficie de refrigeración, caudal, nº y diámetro de ventiladores, presión, motor y tiro de la tabla; las dimensiones exteriores (L×A×F) se derivan a escala real a partir del diámetro y nº de ventiladores y del perfil (estándar / alto / conducto).
  - **Series genéricas por HP** (para el resto): **DDJ** (techo doble descarga), **DL** (pared), **DLF** (piso) y **tobera rotacional** de techo; referencia en HP de 0,5 a 12 HP.
  - **Gama de temperatura**: **HBP** (0 a +10 °C, conservación), **MBP** (−10 a 0 °C, refrigeración) y **LBP** (−25 a −15 °C, congelación). La capacidad del catálogo PDF se ajusta por gama solo cuando la tabla no corresponde a la gama elegida.
  - **Selector de modelo**: *Auto* elige el modelo más pequeño del catálogo activo que cubre caudal y carga; también se puede forzar cualquier referencia de la tabla.
  - **Separación a la pared** en escalas de **10 cm** (10–50 cm) y **separación lateral / entre equipos** en escalas de **20 cm** (20–120 cm). La fila de evaporadores se **adosa a una pared larga** a la separación pedida (medida desde el respaldo del equipo, no se centra en el ancho), con los equipos orientados hacia el interior y las medidas reales de catálogo; entre equipos y a los testeros se respeta la separación lateral. En plantas irregulares (trapecio, L) se elige la ubicación que cumple la separación a pared con el menor alejamiento y se prefiere la pared más alejada de las puertas; si no cabe, se coloca centrada y se muestra la separación efectiva con aviso. Los equipos de pared (DL) se apoyan en la pared más larga que los admita.
- **Cálculo instantáneo** al cambiar cualquier parámetro: resultados en **W, kW, BTU/h, TR y kcal/h**, espesor recomendado, caudal, modelo de evaporador, ubicación y avisos.
- **Visor 3D sincronizado**: cuarto, puertas (0,90 m en contáiner/reefer), evaporadores asiáticos con **ventilador axial realista** (rotor de 5 aspas inclinadas, buje, estator, aro difusor y rejilla) girando según la velocidad; el equipo reefer se dibuja como caja con rejilla y ventilador. Rotación con el mouse, zoom con la rueda, auto-rotación con **R** y botón **Centrar vista**.
- El botón **Ir al simulador de flujo** lleva a la sección principal con el escenario actual.

## 🚀 Uso

1. Clona el repo o descarga los archivos.
2. Abre `index.html` en un navegador moderno (requiere internet: Three.js se carga desde CDN).
3. La app abre en **Simulación de flujo de aire** con un cuarto aislado de 7,10 × 3,30 × 2,10 m.
4. Cambia carga, puerta, cortina, ventilador o ángulo y compara el diagnóstico; alterna entre las vistas **3D**, **Planta** y **Lateral** (en 3D arrastra para orbitar y usa la rueda para zoom).
5. Entra a **🧮 Cálculo de carga térmica** para definir el recinto (aislado, contáiner o reefer), la forma en cm, las puertas, las condiciones, el aislamiento y el evaporador. Al volver al simulador, el flujo se ajusta solo al nuevo cuarto.

### Publicar en GitHub Pages

El repo ya está publicado en `https://manuelaa1990.github.io/CuartosRefrigerados/`. Para actualizarlo basta con subir los cambios a la rama `main` (Settings → Pages → Deploy from a branch → `main` / `/`).

## 🧮 Criterios del cálculo

| Concepto | Criterio |
|---|---|
| Transmisión | `U = λ / e` sobre `2·Área + Perímetro·H` |
| Aislamiento | λ del material elegido (0.022 – 0.040 W/m·K); contáiner 100 mm y reefer 120 mm de poliuretano inyectado (λ 0.022) |
| Infiltración | 0.5 renovaciones/hora fijas; sensible + latente con humedades interior/exterior |
| Producto | sensible con cp del producto desde la **temperatura de entrada** hasta la interior + **calor latente de congelación** (≈334 kJ/kg) solo si cruza 0 °C |
| Personas | 270 W por persona |
| Iluminación | potencia × horas/día, prorrateada a 24 h |
| Motores | 100 % de la potencia eléctrica declarada dentro del recinto |
| Seguridad | porcentaje indicado sobre la carga total |
| Espesor recomendado | `e = λ·ΔT / 9 W/m²`, redondeado a múltiplos de 25 mm (50–300 mm) |
| Caudal de aire | `Q / (ρ·cp·ΔT aire)` repartido entre los equipos de catálogo colocados dentro de la planta |
| Evaporador | catálogo real Lanxicool (PDF): serie DD MBP (30 modelos, 1,4–105 kW), DD media temperatura (16 modelos) en LBP y serie DJ baja temperatura (15 modelos, solo LBP); para DDJ/DL/DLF/tobera, catálogo genérico por HP (0,5–12 HP) con factores de capacidad y caudal por gama. La capacidad del PDF se escala por gama si no coincide con la de la tabla; las medidas exteriores se derivan de nº y diámetro de ventiladores y perfil |
| Colocación | colocación automática a escala real (equipos de catálogo y sala en metros): la fila se adosa a una pared larga a la separación pedida 10–50 cm (pasos de 10 cm, medida desde el respaldo) y se orienta hacia el interior; separación lateral/entre equipos y a testeros de 20–120 cm (pasos de 20 cm); en trapecio/L se busca la posición que cumple la separación a pared con el menor alejamiento y se prefiere la pared más alejada de las puertas; los equipos de pared (DL) se apoyan en la pared más larga que los admita; si no cabe se centra, se informa de la separación efectiva y se avisa si queda fuera |
| Alcance (throw) | heurística por tipo de difusor y velocidad (estimación, no dato de fabricante) |
| Capacidad útil | 160 kg/m³ de volumen |

### Limitaciones (cálculo orientativo)

- El catálogo de evaporadores DD y DJ reproduce las **tablas PDF de Lanxicool** cedidas (capacidad, caudal, ventiladores, motor, tiro, desescarche y superficie); las **cotas exteriores L×A×F son estimadas** a partir del diámetro/nº de ventiladores y del perfil (estándar, alto o conducto), porque las tablas no traen medidas de carcasa. Las series DDJ/DL/DLF/tobera son una referencia genérica por HP. Verifica medidas y prestaciones con la ficha técnica del fabricante antes de comprar.
- Las medidas de contáiner y reefer son interiores de catálogo y el aislamiento es el estándar asumido; verifica el modelo real antes de comprar.
- No modela respiración de frutas/verduras, apertura de puertas, radiación solar ni ganancias por suelo/cielo raso.
- La infiltración usa 0.5 renovaciones/hora fijas; ajústalo en tu caso real.
- El alcance del difusor es una aproximación: usa la ficha técnica del fabricante.
- **Verifica con software especializado (CoolPack, Bitzer, Danfoss) y la normativa local antes de comprar equipos.**

## 🌬️ Simulación de flujo de aire 3D

Simulación **3D** representada con Three.js a escala real del cuarto (metros) y **vista lateral** para el reparto en altura, pensada para comparar escenarios y entender el comportamiento del aire. La física se calcula sobre la planta real y se eleva al volumen del recinto:

- **Mundo 3D**: planta en ejes (X, Z) y altura en Y; el recinto se dibuja con suelo, techo translúcido, muros y aristas a escala, los **evaporadores del catálogo** (mismos modelos y ventiladores axiales girando que en el visor de cálculo), la **carga apilada** como pallets con su huella y altura reales, y las **puertas** (hoja cerrada o abierta, cortina de aire con rejilla y lámina direccional, cortina de PVC con láminas flexibles). El **mapa térmico** de la grilla se proyecta como textura sobre el suelo; las partículas, estelas, líneas de corriente, flechas y chorros fríos vuelan a la altura del evaporador, pasan por encima de la carga, descienden y retornan a la succión (anillos cálidos).
- **Vistas**: `🧊 3D` (perspectiva orbital con arrastre/zoom, por defecto), `🗺️ Planta` (cenital) y `📐 Lateral` (corte vertical de frente al eje mayor); el encuadre se adapta al tamaño del recinto y al lienzo. Si WebGL falla se usa el **respaldo 2D** (planta + corte lateral).
- **Etiquetas 3D** (capa *Etiquetas y cotas*): cada evaporador muestra su referencia y medidas exteriores reales (L×A×F) sobre él, y el recinto su cota L×W×H sobre el techo; el resto de capas (mapa térmico, partículas, líneas, flechas, pallets) se encienden y apagan igual que en 2D.
- **Malla**: se genera una grilla adaptativa sobre el polígono de la planta (~68 celdas en el eje mayor). Cada celda guarda temperatura, velocidad, calor de la fuente y peso de chorro frío.
- **Campo de velocidad**: giro horario generado por los ventiladores (perfil más lento en el ojo y en las esquinas, refuerzo Coanda cerca de paredes y techo), chorro de descarga frontal por equipo (alcance según ángulo, velocidad y obstrucción por pallets), difusión radial para toberas y equipos de piso, y zonas de succión en la parte trasera de cada evaporador.
- **Modelo térmico**: advección/difusión de temperatura en la grilla, inyección de frío a lo largo del chorro, recirculación por el serpentín (eficacia según velocidad de ventilador, ángulo de descarga, Coanda y pallets), fuentes de calor repartidas por área (paredes, pallets y puerta abierta) y puerta con infiltración concentrada en el umbral, atenuada por la cortina.
- **Cortinas en la puerta** (`config.curtain`):
  - *Sin cortina*: penacho cálido completo en el umbral (`fraccion 0.85`, más cortocircuito).
  - *Cortina de aire*: chorro tangencial en el plano de la puerta; deja pasar ~10 % de la infiltración (`fraccion 0.10`), suma ~5 % de calor por el motor del ventilador y reduce el cortocircuito.
  - *Cortina de PVC*: remolino lateral y penetración atenuada (~32 % de la infiltración, `fraccion 0.32`), sin consumo de motor, con algo más de paso que la cortina de aire.
- **Vista lateral**: proyecta sobre el eje horizontal mayor del recinto (largo) un corte vertical de altura H. Muestra el perfil térmico rebanado a lo largo del eje, la mercancía agrupada en bandas con su altura real y número de capas, el chorro frío a ras de techo, el paso por encima de la carga (o el bloqueo si tapa el techo), el descenso por la pared opuesta, el retorno cálido por el suelo, la puerta con su cortina y cotas de H, altura de carga y paso libre.
- **Carga y altura**: la altura de carga es `cantidad × altura_unidad` (limitada a H, con aviso si lo supera). Umbral de obstrucción `obstr = clamp((pct − 0,25) / (0,82 − 0,25), 0, 1)` con `pct = altura_carga / H`:
  - **Carga que tapa el techo** (≥ 82 % de H): corta el chorro frío en el primer bloque, anula el refuerzo Coanda, reduce la eficacia de recirculación al 88 %, aporta más calor de producto y vuelve muertas las celdas de carga.
  - **Carga parcial** (< 82 % de H): el chorro y el Coanda siguen barriendo por encima; la carga aporta menos calor y las celdas de carga solo cuentan como zonas muertas de forma fraccional (según `obstr`, sobre todo si la disposición es bloqueada).
- **Bloques en planta**: se genera una retícula con la huella real (probando ambas orientaciones y alineaciones) que evita paredes, equipos, franjas de descarga y puertas; en modo *bloqueados* los pasillos son estrechos (~0,04–0,10 m) y en *espaciados* holgados (≥ 0,45 m), independientemente de la altura de la pila. El número de bloques lo decide el espacio libre real del cuarto.
- **Métricas**:
  - *Temperatura media*: `Tsup + media_normalizada × (Text − Tsup)`, con `Tsup = Tint − máx(2, ΔTaire)` y `Text` exterior.
  - *Uniformidad*: 100 % menos la dispersión relativa de temperatura (100 % = reparto perfecto).
  - *Cortocircuito*: aire frío que retorna a la succión sin recorrer el cuarto (crece con ángulo > 8–10°, con la descarga cerca de pared y sin cortina en puerta).
  - *Zonas muertas*: celdas lentas, tapadas por la carga apilada (total o parcialmente según la altura) o demasiado tibias.
- **Visualización del color y del flujo**:
  - *Escala térmica*: `t = (T − Tsup) / (Text − Tsup)` se reparte en azul noche (0, lo más frío) → azul → azul claro (0,62) → naranja (0,84) → naranja intenso (1, exterior).
  - *Impulsión*: penacho azul oscuro en la boca del evaporador que se aclara hacia el final del alcance, con pulsos animados y flechas; si la carga tapa el techo, el penacho se corta en el primer bloque.
  - *Succión*: halo cálido y filetes naranjas que convergen hacia la boca de retorno.
  - *Representación 3D*: el mapa térmico se proyecta sobre el suelo; los chorros fríos son conos azules translúcidos (mezcla normal, sin aditivo) desde la boca de descarga; las partículas y sus estelas, las líneas de corriente y las flechas del campo vectorial se elevan a la altura del flujo (boca del evaporador, paso sobre la carga, retorno) y se colorean con la paleta térmica viva; los anillos naranjas rodean la succión y las etiquetas son tarjetas blancas con el modelo y las medidas reales.
  - *Representación 2D (respaldo / vistas de planta y lateral)*: el mapa térmico se dibuja sobre la grilla con partículas, líneas de corriente y flechas coloreadas por temperatura; en el lateral el mapa térmico se proyecta en el corte vertical, la puerta muestra la cortina de aire (banda verde), la de PVC (láminas violetas) o el penacho naranja sin cortina.

**Resultados esperados de referencia** (cuarto aislado rectangular 7,10 × 3,30 m, H 2,10 m, 2 × DD-1.4/7 del catálogo PDF en gama HBP adosados a pared a 30 cm y 60 cm entre equipos, Tint 2 °C / Text 30 °C, puerta abierta):

| Escenario | T media | Uniformidad | Cortocircuito | Zonas muertas |
|---|---|---|---|---|
| Por defecto: pallet ×2 (2,10 m = 100 % H, tapa), bloqueados, sin cortina, 100 %, 10° | ≈ 5,7 °C | 62 % | medio (29 %) | severas (94 %) |
| Optimizado con cortina de aire: pallet ×1 (1,05 m = 50 % H), espaciados, ventilador alta, −5° | ≈ 2,3 °C | 75 % | bajo (0 %) | moderadas (27 %) |
| Optimizado con cortina de PVC | ≈ 1,6 °C | 80 % | bajo (3 %) | moderadas (26 %) |
| Mismo óptimo sin cortina | ≈ 2,3 °C | 72 % | bajo (5 %) | moderadas (24 %) |
| Óptimo con pallet ×2 (2,10 m, tapa el techo) y cortina de aire | ≈ 1,5 °C | 84 % | bajo (7 %) | moderadas (51 %) |
| Óptimo con cesta 600×400 apilada (94 % H) y cortina de aire | ≈ 1,6 °C | 84 % | bajo (7 %) | moderadas (38 %) |

> Es un **modelo orientativo de ingeniería simplificada** (flujo 3D: campo vectorial heurístico sobre la planta real elevado al volumen del recinto, sin CFD Navier-Stokes completo ni humedad): sirve para comparar configuraciones y justificar buenas prácticas, no sustituye una simulación CFD ni el diseño del fabricante.

## 🗂️ Estructura

```
index.html          Estructura de la interfaz (pestaña de flujo principal y cálculo térmico como submenú)
styles.css          Tema claro tipo AeroJAX y maquetación (grupos plegables, tarjetas, 3 columnas, responsive)
js/nucleo.js        Constantes, estado, recintos estándar, formas en cm, geometría y solver de distancias
js/difusores.js     Catálogo Lanxicool PDF (DD / DJ), series genéricas por HP, separaciones 10/20 cm, colocación y modelos 3D con ventilador axial
js/escena3d.js      Visor Three.js del cálculo (cuarto, puertas, difusores/rotores, reefer, etiquetas)
js/calculo.js       Carga térmica simplificada, evaporador de catálogo y pintado de resultados
js/flujo.js         Física del flujo (grilla, campo, térmica, partículas, líneas), cortinas aire/PVC, HUD y dibujo 2D de respaldo
js/flujo3d.js       Simulación de flujo 3D real con Three.js (recinto, evaporadores, carga, puertas/cortinas, mapa térmico, chorros, partículas y órbitas)
js/main.js          Lectura de inputs en cm, recintos, formas, puertas, pestañas y eventos
```
