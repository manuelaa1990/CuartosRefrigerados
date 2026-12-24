# 🧊 Calculadora 3D de Cuartos Refrigerados

App web interactiva con **planta editable**, **visor 3D en tiempo real** (Three.js) y cálculo de carga térmica, espesor de aislamiento y dimensionamiento básico de difusores. Pensada para espacios reales, que no siempre son simétricos.

Sitio publicado: https://manuelaa1990.github.io/CuartosRefrigerados/

## ✨ Características

- **Dibuja la planta real del cuarto** en el minimapa:
  - Arrastra los vértices para dar la forma (rectángulo, trapecio asimétrico, L, polígonos irregulares…).
  - **Doble clic en un lado** agrega un vértice; **doble clic en un vértice** lo quita (mínimo 3).
  - Plantillas rápidas: **Rectángulo**, **Trapecio**, **Forma en L** y **Reiniciar**.
- **Distancias reales por pared**: escribe los metros medidos de cada lado. El dibujo se ajusta a esas medidas (la forma/ángulos sale del dibujo; los metros mandan) y el cálculo usa esa geometría.
  - Si una medida es imposible (una pared más larga que la suma del resto, o paredes que se cruzan) se avisa y no se rompe el dibujo.
- **Cotas en vivo** en el minimapa y en el 3D (largo de cada pared, H), más área y perímetro.
- **Visor 3D sincronizado**: rotación con el mouse, zoom con la rueda, auto-rotación con la tecla **R**, y botón **🎯 Centrar vista** (la cámara ya no se reinicia al cambiar un dato).
- **Puertas** por pared (se elige el lado y la posición a lo largo de ella).
- **Evaporadores típicos de cuartos fríos, dibujados a escala**:
  - Modelos: **unit cooler bajo perfil de techo** (descarga frontal), **unit cooler de techo de doble descarga**, **unit cooler de pared**, **evaporador de piso** (2–4 ventiladores) y **tobera rotacional de techo**.
  - **Ubicación en el minimapa**: arrastra cada equipo (❄️/recuadro morado) para fijar su lugar; los que queden fuera de la planta se marcan en rojo y no se cuentan en el cálculo. El de pared se apoya en la pared más cercana y mira al interior; el de piso es único y va centrado.
  - **Tamaño real (L×A×F y nº de ventiladores)**: por defecto se calcula automáticamente según el caudal de aire y el tamaño del cuarto; desactiva «Dimensionar automáticamente» para ingresar las **medidas reales** del equipo y verlas aplicadas a escala 1:1 en el minimapa y en el 3D (avisa si no caben).
  - Se ve la **huella real a escala en el minimapa** (cuerpo, ventiladores y flecha de descarga) y el **modelo 3D** en el visor (carcasa, serpentín, ventiladores, bandeja, suspensión, drenaje y conexiones).
  - El largo del equipo se alinea con el eje más largo del cuarto.
  - Los que quedan fuera de la planta se marcan y **no** se cuentan en el cálculo.
- **Cálculo instantáneo** al cambiar cualquier parámetro.
- Resultados en **W, kW, BTU/h, TR y kcal/h**, con avisos de velocidad, alcance y espesor.
- **Simulación de flujo de aire dentro del recinto** (pestaña *Simulación de flujo de aire* o botón 🌬️ junto al visor 3D):
  - Se ajusta a la planta real (polígono editable, puertas y evaporadores colocados en el minimapa; los equipos fuera de la planta no se simulan).
  - Mapa térmico animado con **azul para el frío (más oscuro = más frío, más claro = menos frío) y naranja para el calor**; partículas, líneas de corriente y flechas de flujo coloreadas por la temperatura local, etiquetas de cotas y carga a escala (huella real y altura apilada).
  - **Expulsión y succión visibles**: el chorro de cada evaporador nace azul oscuro en la boca y se aclara al mezclarse; la aspiración se dibuja con filetes naranjas que convergen hacia la boca de retorno.
  - **Tipo de carga y altura**: elige el formato estándar (pallet EUR 1,20 × 0,80 × 1,05 m, cestas apilables 600×400×180 / 400×300×150 o cajas 600×400×300) y la cantidad apilada; la altura de carga = cantidad × altura por unidad se compara con la altura libre H del cuarto (barra vertical en el plano, barra de progreso y aviso si excede H). Por debajo del 82 % de H el aire pasa por encima de la carga; a partir de ahí la carga tapa el barrido superior, corta el chorro en el primer bloque y genera zonas muertas.
  - **Escenario editable**: carga *Bloqueados / Espaciados* (pasillos estrechos o libres), puerta *Abierta / Cerrada*, cortina de aire *Activa / Inactiva*, velocidad del ventilador (baja/media/alta) y ángulo de descarga (0–35°).
  - **Métricas en vivo**: temperatura media, uniformidad, riesgo de cortocircuito y zonas muertas, con diagnóstico, alertas y propuestas de mejora.

## 🚀 Uso

