package com.zolvinta.quevemos;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

public class MainActivity extends Activity {

    // URL del recomendador en el VPS
    private static final String URL = "http://g8qyamicr0v7a1sldt96pe9p.5.78.145.10.sslip.io";

    private WebView web;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);

        web.setWebViewClient(new WebViewClient());
        web.addJavascriptInterface(new Bridge(), "AndroidTV");
        web.setBackgroundColor(0xFF0E1230);

        setContentView(web);
        hideSystemUi();
        web.loadUrl(URL);
    }

    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) {
            web.goBack();
        } else {
            super.onBackPressed();
        }
    }

    // Puente para que la pagina abra Disney+ al elegir un titulo
    private class Bridge {
        // Abre la ficha exacta; solo acepta enlaces de Disney+
        @JavascriptInterface
        public void abrirEnlace(final String url) {
            if (url == null || !url.startsWith("https://www.disneyplus.com/")) return;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                    i.setPackage("com.disney.disneyplus");
                    try {
                        startActivity(i);
                    } catch (ActivityNotFoundException e) {
                        Toast.makeText(MainActivity.this,
                                "Disney+ no está instalada", Toast.LENGTH_SHORT).show();
                    }
                }
            });
        }

        @JavascriptInterface
        public void abrirDisney(final String titulo) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    Intent i = getPackageManager().getLaunchIntentForPackage("com.disney.disneyplus");
                    if (i != null) {
                        startActivity(i);
                    } else {
                        Toast.makeText(MainActivity.this,
                                "Disney+ no esta instalada", Toast.LENGTH_SHORT).show();
                    }
                }
            });
        }
    }
}
