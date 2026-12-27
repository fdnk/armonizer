# Prueba nativa para Android

App mínima para comparar la demora del sonido nativo con la del navegador en el mismo teléfono. No es la versión final.

- La interfaz es web (`prototipo-audio/hibrido.html`) y corre dentro de un WebView, sin permiso de Internet.
- El motor nativo (`app/src/main/cpp/motor.cpp`) usa Oboe 1.11.2 para la salida y TinySoundFont para leer los bancos SF2. Se eligió TinySoundFont porque es un solo archivo con licencia MIT. No tiene reverberación, coro ni moduladores.
- El APK se compila en GitHub Actions, sin Android Studio. Se publica solo si, en un emulador, la app abre y los cuatro instrumentos emiten señal.
- La clave de firma es de depuración y vive en la caché de GitHub. Si se pierde, hay que desinstalar la app antes de instalar una versión nueva.

Descarga: https://github.com/fdnk/armonizer/releases/tag/apk-prueba
