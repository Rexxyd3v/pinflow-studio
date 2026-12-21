void setup(){
  Serial.begin(115200);
  Serial.println("BENCH READY");
  pinMode(2,OUTPUT);
}
void loop(){
  digitalWrite(2,HIGH);
  delay(200);
  digitalWrite(2,LOW);
  delay(200);
}
