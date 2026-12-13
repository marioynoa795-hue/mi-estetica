# App de Fidelización para Centro de Estética

## Estructura de carpetas que debes crear
Crea una carpeta llamada `app-estetica` en tu ordenador y coloca los archivos así:

- `app-estetica/package.json`
- `app-estetica/server.js`
- `app-estetica/public/index.html` *(Nota: crea una subcarpeta llamada `public` y mete dentro `index.html` y `manifest.json`)*
- `app-estetica/public/manifest.json`

## Paso 1: Pon tu enlace de reseñas de Google
1. Abre `index.html` con el Bloc de notas o cualquier editor.
2. Busca la línea: `const URL_RESENA_GOOGLE = "https://search.google.com/local/writereview?placeid=TU_PLACE_ID";`
3. Sustituye esa dirección por el enlace directo de reseñas de tu perfil de Google Business.
4. En `server.js`, cambia `'1234'` en `const PIN_ADMIN = process.env.PIN_ADMIN || '1234';` por el código secreto que usarán tus empleadas para sellar tarjetas.

## Paso 2: Súbelo gratis a Internet (Render.com)
1. Crea una cuenta gratuita en **GitHub.com** y sube la carpeta `app-estetica`.
2. Crea una cuenta gratuita en **Render.com**, pulsa **New + -> Web Service** y conecta tu repositorio de GitHub.
3. En **Start Command** escribe: `npm start` y pulsa **Deploy**.
4. Render te dará una dirección web gratuita (ejemplo: `https://mi-estetica.onrender.com`).

## Paso 3: Crea el Código QR
1. Entra en cualquier generador de QR gratuito (como `qr-code-generator.com`).
2. Pega la dirección web que te dio Render.
3. Descarga el QR, imprímelo y colócalo en el mostrador de tu centro.
