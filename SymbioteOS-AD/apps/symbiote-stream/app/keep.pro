# Open source app: names stay readable in error reports, only unused code goes.
-dontobfuscate

# NewPipe Extractor runs YouTube's player script in Rhino, which finds its own classes by name.
-keep class org.mozilla.javascript.** { *; }
-keep class org.mozilla.classfile.ClassFileWriter
-keep class org.schabi.newpipe.extractor.timeago.patterns.** { *; }
-dontwarn org.mozilla.javascript.**
-dontwarn javax.script.**
-dontwarn jdk.dynalink.**
-dontwarn java.beans.**
-keepclassmembers class * extends com.google.protobuf.GeneratedMessageLite { <fields>; }
