-keep class com.hitarth.musicplayer.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keep @interface com.getcapacitor.annotation.** { *; }
-keepclassmembers class * {
    @com.getcapacitor.annotation.CapacitorPlugin <init>(...);
    @com.getcapacitor.PluginMethod <methods>;
    @com.getcapacitor.annotation.PermissionCallback <methods>;
    @com.getcapacitor.annotation.Permission <methods>;
}
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
