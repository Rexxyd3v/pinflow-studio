#include <SD.h>
#include <DFRobotDFPlayerMini.h>
DFRobotDFPlayerMini player;
void setup(){
 Serial.begin(115200);
 Serial.println("MEDIA READY");
 if(SD.begin(5)){
   File file=SD.open("/log.txt",FILE_READ);
   if(file && file.readString()=="pinflow") Serial.println("SD PASS");
   else Serial.println("SD READ FAIL");
   file.close();
   File out=SD.open("/result.bin",FILE_WRITE);
   bool valid=out && out.print("test")==4 && out.seek(1) && out.write('X')==1;
   out.close();
   static uint8_t bytes[1111];
   for(size_t i=0;i<sizeof(bytes);i++)bytes[i]=i;
   out=SD.open("/result.bin",FILE_APPEND);
   valid=valid && out && out.write(bytes,sizeof(bytes))==sizeof(bytes);
   out.flush();
   out.close();
   file=SD.open("/result.bin");
   valid=valid && file && file.size()==1115 && file.read()=='t' && file.read()=='X' && file.seek(4);
   for(size_t i=0;i<sizeof(bytes)&&valid;i++)valid=file.read()==bytes[i];
   Serial.println(valid?"WRITE APPEND PASS":"WRITE APPEND FAIL");
   file.close();
 }else Serial.println("SD MOUNT FAIL");
 Serial2.begin(9600,SERIAL_8N1,16,17);
 pinMode(27,INPUT_PULLUP);
 if(!player.begin(Serial2,true,true)){Serial.println("PLAYER FAIL");return;}
 Serial.println("PLAYER READY");
 player.play(1);
 delay(750);
 Serial.println(digitalRead(27)==LOW?"PLAY PASS":"PLAY FAIL");
 player.pause();delay(600);
 Serial.println(digitalRead(27)==HIGH?"PAUSE PASS":"PAUSE FAIL");
 player.start();delay(600);
 Serial.println(digitalRead(27)==LOW?"RESUME PASS":"RESUME FAIL");
 player.stop();delay(600);
 Serial.println(digitalRead(27)==HIGH?"STOP PASS":"STOP FAIL");
}
void loop(){ delay(50); }
