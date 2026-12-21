#include <BluetoothSerial.h>
BluetoothSerial bt;
void setup(){
  Serial.begin(115200);
  bt.begin("PinFlow-QA");
  Serial.println("BT READY");
}
void loop(){
  if(bt.available()){
    int value=bt.read();
    bt.write(value);
    Serial.write(value);
  }
  delay(2);
}
