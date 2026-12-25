# 🧊 Calculadora de Cuartos Refrigerados

Aplicación web para el **cálculo de carga térmica y dimensionamiento básico** de cuartos fríos.

## ✨ Funcionalidades

- Cálculo de transmisión por paredes (λ según material)
- Infiltración de aire (carga sensible + latente)
- Carga por producto (cp)
- Cargas internas: personas, iluminación, motores
- Resultados en **W, kW, BTU/h, TR, kcal/h**
- Caudal recomendado de evaporador
- Espesor de aislamiento sugerido

## 🚀 Uso

1. Clona el repo o descarga los archivos.
2. Abre `index.html` en el navegador.
3. Introduce los datos y pulsa **Calcular**.

### Publicar en GitHub Pages

1. Sube el repo a GitHub.
2. `Settings → Pages → Branch: main / root`.
3. Accede a `https://manuelaa1990.github.io/CuartosRefrigerados/`.

## 📐 Fórmulas usadas

| Concepto | Fórmula |
|----------|---------|
| Transmisión paredes | `Q = U · A · ΔT` con `U = λ/e` |
| Infiltración sensible | `Q = ṁ · cp · ΔT` |
| Infiltración latente | `Q = ṁ · Δw · h_lv` |
| Carga producto | `Q = m · cp · ΔT / t` |
| Caudal evaporador | `Q = ṁ · cp · ΔT_evap` |

## ⚠️ Aviso

Cálculo **orientativo**. No sustituye un proyecto de ingeniería. 
Verifica con software especializado (CoolPack, Bitzer, Danfoss) y normativa vigente.

## 📄 Licencia

MIT