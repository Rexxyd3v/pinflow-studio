// DFRobot DFPlayer Mini DFR0299, Arduino Uno R3 / classic Nano
// 5V -> VCC, GND -> GND, D10 <- TX, D11 -> 1k resistor -> RX.
// Mini speaker between SPK1 and SPK2. Neither speaker lead connects to GND.
// Insert a microSD with one MP3 into DFPlayer. Install DFRobotDFPlayerMini.
#include <SoftwareSerial.h>
#include <DFRobotDFPlayerMini.h>

SoftwareSerial port(10, 11);
DFRobotDFPlayerMini player;

void setup() {
  Serial.begin(115200);
  port.begin(9600);
  if (!player.begin(port)) {
    Serial.println(F("Check DFPlayer power, card and UART"));
    return;
  }
  player.volume(16);
  player.play(1);
}

void loop() {}
