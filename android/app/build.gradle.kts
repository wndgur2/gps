plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }

// 처음 화면에 미리 채울 서버 주소. 저장소에는 적지 않고 빌드할 때 넘긴다.
//   ./gradlew assembleRelease -PgpsServer=https://주소
val gpsServer = (findProperty("gpsServer") as String?).orEmpty().trim()
require(Regex("""[\w:/.\[\]-]*""").matches(gpsServer)) { "gpsServer 주소 형식이 올바르지 않습니다" }

android {
    namespace = "app.gps"
    compileSdk = 36
    buildToolsVersion = "36.1.0"
    defaultConfig {
        applicationId = "app.gps"
        minSdk = 29
        targetSdk = 36
        versionCode = ((findProperty("gpsVersionCode") as String?) ?: "1").toInt()
        versionName = "1.0.$versionCode"
        buildConfigField("String", "SERVER", "\"$gpsServer\"")
    }
    buildFeatures { buildConfig = true }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.getByName("debug") // 업데이트가 덮어 깔리도록 늘 같은 기본 디버그 키를 쓴다
        }
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }
    packaging { resources.excludes += setOf("META-INF/**", "kotlin/**", "DebugProbesKt.bin", "**/*.kotlin_builtins") }
    lint { disable += setOf("HardcodedText", "ContentDescription", "Overdraw", "NestedWeights", "TooManyViews", "UselessParent", "UseCompoundDrawables") }
    dependenciesInfo { includeInApk = false }
}
