// Motor de sonido mínimo: TinySoundFont sobre Oboe.
// El hilo de audio nunca espera a otro: las notas le llegan por una cola sin bloqueos.
#include <jni.h>
#include <oboe/Oboe.h>
#include <algorithm>
#include <array>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <memory>
#include <mutex>
#include <stdexcept>
#include <string>
#define TSF_IMPLEMENTATION
#include "tsf.h"
#include "metronomo.h"
#include "niveles.h"

namespace {
constexpr int kInstrumentos = 4, kCanales = 3, kHz = 48000, kVoces = 48;

struct Evento { enum Tipo : uint8_t { On, Off, Silencio, Clic, CancelarClics } tipo; uint8_t instrumento, canal, nota; float intensidad; int64_t cuandoNs = 0; };

inline int64_t ahoraNs() { return std::chrono::duration_cast<std::chrono::nanoseconds>(std::chrono::steady_clock::now().time_since_epoch()).count(); }

/** Deja intacto lo normal y redondea los picos cuando suenan muchas notas juntas. */
inline float limitar(float x) {
    constexpr float kRodilla = 0.7f;
    const float a = std::abs(x);
    return a <= kRodilla ? x : std::copysign(kRodilla + (1 - kRodilla) * std::tanh((a - kRodilla) / (1 - kRodilla)), x);
}

/** Cola de un productor (el puente del WebView) y un consumidor (el hilo de audio). */
class Cola {
public:
    void poner(const Evento &e) {
        const uint32_t f = fin_.load(std::memory_order_relaxed);
        if (f - inicio_.load(std::memory_order_acquire) == datos_.size()) return; // llena: solo si el audio está detenido
        datos_[f % datos_.size()] = e;
        fin_.store(f + 1, std::memory_order_release);
    }
    bool sacar(Evento &e) {
        const uint32_t i = inicio_.load(std::memory_order_relaxed);
        if (i == fin_.load(std::memory_order_acquire)) return false;
        e = datos_[i % datos_.size()];
        inicio_.store(i + 1, std::memory_order_release);
        return true;
    }
private:
    std::array<Evento, 512> datos_{};
    std::atomic<uint32_t> inicio_{0}, fin_{0};
};

class Motor : public oboe::AudioStreamDataCallback, public oboe::AudioStreamErrorCallback {
public:
    /** Solo antes de abrir la salida por primera vez. */
    void cargar(int i, const void *datos, int n) {
        tsf *f = tsf_load_memory(datos, n);
        if (!f) throw std::runtime_error("banco de sonido inválido");
        tsf_set_output(f, TSF_STEREO_INTERLEAVED, kHz, kNivelDb[i]);
        // Reserva las voces ahora, para no pedir memoria en el hilo de audio.
        if (!tsf_set_max_voices(f, kVoces)) throw std::runtime_error("sin memoria");
        for (int c = 0; c < kCanales; c++) tsf_channel_set_presetindex(f, c, 0);
        if (bancos_[i]) tsf_close(bancos_[i]);
        bancos_[i] = f;
    }

    std::string abrir() {
        std::lock_guard<std::mutex> l(mutex_);
        if (salida_) return "";
        oboe::AudioStreamBuilder b;
        b.setDirection(oboe::Direction::Output)->setPerformanceMode(oboe::PerformanceMode::LowLatency)
            ->setSharingMode(oboe::SharingMode::Exclusive)->setUsage(oboe::Usage::Game)
            ->setFormat(oboe::AudioFormat::Float)->setFormatConversionAllowed(true)
            ->setChannelCount(2)->setChannelConversionAllowed(true)
            ->setSampleRate(kHz)->setSampleRateConversionQuality(oboe::SampleRateConversionQuality::Medium)
            ->setDataCallback(this)->setErrorCallback(this);
        std::shared_ptr<oboe::AudioStream> s;
        oboe::Result r = b.openStream(s);
        if (r != oboe::Result::OK) return std::string("No se pudo abrir la salida: ") + oboe::convertToText(r);
        s->setBufferSizeInFrames(s->getFramesPerBurst() * 2);
        ajuste_ = std::make_unique<oboe::LatencyTuner>(*s); // agranda el buffer solo si hay cortes
        r = s->requestStart();
        if (r != oboe::Result::OK) { s->close(); return std::string("No se pudo iniciar la salida: ") + oboe::convertToText(r); }
        salida_ = s;
        return "";
    }

    void cerrar() {
        std::shared_ptr<oboe::AudioStream> s;
        { std::lock_guard<std::mutex> l(mutex_); s.swap(salida_); }
        if (s) { s->stop(); s->close(); }
    }

    void evento(const Evento &e) { cola_.poner(e); }
    void volumen(float v) { volumen_.store(std::clamp(v, 0.0f, 1.0f), std::memory_order_relaxed); }

    std::string info() {
        std::lock_guard<std::mutex> l(mutex_);
        if (!salida_) return R"({"api":"cerrado","modo":"-","compartido":"-","hz":48000,"rafaga":0,"buffer":0,"cortes":0,"salidaMs":0,"cargaPct":0,"voces":0,"pico":0})";
        const auto lat = salida_->calculateLatencyMillis();
        const auto x = salida_->getXRunCount();
        char t[512];
        snprintf(t, sizeof t, R"({"api":"%s","modo":"%s","compartido":"%s","hz":%d,"rafaga":%d,"buffer":%d,"cortes":%d,"salidaMs":%.1f,"cargaPct":%.1f,"voces":%d,"pico":%.4f})",
            oboe::convertToText(salida_->getAudioApi()), oboe::convertToText(salida_->getPerformanceMode()), oboe::convertToText(salida_->getSharingMode()),
            salida_->getSampleRate(), salida_->getFramesPerBurst(), salida_->getBufferSizeInFrames(), x ? x.value() : -1, lat ? lat.value() : 0.0,
            carga_.load() * 100, voces_.load(), pico_.exchange(0));
        return t;
    }

