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
  - Mapa térmico animado, partículas de aire, líneas de corriente, flechas de flujo, etiquetas de cotas y pallets/carga a escala.
  - **Escenario editable**: carga *Bloqueados / Espaciados*, puerta *Abierta / Cerrada*, cortina de aire *Activa / Inactiva*, velocidad del ventilador (baja/media/alta) y ángulo de descarga (0–35°).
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
- **Carga**: bloques de pallets a escala colocados automáticamente según el modo (bloqueados hasta el techo con pasillos estrechos, o espaciados con pasillo central); en modo bloqueado el chorro se corta en el primer pallet.
- **Métricas**:
  - *Temperatura media*: `Tsup + media_normalizada × (Text − Tsup)`, con `Tsup = Tint − máx(2, ΔTaire)` y `Text` exterior.
  - *Uniformidad*: 100 % menos la dispersión relativa de temperatura (100 % = reparto perfecto).
  - *Cortocircuito*: aire frío que retorna a la succión sin recorrer el cuarto (crece con ángulo > 8–10° y con la descarga cerca de pared).
  - *Zonas muertas*: celdas lentas, tapadas por la carga apilada o demasiado tibias.

**Resultados esperados de referencia** (trapecio 7,1 × 3,3 m, 2 equipos, Tint 2 °C / Text 30 °C):

| Escenario | T media | Uniformidad | Cortocircuito | Zonas muertas |
|---|---|---|---|---|
| Por defecto: bloqueados, puerta abierta sin cortina, 100 %, 10° | Tint + 3…6 °C | 55–75 % | medio–alto | moderadas–severas |
| Optimizado: espaciados, cortina activa, 145 %, −5° | Tint + 0,5…2 °C | ≥ 82 % | bajo | mínimas |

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
