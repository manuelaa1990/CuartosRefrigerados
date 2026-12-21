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
  - Cada equipo se dimensiona solo según el **caudal de aire requerido** (nº de ventiladores y tamaño físico L×A×F) y el **tamaño del cuarto** (se reduce si no cabe). El nº de equipos y sus posiciones se eligen en el panel.
  - Se ve la **huella real a escala en el minimapa** (cuerpo, ventiladores y flecha de descarga) y el **modelo 3D** en el visor (carcasa, serpentín, ventiladores, bandeja, suspensión, drenaje y conexiones).
  - El evaporador de piso es único y va centrado; los de pared se apoyan automáticamente en la pared más cercana mirando al interior.
  - Los que quedan fuera de la planta se marcan y **no** se cuentan en el cálculo.
- **Cálculo instantáneo** al cambiar cualquier parámetro.
- Resultados en **W, kW, BTU/h, TR y kcal/h**, con avisos de velocidad, alcance y espesor.

## 🚀 Uso

1. Clona el repo o descarga los archivos.
2. Abre `index.html` en un navegador moderno (requiere internet: Three.js se carga desde CDN).
3. Dibuja la planta y escribe las medidas reales de cada pared.
4. Ajusta condiciones térmicas, aislamiento y producto: los resultados se recalculan solos.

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
| Dimensionado del evaporador | ventiladores = caudal del equipo / caudal típico por ventilador (tope según modelo); medidas proporcionales al diámetro del ventilador y limitadas por el cuarto |
| Alcance (throw) | heurística por tipo de difusor y velocidad (estimación, no dato de fabricante) |
| Capacidad útil | 160 kg/m³ de volumen |

### Limitaciones (cálculo orientativo)

- El dimensionado del evaporador es una **estimación geométrica**: toma caudales típicos por ventilador y proporciones de fabricantes comerciales; no sustituye el catálogo ni la selección del fabricante.
- No modela respiración de frutas/verduras, apertura de puertas, radiación solar ni ganancias por suelo/cielo raso.
- La infiltración usa 0.5 renovaciones/hora fijas; ajústalo en tu caso real.
- El alcance del difusor es una aproximación: usa la ficha técnica del fabricante.
- **Verifica con software especializado (CoolPack, Bitzer, Danfoss) y la normativa local antes de comprar equipos.**

## 🗂️ Estructura

```
index.html          Estructura de la interfaz
styles.css          Tema y maquetación (3 columnas, responsive)
js/nucleo.js        Constantes, estado, geometría del polígono y solver de distancias
js/difusores.js     Modelos de evaporadores: dimensionado a escala, ubicación y mallas 3D
js/minimapa.js      Editor de planta sobre canvas (dibujo, cotas, arrastrar/agregar/quitar)
js/escena3d.js      Visor Three.js (cuarto, puertas, difusores, etiquetas, partículas)
js/calculo.js       Carga térmica, difusores y pintado de resultados
js/main.js          Lectura de inputs, lista de lados, puertas y eventos
```
