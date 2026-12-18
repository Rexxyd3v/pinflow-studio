// Exercise the same include path used by third-party Arduino libraries.
#include <WiFi.h>
#include <WiFiClient.h>
bool sharedWiFiState(){return WiFi.isConnected();}
