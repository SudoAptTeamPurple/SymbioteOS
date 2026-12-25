// Compiled unchanged from extern/, because its usual download site builds it for others on request.
plugins { id("com.android.library") }
android {
    namespace = "com.nononsenseapps.filepicker"
    compileSdk { version = release(NEWPIPE_VERSION_SDK_COMPILE_MAJOR) { minorApiLevel = NEWPIPE_VERSION_SDK_COMPILE_MINOR } }
    defaultConfig { minSdk = NEWPIPE_VERSION_SDK_MIN }
    val src = rootProject.file("extern/filepicker/library/src/main")
    sourceSets.getByName("main") {
        java.directories += "$src/java"
        kotlin.directories += "$src/java"
        res.directories += "$src/res"
    }
}
dependencies {
    api(libs.androidx.appcompat)
    api(libs.androidx.recyclerview)
}
