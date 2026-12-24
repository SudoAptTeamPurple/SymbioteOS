// NewPipe Extractor, compiled unchanged from extern/.
plugins {
    `java-library`
    id("org.jetbrains.kotlin.jvm")
    id("com.google.protobuf") version "0.10.1"
}

val extern = rootProject.file("extern")

sourceSets.main {
    java.srcDirs(extern.resolve("NewPipeExtractor/extractor/src/main/java"))
    kotlin.srcDirs(extern.resolve("NewPipeExtractor/extractor/src/main/kotlin"), extern.resolve("NewPipeExtractor/timeago-parser/src/main/kotlin"))
    proto.srcDir(extern.resolve("NewPipeExtractor/extractor/src/main/proto"))
}

java { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }
tasks.withType<JavaCompile> { options.encoding = "UTF-8"; options.compilerArgs.add("-Xlint:none") }

dependencies {
    api(project(":libs:nanojson"))
    api("org.jsoup:jsoup:1.24.1")
    api("com.google.code.findbugs:jsr305:3.0.2")
    implementation("com.google.protobuf:protobuf-javalite:4.37.1")
    implementation("org.mozilla:rhino:1.8.1")
    implementation("org.mozilla:rhino-engine:1.8.1")
}

protobuf {
    protoc { artifact = "com.google.protobuf:protoc:4.37.1" }
    generateProtoTasks { all().forEach { it.builtins { named("java") { option("lite") } } } }
}
