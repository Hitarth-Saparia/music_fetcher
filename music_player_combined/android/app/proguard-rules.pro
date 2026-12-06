# Keep Capacitor plugins, Foreground Service, reflection methods, and native bridge models intact under R8 shrinking
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
-keep class com.hitarth.musicplayercombined.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod <methods>;
}
-keepclassmembers class * {
    @com.getcapacitor.annotation.PermissionCallback <methods>;
}

# Keep youtubedl-android, FFmpeg, Jackson, Apache Commons, and Kotlin bridge classes intact
-keep class com.yausername.** { *; }
-keep class com.fasterxml.jackson.** { *; }
-keep class org.apache.commons.** { *; }
-keep class kotlin.Unit { *; }
-keep class kotlin.jvm.functions.** { *; }
-keep class kotlin.Metadata { *; }

-dontwarn com.yausername.**
-dontwarn com.fasterxml.jackson.**
-dontwarn org.apache.commons.**
-dontwarn java.beans.**
