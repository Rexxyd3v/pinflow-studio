#include <Servo.h>
Servo axis;
const byte pwmPins[]={3,5,6,9,10,11};
volatile unsigned int edges=0;
void edge(){ edges++; }
void setup(){
  Serial.begin(115200);
  attachInterrupt(digitalPinToInterrupt(2),edge,RISING);
  for(byte i=0;i<6;i++)analogWrite(pwmPins[i],128);
  delay(100);
  Serial.println(edges);
  Serial.println(pulseIn(2,HIGH,10000));
  axis.attach(8);
  axis.writeMicroseconds(1500);
  tone(4,1000);
  delay(150);
  noTone(4);
  axis.detach();
  Serial.println(millis());
  Serial.println(micros());
}
void loop(){}
