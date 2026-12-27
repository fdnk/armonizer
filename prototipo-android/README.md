# Armonizer para Android

La interfaz web de `app/` dentro de un WebView, con sonido nativo. No usa permiso de Internet.

- El motor (`app/src/main/cpp/motor.cpp`) usa Oboe 1.11.2 para la salida y TinySoundFont para leer los bancos SF2. No tiene reverberación, coro ni moduladores.
- La ganancia de cada instrumento está en `niveles.h`; `pruebas/niveles.cpp` controla que suenen parejos.
- El APK se compila en GitHub Actions, sin Android Studio. Se publica solo si pasan las pruebas de la interfaz y, en un emulador, los cuatro instrumentos emiten señal, no quedan voces colgadas y la app abre sin errores.
- `prototipo-audio/hibrido.html` sigue incluida como prueba de sonido: se abre con el extra `autoprueba`.
- La clave de firma es de depuración y vive en la caché de GitHub. Si se pierde, hay que desinstalar la app antes de instalar una versión nueva.

Descarga: https://github.com/fdnk/armonizer/releases/download/android/armonizer.apk
