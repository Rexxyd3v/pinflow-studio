// PinFlow 2WD Robot Car, Arduino Uno with L9110S at 115200 baud.
// Right IA/IB = D3/D4, left IA/IB = D5/D7. Use a separate motor supply and common ground.
const byte rightA = 3, rightB = 4, leftA = 5, leftB = 7;
unsigned long lastCommand = 0;
char active = 'S';

void drive(char cmd) {
  digitalWrite(leftA, cmd == 'F' || cmd == 'R');
  digitalWrite(leftB, cmd == 'B');
  digitalWrite(rightA, cmd == 'F' || cmd == 'L');
  digitalWrite(rightB, cmd == 'B');
  active = cmd;
  lastCommand = millis();
}

void setup() {
  pinMode(leftA, OUTPUT);
  pinMode(leftB, OUTPUT);
  pinMode(rightA, OUTPUT);
  pinMode(rightB, OUTPUT);
  drive('S');
  Serial.begin(115200);
}

void loop() {
  while (Serial.available()) {
    char cmd = Serial.read();
    if (cmd == '\n' || cmd == '\r') continue;
    if (cmd == 'F' || cmd == 'B' || cmd == 'L' || cmd == 'R') drive(cmd);
    else drive('S');
  }
  if (active != 'S' && millis() - lastCommand >= 500) drive('S');
}
