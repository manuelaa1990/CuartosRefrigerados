# 🧊 Calculadora 3D de Cuartos Refrigerados

App web interactiva con **visualización 3D en tiempo real** usando Three.js.
Calcula carga térmica, espesor de aislamiento y dimensionamiento básico.

## ✨ Características

- **Cuadro 3D dinámico** que se redimensiona al cambiar medidas
- Rotación orbital con mouse (drag) y zoom (rueda)
- Auto-rotación (tecla **R** para activar/desactivar)
- Etiquetas de dimensiones en vivo (L, A, H)
- Cálculo instantáneo al cambiar cualquier parámetro
- Resultados en **W, kW, BTU/h, TR, kcal/h**
- Puerta y evaporador representados en el modelo
- Partículas de "frío" para efecto visual

## 🚀 Uso

1. Clona el repo o descarga los archivos.
2. Abre `index.html` en un navegador moderno.
3. Cambia las medidas y observa el cuadro 3D en vivo.

### Publicar en GitHub Pages

```bash
git init
git add .
git commit -m "Calculadora 3D cuartos refrigerados"
git branch -M main
git remote add origin https://github.com/tuusuario/cuartos-refrigerados-3d.git
git push -u origin main
