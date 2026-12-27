#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>

/**
 * Golpes del metrónomo ubicados por muestra. La interfaz los pide con un momento del reloj del sistema;
 * acá se traduce a la posición en el audio con un reloj suavizado, porque las llamadas del sistema de audio no llegan parejas.
 * Se usa solo desde el hilo de audio. Se controla con pruebas/metronomo.cpp.
 */
class ClicsMetronomo {
public:
    explicit ClicsMetronomo(int hz) : hz_(hz) {}

    void agregar(int64_t cuandoNs, bool acento, float volumen) {
        for (auto &g : golpes_) if (!g.activo) { g = {true, acento, volumen, cuandoNs, -1}; return; }
    }
    /** Descarta los que todavía no empezaron. */
    void cancelar() { for (auto &g : golpes_) if (g.muestra < 0) g.activo = false; }

    /** Suma los golpes a `out` (estéreo intercalado). `ahoraNs` es el momento en que empezó esta llamada. */
    void sumar(float *out, int n, int64_t ahoraNs) {
        const double medido = double(ahoraNs - origen(ahoraNs)) - cuadros_ * 1e9 / hz_;
        if (cuadros_ == 0 || std::abs(medido - reloj_) > 5e7) reloj_ = medido; // arranque o salida reabierta
        else reloj_ += (medido - reloj_) * 0.01;
        for (auto &g : golpes_) {
            if (!g.activo) continue;
            int i = 0;
            if (g.muestra < 0) {
                const double en = (double(g.cuandoNs - origen_) - reloj_) * hz_ / 1e9 - double(cuadros_);
                if (en >= n) continue;
                i = std::max(0, int(en));
                g.muestra = 0;
            }
            const double f = g.acento ? 1976 : 1319;
            for (; i < n; i++, g.muestra++) {
                const double t = double(g.muestra) / hz_, w = 2 * M_PI * f * t;
                const float x = float(0.6 * std::min(1.0, t / 0.0005) * std::exp(-t / 0.013) * (std::sin(w) + 0.4 * std::sin(2.7 * w))) * g.volumen;
                out[i * 2] += x; out[i * 2 + 1] += x;
            }
            if (g.muestra > hz_ * 8 / 100) g.activo = false;
        }
        cuadros_ += n;
    }

private:
    /** Primer momento visto: restarlo mantiene los números chicos y precisos. */
    int64_t origen(int64_t ahora) { if (cuadros_ == 0) origen_ = ahora; return origen_; }
    struct Golpe { bool activo = false, acento = false; float volumen = 0; int64_t cuandoNs = 0; int muestra = -1; };
    std::array<Golpe, 16> golpes_{};
    int hz_;
    int64_t cuadros_ = 0, origen_ = 0;
    double reloj_ = 0;
};
