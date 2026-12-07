# Job Hunter · Postulación asistida

Extensión de Chrome que completa formularios de postulación con tu perfil de Job Hunter. No envía nada: completa, marca lo que falta y vos revisás y apretás "Enviar".

## Instalación

1. Aplicá la migración `supabase/migrations/021_application_autofill.sql`.
2. En la app, entrá a **Perfil → Mi Cuenta** y completá "Datos para postular". Subí tu CV en PDF en **Mi CV**.
3. En Chrome abrí `chrome://extensions`, activá **Modo de desarrollador**, elegí **Cargar descomprimida** y seleccioná esta carpeta (`extension/`).
4. Si la app no corre en `http://localhost:3000`, abrí la extensión → **Ajustes**, pegá la URL (por ejemplo la de Vercel) y aceptá el permiso.

La extensión usa tu sesión de Job Hunter en ese mismo Chrome: tenés que estar logueado en la app.

## Uso

1. Abrí el formulario de postulación (Greenhouse, Lever, Ashby, Workable u otro).
2. Clic en la extensión → **Completar este formulario**.
   - Borde verde: campo completado con tu perfil.
   - Borde naranja: campo obligatorio que no supo completar.
   - Adjunta tu CV en PDF si el formulario lo pide.
3. Si hay preguntas abiertas y tenés una key de IA en **Perfil → Tokens**, **Redactar respuestas con IA** escribe borradores (borde violeta) usando solo lo que dice tu CV. Si el CV no alcanza, deja la pregunta vacía.
4. Revisá todo, corregí y enviá vos.
5. **Registrar postulación enviada** la guarda en **Postulaciones**.

## Qué no hace

- No aprieta "Enviar" ni avanza pasos por vos.
- No pisa campos que ya tienen algo escrito.
- No toca casillas, opciones de radio ni desplegables personalizados (autorización de trabajo, encuestas demográficas): los deja para vos.
- No funciona sobre Easy Apply de LinkedIn.

## Archivos

- `manifest.json`: permisos. Acceso fijo a los portales de postulación más comunes; para el resto usa el permiso de la pestaña activa cuando hacés clic.
- `background.js`: habla con la app (`/api/extension/*`) usando tu sesión.
- `autofill.js`: reconoce los campos por su etiqueta (español e inglés) y los completa.
- `popup.html` / `popup.js`: la ventanita de la extensión.
