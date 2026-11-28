# Mi Finca · Gestión agrícola

PWA (web instalable en Android) para llevar la gestión de una parcela agrícola privada en Canarias.

## Funciones
- **Parcela del Catastro**: escribe la referencia catastral (14 o 20 caracteres) y la app consulta los servicios públicos del Catastro:
  - `Consulta_DNPRC` (superficie, situación, uso, cultivos declarados)
  - `Consulta_CPMRC` (coordenadas del centro)
  - WFS INSPIRE Cadastral Parcels (`GetParcel`, contorno)
  Muestra los m² (y ha / fanegadas) y dibuja el contorno sobre la ortofoto PNOA del IGN (también ortofoto GRAFCAN, OpenStreetMap y capa del Catastro). Varias parcelas.
  Los servicios del Catastro envían `Access-Control-Allow-Origin: *`, así que no hace falta proxy ni servidor.
- **Punto de referencia GPS** (alta precisión, espera la mejor lectura hasta 20 s y muestra la precisión en metros) como origen de la finca.
- **Plantas** en la posición GPS actual (o manteniendo pulsado en el mapa): nombre, variedad, fecha/hora de plantación, altura, notas y foto. Distancia y rumbo desde el punto de referencia y aviso si queda fuera del contorno.
- **Ficha de la planta**: fecha de plantación, **fase lunar** de ese momento (nombre, % iluminada, creciente/menguante, días de luna; calculada sin conexión con SunCalc), edad, tamaño actual, editar, mover, borrar.
- **Fotos por planta**: por defecto se abre la **cámara del teléfono** (autofoco nativo, más nítida). También hay cámara en la app (foto a máxima resolución con `ImageCapture.takePhoto`, autofoco continuo, toque para enfocar y linterna) y galería. Cada foto se guarda reducida (plantas ~2000 px, facturas ~2400 px, JPEG de alta calidad) con su fecha y el tamaño de ese momento. La ficha muestra la foto actual, la evolución en fotos y el historial de tamaños.
- **Facturas y gastos** (pestaña 🧾): foto del ticket/factura (cámara del teléfono, cámara en la app o galería) o entrada manual. OCR en el propio móvil con Tesseract.js (español, alojado en `vendor/ocr/`, funciona sin conexión tras la primera vez) que propone importe total, fecha, tienda y categoría para que lo revises. Categorías ampliables (Material y herramientas, Plantas, Otros…), enlace opcional a una planta, totales por categoría filtrables por año, mes y parcela, ficha con foto completa, editar/borrar y exportación CSV (`;`, coma decimal, para Excel).
- **Sin conexión**: service worker con la app en caché y teselas del mapa ya vistas.
- **Copia de seguridad**: exportar/importar JSON con todo, fotos incluidas.

Datos guardados solo en el dispositivo (IndexedDB `gestion-agricola`).

Referencia de prueba: `38026A00100001` (Polígono 1 Parcela 1, El Ancón, La Orotava · 178.188 m²). También se puede abrir con `?rc=38026A00100001`.

## Estructura
Sitio estático sin compilación: `index.html`, `app.css`, `js/` (db, geo, moon, catastro, photos, app), `vendor/` (Leaflet 1.9.4, SunCalc 1.9.0, Tesseract.js 5.1.1 + datos `spa`), `sw.js`, `manifest.json`.
Para añadir módulos (riego, tratamientos, cosechas) basta con crear nuevos stores en `js/db.js` subiendo `DB_VERSION`.

## Publicar una versión nueva
Sube `APP_VERSION` en `js/app.js` y `VERSION` en `sw.js`, haz commit y push a `main` (GitHub Pages).

## Desarrollo local
`python3 -m http.server 8000` y abre http://localhost:8000 (la cámara y el GPS exigen HTTPS o localhost).


## Variedades (v1.3.0)

- Pestaña **Plantas → 🌿 Variedades**: catálogo de especies (frutal, hortaliza/verdura, ornamental, aromática) con varias variedades cada una.
- Rasgos por variedad: color de piel/carne, forma, ciclo (días hasta cosecha), época de siembra y cosecha, uso, resistencia a plagas, producción, sabor, origen/proveedor (con factura enlazada), notas y foto de referencia.
- **Comparar** variedades de una misma especie lado a lado, con las diferencias resaltadas.
- Al añadir una planta eliges especie + variedad (texto libre; si no existe, se crea). Plantaciones de **fila/bancal** con nº de plantas y superficie.
- Las plantas existentes se migran solas al catálogo. Botón para añadir variedades de ejemplo (orientativas, edítalas).
- Entra en la copia de seguridad (JSON). Base de datos IndexedDB v3.

## v1.3.1

- OCR: más intentos antes de conformarse, recorte del ticket en capturas de la pantalla de la app, mejor fecha y proveedor en tickets difíciles.
- En el formulario de variedad: pega o escribe una descripción (o dicta con el teclado del teléfono) y pulsa **Rellenar campos**. La app lee el texto en el teléfono (sin servicios de pago) y rellena color, ciclo, épocas, uso, etc. Los campos nuevos se marcan en verde para que los revises. No sustituye datos que ya tenías si no se lo pides.
