# 🧊 Cuarto Frío 3D — Simulador de flujo de aire y carga térmica

App web interactiva para cuartos fríos con dos secciones:

- **🌬️ Simulación de flujo de aire (sección principal)**: vista en planta y **vista lateral (corte vertical)** con la altura real de la mercancía, mapa térmico, chorro frío, retorno, infiltración por puerta y **cortinas de aire / PVC**.
- **🧮 Cálculo de carga térmica (submenú simplificado)**: recinto **cuarto frío aislado / contáiner / reefer**, formas estándar con medidas en **centímetros**, puertas, cálculo de carga, espesor de aislamiento y selección del evaporador con **catálogo asiático por HP y gama (LBP / MBP / HBP)**, más un **visor 3D en tiempo real** (Three.js) con ventiladores axiales realistas.

Sitio publicado: https://manuelaa1990.github.io/CuartosRefrigerados/

## ✨ Características

### 🌬️ Sección principal: simulación de flujo de aire

- **Dos vistas del mismo escenario**:
  - **🗺️ Planta**: recorrido del aire a la altura del evaporador, con mapa térmico, chorro frío, succión, líneas de corriente, partículas y bloques de mercancía con su huella real.
  - **📐 Lateral**: corte vertical a lo largo del eje mayor del recinto con la **altura real de la mercancía** (capas apiladas), paso libre sobre la carga, **chorro frío a techo**, descenso por la pared opuesta, retorno cálido por el suelo y estado de la cortina en la puerta. Cotas de H, altura de carga y paso libre.
- **Tipo de carga y altura**: pallet EUR 1,20 × 0,80 × 1,05 m, cesta 600×400×180, cesta 400×300×150 o caja 600×400×300; la cantidad apilada define la altura de carga (se compara con H; ≥ 82 % de H la carga tapa el techo y bloquea el barrido superior).
- **Escenario editable**: carga *Bloqueados / Espaciados*, puerta *Abierta / Cerrada*, **cortina en puerta** (*Sin cortina / Aire / PVC*), velocidad del ventilador (baja/media/alta) y ángulo de descarga.
- **Cortinas en puerta con efecto térmico**:
  - *Sin cortina*: entra ~85 % del penacho cálido exterior por el umbral.
  - *Cortina de aire*: corta ~90 % de la infiltración (queda ~10 %), suma ~5 % de calor por el motor del ventilador y frena el penacho.
  - *Cortina de PVC*: las láminas frenan el penacho (queda ~32 % de infiltración) sin consumo de motor.
- **Métricas en vivo** (temperatura media, uniformidad, cortocircuito y zonas muertas), diagnóstico con propuestas de mejora, alertas y panel de ajuste al cuarto.
- **Capas**: mapa térmico, partículas, líneas de corriente, flechas, etiquetas/cotas y pallets.
- Al cambiar cualquier dato del recinto o de los equipos la simulación se reajusta sola (o con el botón **🔄 Ajustar a la planta actual**).

### 🧮 Submenú: cálculo de carga térmica

- **Recinto**:
  - **Cuarto frío aislado**: se elige forma y medidas interiores en **cm**.
  - **Contáiner** (20 pies / 40 pies HC) y **Reefer** (20 pies / 40 pies HC): se asumen las **dimensiones interiores estándar**, el **aislamiento de poliuretano inyectado (100–120 mm)** y una **puerta frontal de 0,90 m en el testero**, según catálogo.
- **Formas estándar con botones**: **Rectángulo**, **Trapecio** (largo, ancho, ancho del lado menor) y **Forma en L** (largo, ancho, brazos horizontal y vertical). Las medidas se ingresan en centímetros (largo, ancho, alto H).
- **Puertas por pared** (lado y posición en metros) en cuarto aislado; en contáiner/reefer se usa la puerta frontal estándar.
- **Evaporadores (catálogo asiático)**:
  - Series: **DD** (techo bajo perfil), **DDJ** (techo doble descarga), **DL** (pared), **DLF** (piso) y **DJ** (tobera rotacional).
  - **Gama de temperatura**: **HBP** (0 a +10 °C, conservación), **MBP** (−10 a 0 °C, refrigeración) y **LBP** (−25 a −15 °C, congelación).
  - **Referencia comercial en HP**: 0,5 a 12 HP (o *Auto* según la carga), con modelo, dimensiones y nº de ventiladores axiales de catálogo.
  - **Separación a la pared** en escalas de **10 cm** (10–50 cm) y **separación lateral / entre equipos** en escalas de **20 cm** (20–120 cm). La fila de evaporadores se **adosa a una pared larga** a la separación pedida (medida desde el respaldo del equipo, no se centra en el ancho), con los equipos orientados hacia el interior y las medidas reales de catálogo; entre equipos y a los testeros se respeta la separación lateral. En plantas irregulares (trapecio, L) se elige la ubicación que cumple la separación a pared con el menor alejamiento y se prefiere la pared más alejada de las puertas; si no cabe, se coloca centrada y se muestra la separación efectiva con aviso. Los equipos de pared (DL) se apoyan en la pared más larga que los admita.
- **Cálculo instantáneo** al cambiar cualquier parámetro: resultados en **W, kW, BTU/h, TR y kcal/h**, espesor recomendado, caudal, modelo de evaporador, ubicación y avisos.
- **Visor 3D sincronizado**: cuarto, puertas (0,90 m en contáiner/reefer), evaporadores asiáticos con **ventilador axial realista** (rotor de 5 aspas inclinadas, buje, estator, aro difusor y rejilla) girando según la velocidad; el equipo reefer se dibuja como caja con rejilla y ventilador. Rotación con el mouse, zoom con la rueda, auto-rotación con **R** y botón **🎯 Centrar vista**.
- El botón **🌬️ Ir al simulador de flujo** lleva a la sección principal con el escenario actual.

