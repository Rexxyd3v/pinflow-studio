#include <Servo.h>

// PinFlow Studio: 4-DOF Robot Arm, default layout and reset boxes.
// D3 base, D5 shoulder, D6 elbow, D9 gripper. Simulation coordinates only.
Servo base, shoulder, elbow, claw;
const byte OPEN = 0, CLOSED = 90, UP = 125, DOWN = 0, FOLDED = 55;
const byte laneAngle[] = {14, 40, 66, 90, 114};

// Keep actual commanded angles for the next pickup, including random offsets.
byte lane[3] = {2, 3, 4};
byte direction[3] = {66, 90, 114};
byte reach[3] = {90, 90, 90};
int previous = -1;

void moveTo(Servo &motor, int target) {
  int start = motor.read();
  if (start == target) return;
  int steps = (abs(target - start) + 3) / 4;
  for (int i = 1; i <= steps; ++i) {
    motor.write(start + (long)(target - start) * i / steps);
    delay(20);
  }
  delay(140);
}

void setup() {
  Serial.begin(115200);
  randomSeed(analogRead(A0) ^ micros());
  claw.attach(9);     claw.write(OPEN);
  elbow.attach(6);    elbow.write(UP);
  shoulder.attach(5); shoulder.write(FOLDED);
  base.attach(3);     base.write(90);
  delay(1200);
}

void transfer(byte box) {
  // Two empty lanes are always available. All five face away from the
  // breadboard or stop short of it, including the full width of a box.
  byte dest;
  do {
    dest = random(5);
  } while (dest == lane[0] || dest == lane[1] || dest == lane[2]);

  byte nextBase = laneAngle[dest] + random(-1, 2);
  byte nextReach = random(62, 131);
  Serial.print("Box "); Serial.print(box + 1);
  Serial.print(" -> base "); Serial.print(nextBase);
  Serial.print(", shoulder "); Serial.println(nextReach);

  moveTo(base, direction[box]);
  moveTo(shoulder, reach[box]);
  moveTo(elbow, DOWN);
  moveTo(claw, CLOSED);
  delay(150);

  // Raise the box before swinging across the other boxes.
  moveTo(elbow, UP);
  moveTo(shoulder, FOLDED);
  moveTo(base, nextBase);
  moveTo(shoulder, nextReach);
  moveTo(elbow, DOWN);
  moveTo(claw, OPEN);
  delay(200);

  lane[box] = dest;
  direction[box] = nextBase;
  reach[box] = nextReach;
  moveTo(elbow, UP);
  moveTo(shoulder, FOLDED);
  delay(250);
}

void loop() {
  // Move every box once per round in a random order.
  byte first;
  do { first = random(3); } while (first == previous);
  byte second = (first + random(1, 3)) % 3;
  byte third = 3 - first - second;
  transfer(first);
  transfer(second);
  transfer(third);
  previous = third;
}
