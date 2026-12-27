package com.zolvinta.botoninicio;

import android.accessibilityservice.AccessibilityService;
import android.view.KeyEvent;
import android.view.accessibility.AccessibilityEvent;

// El boton de apps del control Xiaomi solo abre el launcher de Google
// (desactivado). Aqui se convierte en "inicio"; las demas teclas pasan igual.
public class BotonInicio extends AccessibilityService {
    @Override
    protected boolean onKeyEvent(KeyEvent e) {
        if (e.getKeyCode() != KeyEvent.KEYCODE_ALL_APPS) return false;
        if (e.getAction() == KeyEvent.ACTION_DOWN && e.getRepeatCount() == 0) {
            performGlobalAction(GLOBAL_ACTION_HOME);
        }
        return true;
    }

    @Override public void onAccessibilityEvent(AccessibilityEvent e) { }
    @Override public void onInterrupt() { }
}
