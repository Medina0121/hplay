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
