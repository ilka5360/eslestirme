import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("com.chaquo.python")
}

android {
    // Masa telefonundaki uygulamayla ayni anahtar: ../android/imza (surumler ust uste kurulabilsin diye)
    signingConfigs {
        getByName("debug") {
            storeFile = rootProject.file("../android/imza/debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
    }
    namespace = "tr.satranc.masalar"
    compileSdk = 36

    defaultConfig {
        applicationId = "tr.satranc.masalar"
        minSdk = 24
        targetSdk = 34
        versionCode = 2
        versionName = "0.2"
        ndk {
            // armeabi-v7a: eski 32 bit tabletler; x86_64: emulator
            abiFilters += listOf("arm64-v8a", "armeabi-v7a", "x86_64")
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

// Coklu masa kodu bilgisayardaki programla ORTAKTIR: satranc klasorundeki .py dosyalari her derlemede kopyalanir.
val ortakPython = layout.buildDirectory.dir("ortak_python")
val ortakPythonKopyala by tasks.registering(Copy::class) {
    from(rootProject.file("..")) {
        include("coklu_masa.py", "uzak.py", "yayin.py", "video.py", "guncelleme.py")
    }
    into(ortakPython)
}
tasks.named("preBuild") { dependsOn(ortakPythonKopyala) }
tasks.matching { it.name.startsWith("merge") && it.name.endsWith("PythonSources") }.configureEach {
    dependsOn(ortakPythonKopyala)
}

chaquopy {
    defaultConfig {
        version = "3.10"     // 32 bit tabletler icin de var
        pip {
            install("certifi")
        }
    }
    sourceSets {
        getByName("main") {
            srcDir("src/main/python")
            srcDir(ortakPython.get().asFile.path)
        }
    }
}
