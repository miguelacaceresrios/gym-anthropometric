# gym-anthropometric

App web para responder una pregunta: **¿este cambio en mi cuerpo es real o es error de medición?**

## Uso

```sh
npm install
npm run dev      # abre la dirección que aparece en la terminal
npm test
npm run build
```

Los datos se guardan solo en el navegador. Exporta un respaldo de vez en cuando: borrar los datos del navegador también borra las evaluaciones.

«Evolución» muestra cada medida en el tiempo. La banda es el margen de error alrededor de la primera evaluación: un punto relleno, fuera de ella, es un cambio real.

Para obtener una hoja en papel o PDF, usa «Imprimir comparación» o el botón «Imprimir» de una evaluación del historial.

## Cómo decide

- Cada medida se toma dos veces. Si difieren más del 1 % (5 % en pliegues), se pide una tercera.
- El resultado es la media de dos tomas o la mediana de tres.
- El error técnico (`TEM² = Σd² / 2n`) combina tus tomas con un error de referencia que pesa como 10 pares.
- Un cambio es «real» si supera `1,96 × √(TEM² + 2 × variación diaria²)`.

## Limitaciones

- Los errores de referencia y la variación diaria (en [src/measures.ts](src/measures.ts)) son **supuestos del proyecto**, no valores normativos.
- Las tomas del mismo día no reflejan toda la variación entre días. Solo peso y cintura incluyen un ajuste por ello.
- Al comparar muchas medidas a la vez, alguna puede superar el margen por azar.
- No distingue músculo de grasa ni sustituye una valoración profesional.
