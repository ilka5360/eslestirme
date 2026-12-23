import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("com.chaquo.python")
}

android {
    // Tum surumler ayni anahtarla imzalanir (telefonda eski surumun ustune kurulabilsin diye).
    // Anahtar: android/imza/debug.keystore (Android'in standart debug anahtari, sifre "android").
    signingConfigs {
        getByName("debug") {
            storeFile = rootProject.file("imza/debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
    }
    namespace = "tr.satranc.kamera"
    compileSdk = 36

    defaultConfig {
        applicationId = "tr.satranc.kamera"
        minSdk = 24          // Chaquopy en az Android 7 ister; P20 lite Android 9
        targetSdk = 36
        versionCode = 15
        versionName = "0.15"
        ndk {
            // arm64-v8a: telefonlar; x86_64: bilgisayardaki Android emulatoru
            abiFilters += listOf("arm64-v8a", "x86_64")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

// Hamle tanima kodu Windows programiyla ORTAKTIR: satranc klasorundeki .py dosyalari
// her derlemede uygulamaya kopyalanir. Kod tek yerde duzeltilir, iki platform da kullanir.
val ortakPython = layout.buildDirectory.dir("ortak_python")
val ortakPythonKopyala by tasks.registering(Copy::class) {
    from(rootProject.projectDir.parentFile) {
        include("hamle_kayit.py", "kamera.py", "saat.py", "uzak.py", "yayin.py", "uyari.py", "video.py",
                "guncelleme.py")
    }
    into(ortakPython)
}
tasks.named("preBuild") { dependsOn(ortakPythonKopyala) }
tasks.matching { it.name.startsWith("merge") && it.name.endsWith("PythonSources") }.configureEach {
    dependsOn(ortakPythonKopyala)
}

chaquopy {
    defaultConfig {
        // Chaquopy'nin hazir OpenCV paketi (4.5.1) Python 3.10 icin var.
        version = "3.10"
        pip {
            install("numpy")
            install("opencv-python")
            install("chess")
            install("certifi")   // Lichess HTTPS: eski Android sertifika deposuna bagli kalmamak icin
        }
    }
    sourceSets {
        getByName("main") {
            srcDir("src/main/python")
            srcDir(ortakPython.get().asFile.path)
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.16.0")
    implementation("androidx.appcompat:appcompat:1.7.1")
    val camerax = "1.4.2"
    implementation("androidx.camera:camera-core:$camerax")
    implementation("androidx.camera:camera-camera2:$camerax")
    implementation("androidx.camera:camera-lifecycle:$camerax")
    implementation("androidx.camera:camera-video:$camerax")
}
