plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }

// 앱이 열 서버 주소. 빼면 처음 열 때 묻는다. 저장소에는 적지 않고 빌드할 때 넘긴다.
//   ./gradlew assembleRelease -PgpsServer=https://주소
val gpsServer = (findProperty("gpsServer") as String?).orEmpty().trim()
require(Regex("""[\w:/.\[\]-]*""").matches(gpsServer)) { "gpsServer 주소 형식이 올바르지 않습니다" }

// 배포용 서명 키. make-key.sh가 ~/.gradle/gradle.properties에 적어 둔다.
val gpsKey = findProperty("gpsKeyStore") as String?
if (gpsKey == null && gradle.startParameter.taskNames.any { "bundleRelease" in it }) error("서명 키가 없습니다. ./make-key.sh를 먼저 실행하세요")

android {
    namespace = "app.gps"
    compileSdk = 36
    buildToolsVersion = "36.1.0"
    defaultConfig {
        applicationId = "io.github.wndgur2.incipit"
        minSdk = 29
        targetSdk = 36
        versionCode = ((findProperty("gpsVersionCode") as String?) ?: "1").toInt()
        versionName = "1.0.$versionCode"
        buildConfigField("String", "SERVER", "\"$gpsServer\"")
    }
    buildFeatures { buildConfig = true }
    if (gpsKey != null) signingConfigs.create("gps") {
        storeFile = file(gpsKey); storePassword = findProperty("gpsKeyPassword") as String?; keyAlias = "incipit"; keyPassword = storePassword
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.getByName(if (gpsKey != null) "gps" else "debug") // 디버그 키로 서명한 것은 혼자 시험할 때만 쓴다
        }
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }
    packaging { resources.excludes += setOf("META-INF/**", "kotlin/**", "DebugProbesKt.bin", "**/*.kotlin_builtins") }
    lint { disable += setOf("HardcodedText", "ContentDescription", "Overdraw", "NestedWeights", "TooManyViews", "UselessParent", "UseCompoundDrawables") }
    dependenciesInfo { includeInApk = false }
}
