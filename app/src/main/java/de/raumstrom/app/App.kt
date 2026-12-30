package de.raumstrom.app

import android.app.Application
import android.content.Context
import android.system.Os

/**
 * ONNX Runtime (Erkennung von Fenstern und Türen) schickt in der offiziellen Fassung von sich aus Nutzungsdaten samt Gerätekennung an Microsoft.
 * Raumader schaltet das auf zwei Wegen ab: hier mit dem dokumentierten Schalter, bevor irgendetwas davon geladen wird, und im Manifest durch Entfernen des Senders.
 */
class App : Application() {
    override fun attachBaseContext(base: Context) { Os.setenv("ORT_DISABLE_TELEMETRY", "1", true); super.attachBaseContext(base) }
}
