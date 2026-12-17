export function armController(pins:readonly number[]){
  return String.raw`/*
 * Arm Control - 4 DOF arm controller
 * Arduino Uno / classic Nano, Servo library, serial 115200 baud.
 * Joint order: base, shoulder, elbow, claw.
 * Use an external servo supply matched to your servos; share Arduino GND.
 * Calibrate pins, limits, home and claw positions before attaching linkages.
 * The initial 90 degree command can move the arm immediately on power-up.
 *
 * Newline-delimited commands:
 *   90,90,90,90  -> set four targets atomically (clamped to joint limits)
 *   w/s shoulder, a/d base, q/e elbow (2 degree steps)
 *   c toggle claw, u open claw, r home, x hold current commanded position
 *   ? configuration + target angles (also host heartbeat)
 * Replies: CONFIG:min[4]|max[4]|home[4]|open,closed
 *          ANGLES:base,shoulder,elbow,claw (targets, not measured feedback)
 * Direct mode writes each target as soon as a complete command is received.
 * Host silence > 2500 ms holds the last commanded angle, not a measured position.
 * A servo may finish traveling to that angle after hold. No position feedback.
 * Hold maintains servo torque. It is not an electrical emergency stop.
 */
#include <Servo.h>
#include <stdlib.h>
#include <ctype.h>
#include <string.h>

const byte JOINT_COUNT = 4;
const byte SERVO_PINS[JOINT_COUNT] = {${pins.join(', ')}};
const int MIN_ANGLE[JOINT_COUNT] = {0, 0, 0, 0};
const int MAX_ANGLE[JOINT_COUNT] = {180, 180, 180, 180};
const int HOME_ANGLE[JOINT_COUNT] = {90, 90, 90, 90};
const int CLAW_OPEN = 0;
const int CLAW_CLOSED = 90;
const int KEY_STEP = 2;
const unsigned long HOST_TIMEOUT_MS = 2500;

Servo servos[JOINT_COUNT];
int currentAngles[JOINT_COUNT];
int targets[JOINT_COUNT];
char commandBuffer[64];
byte commandLength = 0;
bool overflowed = false;
bool hostActive = false;
unsigned long lastHost = 0;

int bounded(int value, byte joint) {
  return constrain(value, MIN_ANGLE[joint], MAX_ANGLE[joint]);
}
void printValues(const int values[]) {
  for (byte i = 0; i < JOINT_COUNT; ++i) {
    if (i) Serial.print(',');
    Serial.print(values[i]);
  }
}
void reportAngles() {
  Serial.print(F("ANGLES:")); printValues(targets); Serial.println();
}
void reportConfig() {
  Serial.println(F("FIRMWARE:ARM_CONTROL_DIRECT_V2"));
  Serial.print(F("CONFIG:")); printValues(MIN_ANGLE); Serial.print('|');
  printValues(MAX_ANGLE); Serial.print('|'); printValues(HOME_ANGLE);
  Serial.print('|'); Serial.print(bounded(CLAW_OPEN, 3)); Serial.print(',');
  Serial.println(bounded(CLAW_CLOSED, 3));
}
void holdPosition() {
  for (byte i = 0; i < JOINT_COUNT; ++i) targets[i] = currentAngles[i];
}
bool parseAngles(const char *text, int parsed[]) {
  // Parse the entire command before changing any joint. Reject partial/extra data.
  const char *cursor = text;
  for (byte i = 0; i < JOINT_COUNT; ++i) {
    while (isspace(static_cast<unsigned char>(*cursor))) ++cursor;
    if (!isdigit(static_cast<unsigned char>(*cursor))) return false;
    char *end;
    long value = strtol(cursor, &end, 10);
    if (value < 0 || value > 180) return false;
    while (isspace(static_cast<unsigned char>(*end))) ++end;
    if (i < JOINT_COUNT - 1) {
      if (*end != ',') return false;
      cursor = end + 1;
    } else if (*end != '\0') return false;
    parsed[i] = bounded(static_cast<int>(value), i);
  }
  return true;
}
void handleCommand(char *command) {
  bool valid = true;
  if (strlen(command) == 1) {
    switch (tolower(static_cast<unsigned char>(command[0]))) {
      case '?': reportConfig(); break;
      case 'a': targets[0] = bounded(targets[0] - KEY_STEP, 0); break;
      case 'd': targets[0] = bounded(targets[0] + KEY_STEP, 0); break;
      case 'w': targets[1] = bounded(targets[1] + KEY_STEP, 1); break;
      case 's': targets[1] = bounded(targets[1] - KEY_STEP, 1); break;
      case 'q': targets[2] = bounded(targets[2] + KEY_STEP, 2); break;
      case 'e': targets[2] = bounded(targets[2] - KEY_STEP, 2); break;
      case 'u': targets[3] = bounded(CLAW_OPEN, 3); break;
      case 'c': targets[3] = bounded(abs(targets[3] - CLAW_OPEN) <= abs(targets[3] - CLAW_CLOSED) ? CLAW_CLOSED : CLAW_OPEN, 3); break;
      case 'r': for (byte i = 0; i < JOINT_COUNT; ++i) targets[i] = bounded(HOME_ANGLE[i], i); break;
      case 'x': holdPosition(); break;
      default: valid = false;
    }
  } else {
    int parsed[JOINT_COUNT];
    valid = parseAngles(command, parsed);
    if (valid) for (byte i = 0; i < JOINT_COUNT; ++i) targets[i] = parsed[i];
  }
  if (valid) {
    // No interpolation, movement timer, or delay between command and Servo.write.
    for (byte i = 0; i < JOINT_COUNT; ++i) {
      if (currentAngles[i] == targets[i]) continue;
      currentAngles[i] = targets[i];
      servos[i].write(currentAngles[i]);
    }
    lastHost = millis(); hostActive = true; reportAngles();
  } else Serial.println(F("ERROR:Invalid command"));
}
void setup() {
  Serial.begin(115200);
  for (byte i = 0; i < JOINT_COUNT; ++i) {
    currentAngles[i] = targets[i] = bounded(HOME_ANGLE[i], i);
    servos[i].write(currentAngles[i]);
    servos[i].attach(SERVO_PINS[i]);
  }
  Serial.println(F("READY:ARM_CONTROL_DIRECT_V2"));
  reportConfig(); reportAngles();
}
void loop() {
  // Bound serial work per loop so malformed traffic cannot starve motion/watchdog.
  byte budget = 64;
  while (Serial.available() && budget--) {
    char incoming = static_cast<char>(Serial.read());
    if (incoming == '\r') continue;
    if (incoming == '\n') {
      if (overflowed) Serial.println(F("ERROR:Command too long"));
      else if (commandLength) { commandBuffer[commandLength] = '\0'; handleCommand(commandBuffer); }
      commandLength = 0; overflowed = false;
    } else if (!overflowed) {
      if (incoming == '\0' || commandLength >= sizeof(commandBuffer) - 1) overflowed = true;
      else commandBuffer[commandLength++] = incoming;
    }
  }
  const unsigned long now = millis();
  if (hostActive && now - lastHost > HOST_TIMEOUT_MS) {
    holdPosition(); hostActive = false; reportAngles();
  }
}`;
}
