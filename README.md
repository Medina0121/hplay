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

## Novedades v1.2.0

- Foco visible en toda la TV (borde cian): ficha, servicio, idioma, temporadas, episodios y reproductor.
- Reproductor de TV a pantalla completa real: el video ocupa el 100%, los controles flotan encima.
- Márgenes seguros de TV (overscan): el texto ya no toca las paredes.
- Carrusel arreglado: ya no sale vacío cuando un título no tiene backdrop.
- Tercer servicio, VidSrc, y botón «Abrir fuera de la app» cuando el WebView va lento o se traba.
- Menos lag: el WebView ya no se re-renderiza con cada segundo de progreso.

## Stack

React Native + Expo SDK 58. El soporte de TV va con react-native-tvos, el mismo código para el celular y la TV.
