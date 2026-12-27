# Decisiones de la primera versión

**Transposición.** Los nombres de las notas tienen lugar fijo: Do siempre está arriba. Lo que gira es la figura de la escala, con sus grados y acordes. Así la posición indica siempre la misma nota, y se ve que al transponer la figura no cambia de forma. Elegir otra tonalidad redibuja la figura sin girarla y pone el contador en 0. Si hay un acorde sonando al girar, se muda con la figura.

**Registro.** La melodía sube desde la tónica en el sentido de las agujas del reloj; la tónica cae entre La3 y Sol♯4. Los acordes suenan en posición fundamental, con el bajo entre Do3 y Si3.

**Nombres.** Cada escala usa las siete letras. Entre escrituras equivalentes se elige la de menos alteraciones. Cuando suena un acorde, sus notas se escriben según el acorde.

**Acordes cromáticos.** Las cinco fundamentales ajenas a la escala ofrecen un acorde mayor, dibujado con línea punteada.

**Mantener.** El acorde queda sonando hasta tocarlo otra vez, para poder tocar la melodía con una sola mano o con el mouse. Se puede desactivar.

**Sonido.** `Motor` es una interfaz con dos versiones: Oboe con TinySoundFont dentro de la app Android y SpessaSynth en el navegador. El motivo está en `prototipo-audio/RESULTADOS.md`. El banco GeneralUser GS es provisorio.

**Base (grabación y reproducción).** Se graban acordes, no audio: distancia a la tónica, calidad, inicio, duración e intensidad. Por eso una base suena en cualquier tonalidad y acompaña el giro. El tiempo corre desde el primer acorde y la vuelta se cierra al tocar Terminar. La base tiene canal e instrumento propios. `Reproductor` agenda cada cambio contra el inicio de la vuelta, así una demora de la interfaz no se acumula. Tempo, metrónomo y cuantización quedan para después.

**Guardado.** Preferencias y bases usan `localStorage`: son pocos datos y no justifican IndexedDB. Los sonidos los guarda el Service Worker.

**Girar.** Además de los botones, se puede arrastrar el centro del polígono. Mientras se graba, la tonalidad queda fija.

**Identidad.** Cobalto pleno, blanco para la escala, amarillo para la fundamental, coral para la tercera y menta para la quinta. Cada papel lleva además una marca (F, 3ª, 5ª) y un borde propio, para no depender del color. Tipografía Gabarito, incluida en la app.
