# Keep Capacitor plugins, reflection methods, and native bridge models intact under R8 shrinking
-keep class com.hitarth.musicfetcher.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod <methods>;
}
-keep class com.yausername.** { *; }
-dontwarn com.yausername.**
