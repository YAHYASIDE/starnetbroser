package com.starnetbroser.localbrowser;
class AppEventNotifier { static boolean post(android.content.Context c,String t,String r){ return true; } }
class FloatingAssistantService { static boolean isWanted(android.content.Context c){return false;} static boolean canOverlay(android.content.Context c){return true;} }
class LinkBackgroundService { static int news; static boolean isRunning(){return true;} static void bankNews(){news++;} static void bankNews(long ms){} }
class CrashNote { static void install(android.content.Context c){} }
class PhoneShortcuts { static final String EXTRA_ROUTE="r"; static boolean isRoute(String r){ return r!=null && r.startsWith("/"); } }
class CaptureFileProvider { static final String AUTHORITY_SUFFIX=".x"; }
