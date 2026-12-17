// PinFlow ESP32 QEMU integration fixture. See tests/espBoardFixture.ts for the nets.
#include <ESP32Servo.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

Servo joint;
LiquidCrystal_I2C lcd(0x27, 16, 2);

void setup() {
  Serial.begin(115200);
  pinMode(18, OUTPUT);
  pinMode(19, INPUT);
  pinMode(13, INPUT_PULLUP);
  pinMode(27, OUTPUT);
  digitalWrite(27, HIGH);
  analogWrite(25, 128);
  analogWrite(32, 64);
  analogWrite(33, 192);
  joint.attach(23, 544, 2400);
  joint.write(90);
  tone(26, 440);

  Wire.begin(21, 22);
  lcd.init();
  lcd.backlight();
  byte bar[8] = {30,30,30,30,30,30,30,30};
  lcd.createChar(0, bar);
  lcd.setCursor(0, 0);
  lcd.print("PinFlow");
  lcd.setCursor(0, 1);
  lcd.print("QEMU");
}

void loop() {
  int button = digitalRead(13);
  if (button == LOW) {
    joint.write(0);
    digitalWrite(27, LOW);
    noTone(26);
    lcd.setCursor(4, 1);
    lcd.write((uint8_t)0);
  }
  digitalWrite(18, HIGH);
  delayMicroseconds(12);
  digitalWrite(18, LOW);
  unsigned long width = pulseIn(19, HIGH, 30000);
  Serial.printf("ADC=%u BUTTON=%d US=%lu LIGHT=%u\n",
                analogRead(34), button, width, analogRead(35));
  delay(500);
}