1. Clona el repo o descarga los archivos.
2. Abre `index.html` en un navegador moderno (requiere internet: Three.js se carga desde CDN).
3. Dibuja la planta, escribe las medidas reales de cada pared y arrastra los equipos en el minimapa para ubicarlos; ajusta su tamaño (automático o medidas reales).
4. Ajusta condiciones térmicas, aislamiento y producto: los resultados se recalculan solos.
5. Abre la pestaña **Simulación de flujo de aire** para ver el comportamiento del aire dentro del cuarto; si cambias la planta o los equipos, pulsa **Ajustar a la planta actual** (o el botón 🌬️ del visor 3D).

### Publicar en GitHub Pages

El repo ya está publicado en `https://manuelaa1990.github.io/CuartosRefrigerados/`. Para actualizarlo basta con subir los cambios a la rama `main` (Settings → Pages → Deploy from a branch → `main` / `/`).

## 🧮 Criterios del cálculo

| Concepto | Criterio |
|---|---|
| Transmisión | `U = λ / e` sobre `2·Área + Perímetro·H` |
| Aislamiento | λ del material elegido (0.022 – 0.040 W/m·K) |
| Infiltración | 0.5 renovaciones/hora fijas; sensible + latente con humedades interior/exterior |
| Producto | sensible con cp del producto desde la **temperatura de entrada** hasta la interior + **calor latente de congelación** (≈334 kJ/kg) solo si cruza 0 °C |
| Personas | 270 W por persona |
| Iluminación | potencia × horas/día, prorrateada a 24 h |
| Motores | 100 % de la potencia eléctrica declarada dentro del recinto |
| Seguridad | porcentaje indicado sobre la carga total |
| Espesor recomendado | `e = λ·ΔT / 9 W/m²`, redondeado a múltiplos de 25 mm (50–300 mm) |
| Caudal de aire | `Q / (ρ·cp·ΔT aire)` repartido entre los equipos dentro de la planta |
| Dimensionado del evaporador | automático: ventiladores = caudal del equipo / caudal típico por ventilador (tope según modelo) y medidas proporcionales al ventilador, limitadas por el cuarto; o **medidas reales** L×A×F y ventiladores ingresadas por el usuario (escala 1:1) |
| Alcance (throw) | heurística por tipo de difusor y velocidad (estimación, no dato de fabricante) |
| Capacidad útil | 160 kg/m³ de volumen |

### Limitaciones (cálculo orientativo)

- El dimensionado del evaporador es una **estimación geométrica**: toma caudales típicos por ventilador y proporciones de fabricantes comerciales; no sustituye el catálogo ni la selección del fabricante.
- No modela respiración de frutas/verduras, apertura de puertas, radiación solar ni ganancias por suelo/cielo raso.
- La infiltración usa 0.5 renovaciones/hora fijas; ajústalo en tu caso real.
- El alcance del difusor es una aproximación: usa la ficha técnica del fabricante.
- **Verifica con software especializado (CoolPack, Bitzer, Danfoss) y la normativa local antes de comprar equipos.**

## 🌬️ Simulación de flujo de aire

Simulación 2D en planta a escala real (metros), pensada para comparar escenarios y entender el reparto de aire:

- **Malla**: se genera una grilla adaptativa sobre el polígono de la planta (~68 celdas en el eje mayor, celda de ~0,10 m en un cuarto de 7 × 3 m). Cada celda guarda temperatura, velocidad, calor de la fuente y peso de chorro frío.
- **Campo de velocidad**: giro horario generado por los ventiladores (perfil más lento en el ojo y en las esquinas, refuerzo Coanda cerca de paredes y techo), chorro de descarga frontal por equipo (alcance según ángulo, velocidad y obstrucción por pallets), difusión radial para toberas y equipos de piso, y zonas de succión en la parte trasera de cada evaporador.
- **Modelo térmico**: advección/difusión de temperatura en la grilla, inyección de frío a lo largo del chorro, recirculación por el serpentín (eficacia según velocidad de ventilador, ángulo de descarga, Coanda y pallets), fuentes de calor repartidas por área (paredes, pallets y puerta abierta) y puerta con infiltración concentrada en el umbral o frenada por la cortina de aire.
- **Carga y altura**: el usuario elige el tipo de unidad estándar y la cantidad apilada; cada unidad tiene su huella real y su altura (pallet EUR 1,20 × 0,80 m y 1,05 m por pallet; cesta 600×400×180 → 0,18 m; cesta 400×300×150 → 0,15 m; caja 600×400×300 → 0,30 m). La altura de carga es `cantidad × altura_unidad` (limitada a H, con aviso si la supera). Umbral de obstrucción `obstr = clamp((pct − 0,25) / (0,82 − 0,25), 0, 1)` con `pct = altura_carga / H`:
  - **Carga que tapa el techo** (≥ 82 % de H): corta el chorro frío en el primer bloque, anula el refuerzo Coanda, reduce la eficacia de recirculación al 88 %, aporta más calor de producto y vuelve muertas las celdas de carga.
  - **Carga parcial** (< 82 % de H): el chorro y el Coanda siguen barriendo por encima; la carga aporta menos calor y las celdas de carga solo cuentan como zonas muertas de forma fraccional (según `obstr`, sobre todo si la disposición es bloqueada).
  - **Bloques en planta**: se genera una retícula con la huella real (probando ambas orientaciones y alineaciones) que evita paredes, equipos, franjas de descarga y puertas; en modo *bloqueados* los pasillos son estrechos (~0,04–0,10 m) y en *espaciados* holgados (≥ 0,45 m), independientemente de la altura de la pila. El número de bloques lo decide el espacio libre real del cuarto (p. ej. 5 pallets bloqueados o 2 espaciados en el trapecio de 7,1 × 3,3 m).
  - Al cambiar de tipo se propone automáticamente la cantidad estándar que llena la altura libre.