## 🚀 Uso

1. Clona el repo o descarga los archivos.
2. Abre `index.html` en un navegador moderno (requiere internet: Three.js se carga desde CDN).
3. La app abre en **Simulación de flujo de aire** con un cuarto aislado de 7,10 × 3,30 × 2,10 m.
4. Cambia carga, puerta, cortina, ventilador o ángulo y compara el diagnóstico; alterna entre vista **Planta** y **Lateral**.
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
| Evaporador | catálogo asiático por serie, gama (HBP/MBP/LBP) y HP (0,5–12 HP): capacidad, caudal, nº de ventiladores y diámetro de catálogo, con factores de capacidad y caudal por gama |
| Colocación | colocación automática a escala real (equipos de catálogo y sala en metros): la fila se adosa a una pared larga a la separación pedida 10–50 cm (pasos de 10 cm, medida desde el respaldo) y se orienta hacia el interior; separación lateral/entre equipos y a testeros de 20–120 cm (pasos de 20 cm); en trapecio/L se busca la posición que cumple la separación a pared con el menor alejamiento y se prefiere la pared más alejada de las puertas; los equipos de pared (DL) se apoyan en la pared más larga que los admita; si no cabe se centra, se informa de la separación efectiva y se avisa si queda fuera |
| Alcance (throw) | heurística por tipo de difusor y velocidad (estimación, no dato de fabricante) |
| Capacidad útil | 160 kg/m³ de volumen |

### Limitaciones (cálculo orientativo)

- El catálogo de evaporadores es una **referencia comercial aproximada** de modelos asiáticos estándar (DD/DDJ/DL/DLF/DJ por HP y gama): no sustituye la ficha técnica ni la selección del fabricante.
- Las medidas de contáiner y reefer son interiores de catálogo y el aislamiento es el estándar asumido; verifica el modelo real antes de comprar.
- No modela respiración de frutas/verduras, apertura de puertas, radiación solar ni ganancias por suelo/cielo raso.
- La infiltración usa 0.5 renovaciones/hora fijas; ajústalo en tu caso real.
- El alcance del difusor es una aproximación: usa la ficha técnica del fabricante.
- **Verifica con software especializado (CoolPack, Bitzer, Danfoss) y la normativa local antes de comprar equipos.**

## 🌬️ Simulación de flujo de aire

Simulación 2D en la planta real (metros) con **vista lateral** para el reparto en altura, pensada para comparar escenarios y entender el comportamiento del aire:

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
  - *En planta*: el mapa térmico se dibuja sobre la grilla, con partículas, líneas de corriente y flechas coloreadas por temperatura.
  - *En lateral*: el mapa térmico se proyecta en el corte vertical y las partículas se ven viajar por el techo y volver por el suelo; la puerta muestra la cortina de aire (banda verde), la de PVC (láminas violetas) o el penacho naranja sin cortina.

**Resultados esperados de referencia** (cuarto aislado rectangular 7,10 × 3,30 m, H 2,10 m, 2 × DD-0,5 HP HBP adosados a pared a 30 cm y 60 cm entre equipos, Tint 2 °C / Text 30 °C, puerta abierta):

| Escenario | T media | Uniformidad | Cortocircuito | Zonas muertas |
|---|---|---|---|---|
| Por defecto: pallet ×2 (2,10 m = 100 % H, tapa), bloqueados, sin cortina, 100 %, 10° | ≈ 5,3 °C | 64 % | medio (28 %) | severas (94 %) |
| Optimizado con cortina de aire: pallet ×1 (1,05 m = 50 % H), espaciados, ventilador alta, −5° | ≈ 0,9 °C | 85 % | bajo (0 %) | moderadas (27 %) |
| Optimizado con cortina de PVC | ≈ 1,0 °C | 85 % | bajo (3 %) | moderadas (27 %) |
| Mismo óptimo sin cortina | ≈ 2,7 °C | 68 % | bajo (5 %) | moderadas (26 %) |
| Óptimo con pallet ×2 (2,10 m, tapa el techo) y cortina de aire | ≈ 1,7 °C | 85 % | bajo (7 %) | moderadas (52 %) |
| Óptimo con cesta 600×400 ×6 (1,08 m = 51 % H) y cortina de aire | ≈ 0,8 °C | 86 % | bajo (0 %) | moderadas (29 %) |

> Es un **modelo orientativo de ingeniería simplificada** (sin CFD 3D, sin humedad ni cargas latentes): sirve para comparar configuraciones y justificar buenas prácticas, no sustituye una simulación CFD ni el diseño del fabricante.

## 🗂️ Estructura

```
index.html          Estructura de la interfaz (pestaña de flujo principal y cálculo térmico como submenú)
styles.css          Tema y maquetación (3 columnas, responsive)
js/nucleo.js        Constantes, estado, recintos estándar, formas en cm, geometría y solver de distancias
js/difusores.js     Catálogo asiático (series, gamas, HP), separaciones 10/20 cm, colocación y modelos 3D con ventilador axial
js/escena3d.js      Visor Three.js (cuarto, puertas, difusores/rotores, reefer, etiquetas)
js/calculo.js       Carga térmica simplificada, evaporador de catálogo y pintado de resultados
js/flujo.js         Simulación de flujo (planta y lateral), cortinas aire/PVC, mapa térmico y métricas
js/main.js          Lectura de inputs en cm, recintos, formas, puertas, pestañas y eventos
```
