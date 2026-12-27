// Mide en la computadora el nivel de cada instrumento con el mismo sintetizador y la misma ganancia que la app.
// Uso: g++ -O2 -std=c++17 niveles.cpp -o niveles && ./niveles <carpeta de bancos>
#define TSF_IMPLEMENTATION
#include "../app/src/main/cpp/tsf.h"
#include "../app/src/main/cpp/niveles.h"
#include <cmath>
#include <cstdio>
#include <string>
#include <vector>

struct Nivel { double db, pico; };
static Nivel medir(tsf *f, std::initializer_list<int> notas, int intensidad) {
    constexpr int kHz = 48000;
    tsf_reset(f); tsf_channel_set_presetindex(f, 0, 0);
    for (int n : notas) tsf_channel_note_on(f, 0, n, intensidad / 127.0f);
    std::vector<float> x(kHz * 2 * 2);
    tsf_render_float(f, x.data(), kHz * 2, 0);
    double pico = 0, mejor = 0;
    // El tramo más fuerte de 400 ms: compara un ataque de piano con un pad que entra de a poco.
    for (size_t i = 0; i + 38400 <= x.size(); i += 9600) { double s = 0; for (size_t j = i; j < i + 38400; j++) s += x[j] * x[j]; mejor = std::fmax(mejor, s / 38400); }
    for (float v : x) pico = std::fmax(pico, std::fabs(v));
    return {10 * std::log10(mejor + 1e-12), pico};
}
int main(int c, char **v) {
    const char *nombres[] = {"piano", "organo", "pad", "lead"};
    double menor = 99, mayor = -99; bool bien = c > 1;
    for (int i = 0; i < 4 && bien; i++) {
        tsf *f = tsf_load_filename((std::string(v[1]) + "/" + nombres[i] + ".sf2").c_str());
        if (!f) { printf("no se pudo leer %s\n", nombres[i]); return 1; }
        tsf_set_output(f, TSF_STEREO_INTERLEAVED, 48000, kNivelDb[i]);
        const Nivel n = medir(f, {64}, 104), a = medir(f, {48, 52, 55}, 74);
        printf("%-7s nota %.1f dB, pico %.2f | acorde %.1f dB, pico %.2f\n", nombres[i], n.db, n.pico, a.db, a.pico);
        menor = std::fmin(menor, n.db); mayor = std::fmax(mayor, n.db);
    }
    printf("diferencia entre notas: %.1f dB\n", mayor - menor);
    return bien && mayor - menor <= 4 ? 0 : 1;
}