- **Métricas**:
  - *Temperatura media*: `Tsup + media_normalizada × (Text − Tsup)`, con `Tsup = Tint − máx(2, ΔTaire)` y `Text` exterior.
  - *Uniformidad*: 100 % menos la dispersión relativa de temperatura (100 % = reparto perfecto).
  - *Cortocircuito*: aire frío que retorna a la succión sin recorrer el cuarto (crece con ángulo > 8–10° y con la descarga cerca de pared).
  - *Zonas muertas*: celdas lentas, tapadas por la carga apilada (total o parcialmente según la altura) o demasiado tibias.
- **Visualización del color y del flujo** (el panel derecho incluye la escala con marcas de impulsión, interior y exterior):
  - *Escala térmica*: `t = (T − Tsup) / (Text − Tsup)` se reparte en azul noche (0, lo más frío) → azul → azul claro (0,62, menos frío) → naranja (0,84) → naranja intenso (1, exterior). La barra de la leyenda usa los mismos puntos de color.
  - *Impulsión*: penacho con gradiente desde azul noche en la boca del evaporador hasta azul claro transparente al final del alcance, con un núcleo más frío, pulsos de aire que avanzan por el chorro y flechas de dirección; si la carga tapa el techo, el penacho se corta en el primer bloque igual que el chorro del modelo.
  - *Succión*: halo cálido y filetes naranjas animados que convergen en espiral hacia la boca de retorno (más intensos al acercarse); la cara de retorno del equipo se marca con una línea naranja discontinua (en biflujo, los laterales).
  - *Líneas de corriente, flechas del campo vectorial y partículas*: toman el color de la temperatura del aire que atraviesan (azul frío → azul claro → naranja cálido), así que se ve el aire salir frío del evaporador, templarse por el recinto y volver cálido a la succión. La puerta abierta y su penacho de infiltración se dibujan en naranja.
  - El mapa térmico se puede apagar con la capa *Mapa térmico* para ver los chorros azules, la succión naranja y las partículas sobre fondo oscuro.

**Resultados esperados de referencia** (trapecio 7,1 × 3,3 m, H 2,10 m, 2 equipos, Tint 2 °C / Text 30 °C):

| Escenario | T media | Uniformidad | Cortocircuito | Zonas muertas |
|---|---|---|---|---|
| Por defecto: pallet ×2 (2,10 m = 100 % H, tapa), bloqueados, puerta abierta sin cortina, 100 %, 10° | ≈ 8,4 °C (Tint + 6,4 °C) | 62 % | medio (25 %) | severas (63 %) |
| Optimizado: pallet ×1 (1,05 m = 50 % H, paso libre), espaciados, cortina activa, 145 %, −5° | ≈ 1,8 °C | 88 % | bajo (0 %) | mínimas (21 %) |
| Optimizado con cesta 600×400 ×6 (1,08 m = 51 % H) | ≈ 1,4 °C | 87 % | bajo (0 %) | mínimas (18 %) |
| Mismo óptimo pero pallet ×2 (2,10 m, tapa el techo) | ≈ 2,7 °C | 86 % | bajo (7 %) | moderadas (36 %) |
| Carga baja en bloqueados: pallet ×1 (1,05 m), puerta abierta sin cortina, 100 %, 10° | ≈ 6,9 °C | 61 % | bajo-medio (19 %) | severas (58 %) |

> Es un **modelo orientativo de ingeniería simplificada** (sin CFD 3D, sin humedad ni cargas latentes): sirve para comparar configuraciones y justificar buenas prácticas, no sustituye una simulación CFD ni el diseño del fabricante.

## 🗂️ Estructura

```
index.html          Estructura de la interfaz
styles.css          Tema y maquetación (3 columnas, responsive)
js/nucleo.js        Constantes, estado, geometría del polígono y solver de distancias
js/difusores.js     Modelos de evaporadores: dimensionado a escala, ubicación y mallas 3D
js/minimapa.js      Editor de planta sobre canvas (dibujo, cotas, arrastrar/agregar/quitar)
js/escena3d.js      Visor Three.js (cuarto, puertas, difusores, etiquetas, partículas)
js/calculo.js       Carga térmica, difusores y pintado de resultados
js/flujo.js         Simulación de flujo de aire y mapa térmico en planta
js/main.js          Lectura de inputs, lista de lados, puertas y eventos
```
