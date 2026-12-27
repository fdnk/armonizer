// Pide golpes a 120 por minuto con llamadas de audio desparejas y mide dónde caen. Corre en la compilación.
#include <cstdio>
#include <random>
#include <vector>
#include "../app/src/main/cpp/metronomo.h"
int main() {
    constexpr int kHz = 48000, kRafaga = 192, kSegundos = 60;
    ClicsMetronomo m(kHz);
    std::mt19937 azar(1);
    std::uniform_real_distribution<double> demora(0, 3e6); // hasta 3 ms de demora en cada llamada
    std::vector<float> audio(size_t(kHz) * kSegundos * 2);
    int64_t proximo = 100'000'000;
    for (int c = 0; c + kRafaga <= kHz * kSegundos; c += kRafaga) {
        const int64_t t = int64_t(c * 1e9 / kHz + demora(azar));
        for (; proximo < t + 160'000'000; proximo += 500'000'000) m.agregar(proximo + 7'000'000'000, false, 1);
        m.sumar(&audio[size_t(c) * 2], kRafaga, t + 7'000'000'000);
    }
    std::vector<int> inicios;
    for (int i = 0, silencio = kHz; i < kHz * kSegundos; i++) {
        if (audio[size_t(i) * 2] == 0) { silencio++; continue; }
        if (silencio > 1000) inicios.push_back(i);
        silencio = 0;
    }
    double peor = 0;
    for (size_t i = 5; i < inicios.size(); i++) peor = std::max(peor, std::abs((inicios[i] - inicios[i - 1]) * 1000.0 / kHz - 500));
    printf("%zu golpes; el intervalo se aparta como mucho %.3f ms\n", inicios.size(), peor);
    return inicios.size() >= 118 && inicios.size() <= 120 && peor < 1 ? 0 : 1;
}
