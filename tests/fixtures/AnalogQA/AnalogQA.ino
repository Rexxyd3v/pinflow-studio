void setup(){
 Serial.begin(115200);
 analogReference(DEFAULT);Serial.println(analogRead(A0));
 analogReference(INTERNAL);Serial.println(analogRead(A0));
 analogReference(EXTERNAL);Serial.println(analogRead(A0));
#ifdef ARDUINO_AVR_NANO
 Serial.println(analogRead(A6));Serial.println(analogRead(A7));
#endif
}
void loop(){}
