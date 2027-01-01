import java.util.Properties

plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }

// Signatur: keystore.properties liegt absichtlich nicht im Quellcode
val ks = Properties().apply { rootProject.file("keystore.properties").takeIf { it.exists() }?.inputStream()?.use { load(it) } }

android {
    namespace = "de.raumstrom.app"
    compileSdk = 36
    defaultConfig { applicationId = "de.raumstrom.app"; minSdk = 26; targetSdk = 36; versionCode = 15; versionName = "2.7.2"; ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a") }; if (project.hasProperty("emulator")) ndk { abiFilters += "x86_64" }
        testInstrumentationRunner = "de.raumstrom.app.ModelCheck" }
    signingConfigs {
        if (ks.isNotEmpty()) create("release") {
            storeFile = rootProject.file(ks.getProperty("storeFile")); storePassword = ks.getProperty("storePassword")
            keyAlias = ks.getProperty("keyAlias"); keyPassword = ks.getProperty("storePassword")
        }
    }
    buildTypes { release { isMinifyEnabled = false; signingConfig = signingConfigs.findByName("release") } }
    packaging { jniLibs { useLegacyPackaging = true } } // Bibliotheken gepackt ausliefern, halbiert die Größe der APK
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
}
tasks.withType<Test>().configureEach { environment("ORT_DISABLE_TELEMETRY", "1"); maxHeapSize = "3g"; testLogging { showStandardStreams = true } }
kotlin { jvmToolchain(21); compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }

val web = tasks.register<Exec>("buildWeb") {
    workingDir = rootProject.file("web"); commandLine("npm", "run", "-s", "build")
    inputs.dir(rootProject.file("web/src")); inputs.file(rootProject.file("web/build.mjs")); inputs.files(rootProject.file("server.properties")); outputs.dir("src/main/assets/www")
}
tasks.named("preBuild") { dependsOn(web) }

dependencies {
    implementation("androidx.core:core:1.16.0")
    implementation("androidx.webkit:webkit:1.14.0")
    implementation("com.google.ar:core:1.58.0")
    implementation("com.microsoft.onnxruntime:onnxruntime-android:1.32.0") // Erkennung von Fenstern und Türen auf dem Gerät
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20250517")
    testImplementation("com.microsoft.onnxruntime:onnxruntime:1.32.0")
}