    oboe::DataCallbackResult onAudioReady(oboe::AudioStream *s, void *datos, int32_t n) override {
        const auto t0 = std::chrono::steady_clock::now();
        const int64_t t0Ns = ahoraNs();
        Evento e;
        while (cola_.sacar(e)) aplicar(e);
        auto *out = static_cast<float *>(datos);
        std::fill_n(out, n * 2, 0.0f);
        int voces = 0;
        for (tsf *f : bancos_) if (f) { tsf_render_float(f, out, n, 1); voces += tsf_active_voice_count(f); }
        clics_.sumar(out, n, t0Ns);
        const float v = volumen_.load(std::memory_order_relaxed);
        float pico = pico_.load(std::memory_order_relaxed);
        for (int i = 0; i < n * 2; i++) {
            ganancia_ += (v - ganancia_) * 0.001f; // evita chasquidos al mover el volumen
            out[i] = limitar(out[i] * ganancia_);
            pico = std::max(pico, std::abs(out[i]));
        }
        pico_.store(pico, std::memory_order_relaxed);
        if (ajuste_) ajuste_->tune();
        const std::chrono::duration<float> d = std::chrono::steady_clock::now() - t0;
        carga_.store(carga_.load() * 0.95f + 0.05f * d.count() * kHz / static_cast<float>(n));
        voces_.store(voces);
        return oboe::DataCallbackResult::Continue;
    }

    /** Por ejemplo, al conectar auriculares: se vuelve a abrir con la salida nueva. */
    void onErrorAfterClose(oboe::AudioStream *s, oboe::Result) override {
        { std::lock_guard<std::mutex> l(mutex_); if (salida_.get() != s) return; salida_.reset(); }
        abrir();
    }

private:
    void aplicar(const Evento &e) {
        switch (e.tipo) {
            case Evento::On: if (bancos_[e.instrumento]) tsf_channel_note_on(bancos_[e.instrumento], e.canal, e.nota, e.intensidad); break;
            // Se suelta en todos los bancos: el instrumento pudo cambiar con la nota apretada.
            case Evento::Off: for (tsf *f : bancos_) if (f) tsf_channel_note_off(f, e.canal, e.nota); break;
            case Evento::Silencio: for (tsf *f : bancos_) if (f) for (int c = 0; c < kCanales; c++) tsf_channel_sounds_off_all(f, c); break;
            case Evento::Clic: clics_.agregar(e.cuandoNs, e.nota != 0, e.intensidad); break;
            case Evento::CancelarClics: clics_.cancelar(); break;
        }
    }
    std::array<tsf *, kInstrumentos> bancos_{};
    Cola cola_;
    ClicsMetronomo clics_{kHz};
    std::mutex mutex_;
    std::shared_ptr<oboe::AudioStream> salida_;
    std::unique_ptr<oboe::LatencyTuner> ajuste_;
    std::atomic<float> volumen_{0.8f}, carga_{0}, pico_{0}; // pico_: máximo desde la última consulta
    std::atomic<int> voces_{0};
    float ganancia_ = 0;
};
Motor motor;
bool valido(int v, int max) { return v >= 0 && v < max; }
} // namespace

#define JNI(tipo, nombre) extern "C" JNIEXPORT tipo JNICALL Java_io_github_fdnk_armonizer_MainActivity_##nombre
JNI(void, cargarBanco)(JNIEnv *env, jclass, jint i, jbyteArray a) {
    if (!valido(i, kInstrumentos)) return;
    jbyte *p = env->GetByteArrayElements(a, nullptr);
    std::string error;
    try { motor.cargar(i, p, env->GetArrayLength(a)); } catch (const std::exception &e) { error = e.what(); }
    env->ReleaseByteArrayElements(a, p, JNI_ABORT);
    if (!error.empty()) env->ThrowNew(env->FindClass("java/lang/IllegalStateException"), error.c_str());
}
JNI(jstring, abrir)(JNIEnv *env, jclass) { return env->NewStringUTF(motor.abrir().c_str()); }
JNI(void, cerrar)(JNIEnv *, jclass) { motor.cerrar(); }
JNI(void, nota)(JNIEnv *, jclass, jint i, jint c, jint n, jfloat v) {
    if (valido(i, kInstrumentos) && valido(c, kCanales) && valido(n, 128))
        motor.evento({Evento::On, uint8_t(i), uint8_t(c), uint8_t(n), std::clamp(v, 0.01f, 1.0f)});
}
JNI(void, soltar)(JNIEnv *, jclass, jint c, jint n) {
    if (valido(c, kCanales) && valido(n, 128)) motor.evento({Evento::Off, 0, uint8_t(c), uint8_t(n), 0});
}
JNI(void, silencio)(JNIEnv *, jclass) { motor.evento({Evento::Silencio, 0, 0, 0, 0}); }
JNI(void, clic)(JNIEnv *, jclass, jfloat enMs, jboolean acento, jfloat v) {
    motor.evento({Evento::Clic, 0, 0, uint8_t(acento ? 1 : 0), std::clamp(v, 0.0f, 1.0f), ahoraNs() + int64_t(std::clamp(enMs, 0.0f, 1000.0f) * 1e6)});
}
JNI(void, cancelarClics)(JNIEnv *, jclass) { motor.evento({Evento::CancelarClics, 0, 0, 0, 0}); }
JNI(void, volumen)(JNIEnv *, jclass, jfloat v) { motor.volumen(v); }
JNI(jstring, info)(JNIEnv *env, jclass) { return env->NewStringUTF(motor.info().c_str()); }
