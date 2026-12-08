# Job Hunter · Postulación asistida

Extensión de Chrome que completa formularios de postulación con tu perfil de Job Hunter, tus preferencias y las respuestas que ya diste en otros formularios. No envía nada: completa, marca lo que falta y vos revisás y apretás "Enviar".

## Instalación

1. Aplicá las migraciones `supabase/migrations/021_application_autofill.sql` y `022_application_answers.sql`.
2. En la app:
   - **Perfil → Mi Cuenta**: completá "Datos para postular" (teléfono, ciudad, país, inglés, pretensión, disponibilidad).
   - **Perfil → Respuestas**: permiso de trabajo, modalidad, años por tecnología, motivación y, si querés, datos demográficos.
   - **Perfil → Mi CV**: subí tu CV en PDF y pegá su texto (la IA lo usa para redactar).
   - **Perfil → Tokens**: una key de IA para redactar las preguntas abiertas.
3. En Chrome abrí `chrome://extensions`, activá **Modo de desarrollador**, elegí **Cargar descomprimida** y seleccioná esta carpeta (`extension/`). Si ya estaba cargada, apretá el botón de recargar de la extensión.
4. Por defecto usa la versión productiva (`https://buscatrabajo.vercel.app`). Para usar la app local, abrí la extensión → **Ajustes** → **Local**.

La extensión usa tu sesión de Job Hunter en ese mismo Chrome: tenés que estar logueado en la app.

## Uso

1. Abrí el formulario de postulación (Greenhouse, Lever, Ashby, Workable, formularios propios de cada empresa…).
2. Clic en la extensión → **Completar este formulario**. Completa en este orden:
   - Datos de tu perfil: nombre, email, teléfono, links, país, CV adjunto (borde verde).
   - Preguntas que ya contestaste en otro formulario (borde azul).
   - Preguntas que salen de tus preferencias: visa y sponsor, mudanza, oficina, "¿cómo te enteraste?", "¿estás en alguno de estos países?", años por tecnología, % front-end, datos demográficos (borde verde).
   - El resto (motivación, "¿por qué esta empresa?", años con una tecnología que no cargaste, preguntas Sí/No técnicas) lo redacta la IA con tu CV, tus preferencias y tus respuestas anteriores (borde violeta). Si no tiene con qué contestar, lo deja vacío.
   - Borde naranja: lo tenés que completar vos (aceptaciones legales, datos que faltan en tu perfil).
3. Los desplegables con buscador de Greenhouse no se pueden elegir desde la extensión: en la ventanita aparece **Elegí vos en el desplegable** con la respuesta sugerida para cada uno.
4. Revisá todo y corregí lo que haga falta.
5. **Antes de enviar**, apretá **Guardar mis respuestas y registrar postulación**: guarda lo que contestaste (para reutilizarlo) y registra la postulación en **Postulaciones**. Las respuestas guardadas se pueden editar o borrar en **Perfil → Respuestas**.
6. Enviá vos el formulario.

## Qué no hace

- No aprieta "Enviar" ni avanza pasos por vos.
- No pisa campos que ya tienen algo escrito.
- No marca aceptaciones legales (política de privacidad, términos, SMS): las deja para vos.
- No elige opciones en desplegables con buscador (los de Greenhouse): te sugiere qué elegir.
- No funciona sobre Easy Apply de LinkedIn.

## Archivos

- `manifest.json`: permisos. Acceso fijo a la app y a los portales de postulación más comunes; para el resto usa el permiso de la pestaña activa cuando hacés clic.
- `background.js`: habla con la app (`/api/extension/*`) usando tu sesión.
- `autofill.js`: reconoce los campos y preguntas por su texto (español e inglés), los completa y junta tus respuestas para guardarlas.
- `popup.html` / `popup.js`: la ventanita de la extensión.
