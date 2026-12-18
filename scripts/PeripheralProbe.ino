#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <ESP32Servo.h>
LiquidCrystal_I2C lcd(0x27, 16, 2);
Servo motor;
byte bar[8]={30,30,30,30,30,30,30,30};
void setup(){
 Serial.begin(115200);
 pinMode(13,INPUT_PULLUP);
 pinMode(18,OUTPUT);
 pinMode(19,INPUT);
 pinMode(27,OUTPUT);
 Wire.begin(21,22);
 lcd.init();lcd.backlight();lcd.createChar(0,bar);
 lcd.clear();lcd.print("PinFlow");lcd.setCursor(0,1);lcd.print("QEMU");
 motor.attach(23,544,2400);
 motor.write(90);
 ledcAttach(25,5000,8);ledcWrite(25,128);
 ledcAttach(32,5000,8);ledcWrite(32,64);
 ledcAttach(33,5000,8);ledcWrite(33,192);
 tone(26,440);digitalWrite(27,HIGH);
 delay(500);
}
void loop(){
 int button=digitalRead(13);
 if(!button){
  noTone(26);digitalWrite(27,LOW);motor.write(0);
  lcd.setCursor(4,1);lcd.write((uint8_t)0);
 }
 digitalWrite(18,LOW);delayMicroseconds(2);
 digitalWrite(18,HIGH);delayMicroseconds(10);digitalWrite(18,LOW);
 unsigned long distance=pulseIn(19,HIGH,30000);
 Serial.printf("ADC=%d BUTTON=%d US=%lu LIGHT=%d\n",analogRead(34),button,distance,analogRead(35));
 delay(200);
}
