# Control de Compras — versión web (GitHub Pages)

Esta es la misma app de Control de Compras que funciona en Google Apps Script, publicada
como página web en GitHub Pages. **Los datos siguen en tu Google Sheets**: la página
solo los pide y los muestra a través de una API (`Api.gs`).

```
 Tu navegador ──► GitHub Pages (esta carpeta: HTML, CSS y JavaScript)
                        │  fetch  { token, función, datos }
                        ▼
                 Apps Script (Api.gs → mismas funciones de siempre)
                        │
                        ▼
                 Google Sheets + Drive + Gmail
```

## Qué hay en cada archivo

| Archivo | Para qué sirve | Viene de (Apps Script) |
|---|---|---|
| `index.html` | La estructura de la página: menú, secciones y ventanas | `Index.html` |
| `css/styles.css` | Colores, tamaños y diseño general | `Styles.html` |
| `css/oc.css` | Diseño de Importar OC, Cotizaciones y Entrega Mensual | `StylesOC.html` |
| `css/conexion.css` | Diseño de la pantalla "Conectar" | *(nuevo)* |
| `js/api.js` | Conecta la página con tu Apps Script (reemplaza `google.script.run`) | *(nuevo)* |
| `js/app.js` | La lógica de la app (compras, historial, precios, PDF…) | `Scripts.html` |
| `js/oc.js` | Importador de Excel, cotizaciones y entrega mensual | `ScriptsOC.html` |
| `.nojekyll` | Le indica a GitHub que publique los archivos tal cual | *(nuevo)* |

## Puesta en marcha

### 1. Apps Script: crear la API
1. En tu proyecto de Apps Script crea el archivo **Api.gs** y reemplaza **Code.gs** (versión 6.0).
2. Guarda. En la planilla recarga la página y usa **Control de Compras → Versión web (GitHub) → Mostrar token**.
   Copia el token (es tu clave secreta).
3. **Implementar → Nueva implementación** → tipo **Aplicación web**:
   - Descripción: `API web`
   - Ejecutar como: **Yo**
   - Quién tiene acceso: **Cualquier usuario**
4. Implementa, autoriza si lo pide y copia la **URL** (termina en `/exec`).

> Es una implementación **nueva**, distinta de la que ya usas. Tu app de siempre sigue igual.
> La URL nueva no muestra la app a otras personas (aparece "Acceso restringido") y la API
> no responde nada sin el token.

### 2. GitHub: publicar la página
1. Crea una cuenta en [github.com](https://github.com) (si no tienes).
2. **New repository** → nombre `control-compras` → **Public** → *Create repository*.
3. En el repositorio: **Add file → Upload files** y arrastra **todo el contenido** de esta carpeta
   (incluidas las carpetas `css` y `js`). Abajo presiona **Commit changes**.
4. **Settings → Pages** → *Build and deployment* → Source: **Deploy from a branch** →
   Branch: **main** / **(root)** → **Save**.
5. Espera 1–2 minutos. Tu página quedará en `https://TU-USUARIO.github.io/control-compras/`.

### 3. Conectar
Abre tu página, pega la **URL** y el **token**, y presiona **Conectar**.
Quedan guardados solo en ese navegador (para otro computador o el celular, se conecta una vez más).

## Cómo hacer cambios (para ir aprendiendo)

- **Diseño y pantallas** (HTML, CSS, JavaScript): se editan en GitHub.
  - Rápido: abre el archivo y presiona el lápiz ✏️ → *Commit changes*.
  - Más cómodo: en la página del repositorio presiona la tecla **`.`** (punto) y se abre un editor
    tipo VS Code en el navegador.
  - Cada cambio se publica solo en 1–2 minutos (pestaña **Actions** para ver el avance).
- **Lógica del servidor y datos** (`*.gs`): se editan en Apps Script. Después de cambiar algo ahí,
  actualiza **las dos** implementaciones: *Implementar → Administrar implementaciones* → lápiz →
  *Nueva versión*.

## Seguridad

- El repositorio es público: **nunca subas el token**, claves de IA ni datos personales.
  El código no los contiene; viven en las Propiedades del script de Apps Script.
- Si crees que alguien conoce tu token: **Versión web (GitHub) → Crear token nuevo** y vuelve a conectar.
- Para dejar de usar la versión web: archiva la implementación "API web" en Apps Script.
