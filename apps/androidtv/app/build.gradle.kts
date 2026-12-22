import java.util.Properties

plugins {
    id("com.android.application")
}

/**
 * The app's id in stores and on devices. A placeholder: change this line before the first release
 * (a store refuses com.example, and a later change is a new app to every device that has the old).
 */
val appId = "sh.zon.tv.androidtv"

/** The release key, from keystore.properties beside this project or the environment; never in the repository (README.md). */
val signing = Properties().apply {
    val file = rootProject.file("keystore.properties")
    if (file.exists()) file.inputStream().use { load(it) }
    for (name in listOf("storeFile", "storePassword", "keyAlias", "keyPassword")) {
        val variable = "ZONTV_" + name.replace(Regex("[A-Z]")) { "_" + it.value }.uppercase()
        System.getenv(variable)?.let { setProperty(name, it) }
    }
}

android {
    namespace = "zontv.androidtv"
    compileSdk = 36

    defaultConfig {
        applicationId = appId
        // Fire OS 6 (Fire TV 3rd Gen, the first 4K stick and Cube). Fire OS 5 is left out.
        minSdk = 25
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
    }

    signingConfigs {
        if (signing.getProperty("storeFile") != null) {
            create("release") {
                storeFile = rootProject.file(signing.getProperty("storeFile"))
                storePassword = signing.getProperty("storePassword")
                keyAlias = signing.getProperty("keyAlias")
                keyPassword = signing.getProperty("keyPassword")
            }
        }
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            // Without a key the release APK is built unsigned.
            signingConfig = signingConfigs.findByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    lint {
        warningsAsErrors = false
        abortOnError = true
        // The versions are chosen here, not by lint.
        disable += setOf("GradleDependency", "AndroidGradlePluginVersion", "OldTargetApi")
    }
}

dependencies {
    // A bridge the web view gives to one origin only (WebMessageListener), and muting it whole.
    implementation("androidx.webkit:webkit:1.15.0")
    testImplementation("junit:junit:4.13.2")
}
