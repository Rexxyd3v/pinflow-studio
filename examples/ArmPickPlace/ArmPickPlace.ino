#include <Servo.h>
#include <math.h>

// PinFlow 4-DOF Robot Arm example, with the boxes in their reset positions.
// Joint order: base, shoulder, elbow, gripper.
Servo joint[4];
const byte pins[4] = {3, 5, 6, 9};
int angle[4] = {90, 55, 150, 0};

const byte BASE = 0;
const byte SHOULDER = 1;
const byte ELBOW = 2;
const byte GRIPPER = 3;

const int OPEN = 0;
const int CLOSED = 90;
const int LIFT = 150;
const int RETRACT = 55;
const int PICKUP = 0;
const int STEP_MS = 5;       // Previously 15 ms per degree.
const int SETTLE_MS = 100;

// Remember BOTH direction and reach, starting at Reset boxes positions.
// Memory lasts until reset; boxes moved by hand need Reset boxes + restart.
struct BoxPosition {
  int base;
  int shoulder;
};
// Explicit declarations keep Arduino's generated prototypes after the type.
float distanceBetween(BoxPosition a, BoxPosition b);
bool chooseDestination(byte box, BoxPosition &chosen);
void transferBox(BoxPosition from, BoxPosition to);
BoxPosition boxPosition[3] = {{66, 90}, {90, 90}, {114, 90}};
int lastBox = -1;

// Match the PinFlow linkage at elbow 0. Coordinates are in millimetres.
float pickupRadius(int shoulder) {
  float lift = 1.33f + .42f * (shoulder - 90) * PI / 180.0f;
  float wristY = 66 + 84 * sin(lift);
  float pitch = max(-.22f - .32f * PI / 2, asin((77 - wristY) / 104));
  return 72 - 84 * cos(lift) + 104 * cos(pitch);
}

float distanceBetween(BoxPosition a, BoxPosition b) {
  float ra = pickupRadius(a.shoulder);
  float rb = pickupRadius(b.shoulder);
  float delta = (a.base - b.base) * PI / 180.0f;
  return sqrt(max(0.0f, ra * ra + rb * rb - 2 * ra * rb * cos(delta)));
}

bool chooseDestination(byte box, BoxPosition &chosen) {
  for (byte attempt = 0; attempt < 80; attempt++) {
    BoxPosition candidate = {(int)random(14, 167), (int)random(50, 136)};
    if (distanceBetween(candidate, boxPosition[box]) < 40) continue;
    bool clear = true;
    for (byte other = 0; other < 3; other++) {
      if (other != box && distanceBetween(candidate, boxPosition[other]) < 40) {
        clear = false;
        break;
      }
    }
    if (clear) {
      chosen = candidate;
      return true;
    }
  }
  return false;
}

void moveJoint(byte index, int target) {
  target = constrain(target, 0, 180);
  while (angle[index] != target) {
    angle[index] += target > angle[index] ? 1 : -1;
    joint[index].write(angle[index]);
    delay(STEP_MS);
  }
  delay(SETTLE_MS);
}

void transferBox(BoxPosition from, BoxPosition to) {
  // Approach with open jaws, above the other cartons.
  moveJoint(GRIPPER, OPEN);
  moveJoint(ELBOW, LIFT);
  moveJoint(SHOULDER, RETRACT);
  moveJoint(BASE, from.base);
  moveJoint(SHOULDER, from.shoulder);
  moveJoint(ELBOW, PICKUP);

  // Grab before lifting; keep the jaws closed during transport.
  moveJoint(GRIPPER, CLOSED);
  delay(150);
  moveJoint(ELBOW, LIFT);
  // Fold in for travel, rotate, then extend to the remembered/new reach.
  moveJoint(SHOULDER, RETRACT);
  moveJoint(BASE, to.base);
  moveJoint(SHOULDER, to.shoulder);

  // Lower to the table before releasing, then withdraw vertically.
  moveJoint(ELBOW, PICKUP);
  moveJoint(GRIPPER, OPEN);
  delay(200);
  moveJoint(ELBOW, LIFT);
  moveJoint(SHOULDER, RETRACT);
}

void setup() {
  Serial.begin(115200);
  randomSeed(analogRead(A0) ^ micros());
  for (byte i = 0; i < 4; i++) {
    joint[i].attach(pins[i]);
    joint[i].write(angle[i]);
  }
  delay(1500);
  Serial.println("Random pick-and-place ready");
}

void loop() {
  byte box = lastBox < 0 ? random(3) : (lastBox + 1 + random(2)) % 3;
  BoxPosition destination;
  if (!chooseDestination(box, destination)) {
    delay(500);
    return;
  }

  Serial.print("Box ");
  Serial.print(box + 1);
  Serial.print(": ");
  Serial.print(boxPosition[box].base);
  Serial.print('/');
  Serial.print(boxPosition[box].shoulder);
  Serial.print(" -> ");
  Serial.print(destination.base);
  Serial.print('/');
  Serial.println(destination.shoulder);

  transferBox(boxPosition[box], destination);
  // Future pickups use this new location, rather than the original one.
  boxPosition[box] = destination;
  lastBox = box;
  delay(250);
}
