#include <SoftwareSerial.h>
#include <DFRobotDFPlayerMini.h>
SoftwareSerial wire(10,11);
DFRobotDFPlayerMini player;
void setup(){
 Serial.begin(115200); wire.begin(9600);pinMode(4,INPUT_PULLUP);
 if(!player.begin(wire)){Serial.println("error");return;}
 player.outputDevice(DFPLAYER_DEVICE_U_DISK);
 delay(300);player.available();
 Serial.println(player.readFileCounts(DFPLAYER_DEVICE_U_DISK));
 Serial.println(player.readFileCounts(DFPLAYER_DEVICE_SD));
 player.play(1);delay(500);player.available();
 Serial.println(digitalRead(4));
 Serial.println(player.readCurrentFileNumber(DFPLAYER_DEVICE_U_DISK));
 Serial.println(player.readState()>>8);
 player.disableDAC();delay(200);player.available();
 player.enableDAC();delay(200);player.available();
 player.outputDevice(DFPLAYER_DEVICE_SD);delay(300);player.available();
 Serial.println(digitalRead(4));
 player.play(2);delay(500);player.available();
 Serial.println(player.readCurrentFileNumber(DFPLAYER_DEVICE_SD));
 Serial.println(player.readState()>>8);
 Serial.println("END");
}
void loop(){}
