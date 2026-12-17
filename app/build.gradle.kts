plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "de.gamehub.lan"
    compileSdk = 34

    defaultConfig {
        applicationId = "de.gamehub.lan"
        minSdk = 24
        targetSdk = 34
        versionCode = 2
        versionName = "0.2.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    // F-Droid: keine zusätzlichen, verschlüsselten Abhängigkeits-Metadaten in die APK schreiben
    dependenciesInfo {
        includeInApk = false
        includeInBundle = false
    }

    // Der Release-Build soll nicht an Lint-Hinweisen scheitern (F-Droid baut mit assembleRelease)
    lint {
        checkReleaseBuilds = false
        abortOnError = false
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("org.nanohttpd:nanohttpd:2.3.1")
    implementation("org.nanohttpd:nanohttpd-websocket:2.3.1")
    implementation("com.google.zxing:core:3.5.3")
}
