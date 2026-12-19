// DFRobot DFPlayer Mini DFR0299, Arduino Uno R3 / classic Nano
// 5V -> VCC, GND -> GND, D10 <- TX, D11 -> 1k resistor -> RX.
// Mini speaker between SPK1 and SPK2. Neither speaker lead connects to GND.
// Insert a microSD with one MP3 into DFPlayer. Install DFRobotDFPlayerMini.
#include <SoftwareSerial.h>
#include <DFRobotDFPlayerMini.h>

SoftwareSerial port(10, 11);
DFRobotDFPlayerMini player;

// Button A1 to D2 and B1 to GND.
const byte button = 2;
bool ready = false, started = false, paused = false;
bool previous = HIGH, stable = HIGH;
unsigned long changed = 0;

void setup() {
  pinMode(button, INPUT_PULLUP);
  Serial.begin(115200);
  port.begin(9600);
  if (!player.begin(port)) {
    Serial.println(F("Check DFPlayer power, card and UART"));
    return;
  }
  player.volume(16);
  ready = true;
  Serial.println(F("Press to play"));
}

void loop() {
  if (!ready) return;
  if (player.available() && player.readType() == DFPlayerPlayFinished) {
    started = paused = false;
  }
  bool level = digitalRead(button);
  if (level != previous) {
    previous = level;
    changed = millis();
  }
  if (stable == level || millis() - changed < 35) return;
  stable = level;
  if (stable == HIGH) return;
  if (!started) {
    player.play(1);
    started = true;
    Serial.println(F("Playing"));
  } else if (paused) {
    player.start();
    paused = false;
    Serial.println(F("Resumed"));
  } else {
    player.pause();
    paused = true;
    Serial.println(F("Paused"));
  }
}
