#include <SoftwareSerial.h>
#include <DFRobotDFPlayerMini.h>
SoftwareSerial wire(10,11);
DFRobotDFPlayerMini player;
void setup(){
 Serial.begin(115200); wire.begin(9600);pinMode(4,INPUT_PULLUP);
 if(!player.begin(wire)){Serial.println("error");return;}
 player.volume(20);delay(100);player.available();
 Serial.println(player.readVolume());
 Serial.println(player.readFileCounts());
 Serial.println(player.readFolderCounts());
 Serial.println(player.readFileCountsInFolder(1));
 player.playFolder(1,1);delay(500);player.available();
 Serial.println(digitalRead(4));
 Serial.println(player.readState()&255);
 Serial.println(player.readCurrentFileNumber());
 player.pause();delay(300);player.available();Serial.println(digitalRead(4));
 player.start();delay(300);player.available();Serial.println(digitalRead(4));
 player.stop();delay(300);player.available();Serial.println(digitalRead(4));
 player.play(99);delay(400);player.available();
 if(player.available()&&player.readType()==DFPlayerError)Serial.println(player.read());
 Serial.println("END");
}
void loop(){}
