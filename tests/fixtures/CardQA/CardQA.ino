#include <SD.h>
void setup(){
  Serial.begin(115200);
  if(!SD.begin(10)){ Serial.println("mount error");return; }
  if(SD.exists("GONE.TXT")) { Serial.println("delete error");return; }
  SD.mkdir("LOGS");
  File f=SD.open("LOGS/DATA.TXT", FILE_WRITE);
  f.println("AVR");
  f.flush();
  f.close();
  f=SD.open("GONE.TXT",FILE_WRITE);f.print("gone");f.close();
  SD.remove("GONE.TXT");
  f=SD.open("LOGS/DATA.TXT");
  while(f.available())Serial.write(f.read());
  f.close();
}
void loop(){}
