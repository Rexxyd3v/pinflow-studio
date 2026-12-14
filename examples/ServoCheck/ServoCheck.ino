#include <Servo.h>
Servo arm;
void setup() {
  arm.attach(9);
}
void loop() {
  arm.write(0); delay(1100);
  arm.write(90); delay(1100);
  arm.write(180); delay(1100);
}
