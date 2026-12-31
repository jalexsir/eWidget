import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.google.services) apply false
}

// Файл Firebase не зберігається в репозиторії. Без нього немає миттєвих тривог і сповіщень про них (версія 1).
val hasFirebase = file("google-services.json").exists()
if (hasFirebase) apply(plugin = libs.plugins.google.services.get().pluginId)

// Мітка android-vX.Y відповідає versionCode X * 1000 + Y (data-model.md, UpdateState).
val appVersion = "2.0"

android {
    namespace = "io.github.jalexsir.ewidget.app"
    compileSdk {
        version = release(37) { minorApiLevel = 1 }
    }

    defaultConfig {
        applicationId = "io.github.jalexsir.ewidget"
        minSdk = 29
        targetSdk = 37
        versionName = appVersion
        versionCode = appVersion.split(".").let { (major, minor) -> major.toInt() * 1000 + minor.toInt() }
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        // -Palerts вмикає сповіщення про тривогу без Firebase, щоб перевірити їх на емуляторі.
        buildConfigField("boolean", "ALERT_NOTICES", (hasFirebase || providers.gradleProperty("alerts").isPresent).toString())
    }

    flavorDimensions += "channel"
    productFlavors {
        create("apk") { dimension = "channel" }
        create("play") { dimension = "channel" }
    }

    // Ключ є лише у власника й у секретах GitHub; без нього випуск збирається непідписаним.
    val keystore = providers.environmentVariable("EWIDGET_KEYSTORE").orNull?.takeIf { it.isNotBlank() }
    if (keystore != null) signingConfigs.create("release") {
        storeFile = file(keystore)
        storePassword = providers.environmentVariable("EWIDGET_KEYSTORE_PASSWORD").get()
        keyAlias = "ewidget"
        keyPassword = storePassword
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.findByName("release")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    lint {
        abortOnError = true
        disable += "GradleDependency"
    }
}

kotlin {
    compilerOptions { jvmTarget = JvmTarget.JVM_17 }
}

dependencies {
    implementation(project(":core"))
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.material3)
    implementation(libs.activity.compose)
    implementation(libs.lifecycle.viewmodel)
    implementation(libs.lifecycle.runtime)
    implementation(libs.coroutines.android)
    implementation(libs.work)
    implementation(platform(libs.firebase.bom))
    implementation(libs.firebase.messaging)
    testImplementation(libs.junit)
    androidTestImplementation(platform(libs.compose.bom))
    androidTestImplementation(libs.compose.ui.test)
    androidTestImplementation(libs.androidx.test.runner)
    androidTestImplementation(libs.androidx.test.junit)
    debugImplementation(libs.compose.ui.test.manifest)
}
