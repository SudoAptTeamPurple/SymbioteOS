// NewPipe's nanojson, compiled unchanged from extern/.
plugins { `java-library` }
sourceSets.main { java.srcDir(rootProject.file("extern/nanojson/src/main/java")) }
java { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
tasks.withType<JavaCompile> { options.encoding = "UTF-8"; options.compilerArgs.add("-Xlint:none") }
dependencies { compileOnly("com.google.code.findbugs:jsr305:3.0.2") }
