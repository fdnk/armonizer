# Armonizer

Instrumento didáctico para experimentar con melodía, armonía y tonalidad alrededor de un polígono de doce notas.

- **Web (PC y otros):** https://fdnk.github.io/armonizer/
- **Android, con sonido nativo:** https://github.com/fdnk/armonizer/releases/tag/android

| Carpeta | Contenido |
|---|---|
| `app/` | La aplicación: modelo musical (`src/core`), sonido (`src/audio`) e interfaz (`src/ui`). Decisiones en `app/DECISIONES.md` |
| `prototipo-android/` | App Android: muestra la misma interfaz y toca con Oboe |
| `prototipo-audio/` | Prototipo y mediciones de audio (`RESULTADOS.md`) |

```
cd app
npm install
npm run dev      # desarrollo
npm test         # modelo musical e intérprete
npm run build && node pruebas/interfaz.mjs   # interfaz en Chrome
```
