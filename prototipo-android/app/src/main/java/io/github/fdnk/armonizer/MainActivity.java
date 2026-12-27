package io.github.fdnk.armonizer;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.util.Log;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.webkit.WebViewAssetLoader;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;

/** Muestra la interfaz web incluida en la app y le ofrece un motor de sonido nativo. */
public class MainActivity extends Activity {
    // AudioWorklet y el micrófono exigen un origen seguro; este dominio nunca sale del teléfono.
    private static final String ORIGEN = "https://" + WebViewAssetLoader.DEFAULT_DOMAIN + "/";
    private static final String[] INSTRUMENTOS = {"piano", "organo", "pad", "lead"};

    static { System.loadLibrary("armonizer"); }

    private static native void cargarBanco(int indice, byte[] sf2);
    private static native String abrir();
    private static native void cerrar();
    private static native void nota(int instrumento, int canal, int midi, float intensidad);
    private static native void soltar(int canal, int midi);
    private static native void silencio();
    private static native void clic(float enMs, boolean acento, float volumen);
    private static native void cancelarClics();
    private static native void volumen(float v);
    private static native String info();

    private static boolean bancosCargados;
    private volatile boolean usandoNativo;
    private WebView web;
    private PermissionRequest pedidoMic;

    @Override protected void onCreate(Bundle estado) {
        super.onCreate(estado);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        WebViewAssetLoader cargador = new WebViewAssetLoader.Builder()
            .addPathHandler("/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);
        web.setBackgroundColor(0xFF15224A);
        web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        web.getSettings().setDomStorageEnabled(true); // preferencias
        web.getSettings().setTextZoom(100); // la pantalla se diseña a medida del polígono
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return cargador.shouldInterceptRequest(r.getUrl());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !r.getUrl().toString().startsWith(ORIGEN); // nunca navegar afuera
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage m) {
                Log.i("Armonizer", m.message() + " (" + m.sourceId() + ":" + m.lineNumber() + ")");
                return true;
            }
            @Override public void onPermissionRequest(PermissionRequest p) { runOnUiThread(() -> pedirMicrofono(p)); }
        });
        web.addJavascriptInterface(new Puente(), "MotorNativo");
        setContentView(web);
        web.loadUrl(ORIGEN + (getIntent().getBooleanExtra("autoprueba", false) ? "hibrido.html?autoprueba" : "index.html"));
    }

    private void pedirMicrofono(PermissionRequest p) {
        String[] r = p.getResources();
        if (r.length != 1 || !PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r[0])) { p.deny(); return; }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) { p.grant(r); return; }
        pedidoMic = p;
        requestPermissions(new String[] {Manifest.permission.RECORD_AUDIO}, 1);
    }

    @Override public void onRequestPermissionsResult(int codigo, String[] permisos, int[] resultados) {
        PermissionRequest p = pedidoMic;
        pedidoMic = null;
        if (p == null) return;
        if (resultados.length > 0 && resultados[0] == PackageManager.PERMISSION_GRANTED) p.grant(p.getResources()); else p.deny();
    }

    /** Primero cierra el panel abierto, después vuelve de página y recién entonces sale. */
    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        web.evaluateJavascript("window.armonizerAtras ? armonizerAtras() : false", r -> {
            if ("true".equals(r)) return;
            if (web.canGoBack()) web.goBack(); else finish();
        });
    }

    @Override protected void onStart() { super.onStart(); if (usandoNativo) abrir(); }
    @Override protected void onStop() { cerrar(); super.onStop(); }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }

    private byte[] leer(String ruta) throws IOException {
        try (InputStream e = getAssets().open(ruta); ByteArrayOutputStream s = new ByteArrayOutputStream()) {
            byte[] b = new byte[65536];
            for (int n; (n = e.read(b)) > 0; ) s.write(b, 0, n);
            return s.toByteArray();
        }
    }

    /** El WebView llama a todos estos métodos desde un único hilo. */
    private class Puente {
        @JavascriptInterface public String iniciar() {
            try {
                if (!bancosCargados) {
                    for (int i = 0; i < INSTRUMENTOS.length; i++) cargarBanco(i, leer("bancos/generaluser/" + INSTRUMENTOS[i] + ".sf2"));
                    bancosCargados = true;
                }
                usandoNativo = true;
                return abrir();
            } catch (IOException | RuntimeException e) {
                return "No se pudo iniciar: " + e.getMessage();
            }
        }
        @JavascriptInterface public void nota(int instrumento, int canal, int midi, int intensidad) {
            MainActivity.nota(instrumento, canal, midi, intensidad / 127f);
        }
        @JavascriptInterface public void soltar(int canal, int midi) { MainActivity.soltar(canal, midi); }
        @JavascriptInterface public void silencio() { MainActivity.silencio(); }
        @JavascriptInterface public void clic(float enMs, boolean acento, float volumen) { MainActivity.clic(enMs, acento, volumen); }
        @JavascriptInterface public void cancelarClics() { MainActivity.cancelarClics(); }
        @JavascriptInterface public void volumen(float v) { MainActivity.volumen(v); }
        @JavascriptInterface public String info() { return MainActivity.info(); }
    }
}
