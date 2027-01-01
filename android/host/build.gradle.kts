plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }

// 위젯을 원하는 크기로 띄워 보는 검사용 앱. 배포하지 않는다.
android {
    namespace = "app.gps.host"
    compileSdk = 36
    buildToolsVersion = "36.1.0"
    defaultConfig { applicationId = "app.gps.host"; minSdk = 31; targetSdk = 36; versionCode = 1; versionName = "1" }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }
}
androidComponents { beforeVariants(selector().withBuildType("release")) { it.enable = false } }
