# H!Play

App para ver películas y series en el celular y en la TV. La información viene de TMDB y para ver se usa MovieMaster, UnLimPlay o VidSrc.

## Descargar

Los APK están en [Releases](https://github.com/Medina0121/hplay/releases). Hay dos:

- **HPlay-phone.apk**: para el celular.
- **HPlay-tv.apk**: para TV box con Android TV.

Son builds release firmados, así que no están en Play Store y se instalan por sideload. En el celular basta abrir el APK; en la TV se pasa por USB o con `adb install`. Si el sistema pide permiso para instalar apps de origen desconocido, hay que aceptarlo.

La primera vez hay que poner la llave de TMDB en Ajustes.

## Desarrollo

```bash
npm install
npx expo start
```

Se escanea el QR con Expo Go (SDK 58). En la TV Expo Go no sirve, ahí hace falta un development build.

## Actualizaciones por aire (EAS Update)

La app lleva `expo-updates` y la configuración en `app.json` (`runtimeVersion` con política `appVersion` y `updates.url`), pero **todavía no está vinculada con Expo**: la URL es un marcador (`https://u.expo.dev/REEMPLAZAR-CON-PROJECT-ID`). Sin ese paso, las actualizaciones por aire **NO funcionan** y la app sigue avisando solo cuando hay un APK nuevo en GitHub.

Para activarla, el usuario debe hacer estos pasos (no están hechos):

1. Crear una cuenta en [expo.dev](https://expo.dev).
2. `npx eas-cli@latest login`
3. `npx eas-cli@latest update:configure` — esto genera el projectId real y lo pone en `app.json` (además hay que poner esa misma URL en `src/services/ota.ts`, constante `OTA_UPDATES_URL`).
4. Compilar un APK nuevo con ese projectId (el APK tiene que llevar la URL real; un APK viejo sin ella no recibe actualizaciones por aire).
5. `npx eas-cli@latest update --branch production --message "v1.4.0"` para publicar la actualización.

A partir de ahí, al arrancar la app comprueba si hay una actualización por aire y ofrece "Descargar y reiniciar". En Ajustes se ve la línea "Actualizaciones por aire: pendiente de vincular con Expo" mientras la URL siga siendo el marcador.

## Novedades v1.4.0

- Cine libre: fila en Inicio con clásicos de dominio público de Archive.org y botón «Cine libre · Mejor opción» en la ficha cuando ese título está disponible; se reproduce con el reproductor nativo (mp4 directo). Honesto: es cine clásico, no estrenos, y hay poco en español.
- Perfiles por persona: cada quien con su Historial, Mi Lista, servicio e idioma. Los datos actuales pasan al perfil «Principal». Selector en Inicio y gestión en Ajustes.
- Recomendaciones «Porque viste…» en Inicio, basadas en los últimos títulos vistos; sin historial, tendencias.
- Botón «No funciona» en el reproductor: marca el servidor fallido para ese título por 7 días y el modo Auto lo salta.
- Tráilers: en TV el héroe reproduce el tráiler silenciado del título enfocado, estilo Netflix; también hay botón «Ver tráiler» en la ficha. Con modo bajo datos no hay autoplay de tráiler.
- Modo niños con PIN: el perfil niño solo ve animación y familia; salir a un perfil adulto o reproducir algo no familiar exige el PIN de 4 dígitos de Ajustes (una puerta, no un secreto).
- «Qué vemos esta noche»: propone 3–5 opciones de Mi Lista y parecidos, con «Elegir al azar» y «Otra opción».
- Próximos estrenos: fila con el siguiente episodio de las series que sigues, revisada al abrir la app.
- Calidad y subtítulos por título: se recuerda el idioma (y SUB) de cada título.
- Modo bajo datos: pósters pequeños y sin autoplay de tráilers.
- Descubrimiento: en Buscar, filtros por año, rating y género, orden, «Me siento con suerte» y búsqueda por persona.
- Respaldo: exportar e importar Mi Lista, Historial, ajustes y perfiles en JSON desde Ajustes.
- Actualizaciones por aire (EAS Update): la app ya lleva expo-updates, pero falta vincularla con la cuenta de Expo (ver sección arriba).
- Reproductor nativo híbrido: investigado y NO implementado para MovieMaster/UnLimPlay/VidSrc — ninguno expone un stream directo documentado; sus enlaces internos caducan y van atados a la conexión. El reproductor nativo solo se usa en Cine libre, donde el mp4 es directo y legal.

## Novedades v1.3.0

- Reproductor de TV sin interfaz duplicada: el embed de MovieMaster ahora carga con `skin=minimal` (solo video y botón central, sin su portada), y los controles de H!Play se auto-ocultan a los 5 s sin tocar el control. Cualquier tecla los vuelve a mostrar, con el foco en Recargar; Atrás con el menú oculto lo muestra primero.
- Modo Auto de servidores: la app recuerda el último servidor que funcionó por título y, si uno no arranca en 15 s, cambia sola al siguiente y avisa. Lista manual Servidor 1 · MovieMaster, Servidor 2 · UnLimPlay, Servidor 3 · VidSrc, con toggle Auto sí/no.
- Botón «Abrir fuera de la app» eliminado: el contenido se ve solo dentro de H!Play.
- «Continuar viendo» muestra desde qué minuto ibas. Honesto: ningún servicio documenta cómo saltar a ese minuto por URL, así que el reproductor empieza desde el inicio y lo dice en pantalla.

## Novedades v1.2.0

- Foco visible en toda la TV (borde cian): ficha, servicio, idioma, temporadas, episodios y reproductor.
- Reproductor de TV a pantalla completa real: el video ocupa el 100%, los controles flotan encima.
- Márgenes seguros de TV (overscan): el texto ya no toca las paredes.
- Carrusel arreglado: ya no sale vacío cuando un título no tiene backdrop.
- Tercer servicio, VidSrc.
- Menos lag: el WebView ya no se re-renderiza con cada segundo de progreso.

## Stack

React Native + Expo SDK 58. El soporte de TV va con react-native-tvos, el mismo código para el celular y la TV.
