#include <SD.h>

// Reader A on D10, reader B on D9. Both share D11, D12 and D13.
bool probe(byte cs, char expected) {
  if (!SD.begin(cs)) return false;
  File id = SD.open("ID.TXT");
  bool ok = id && id.read() == expected;
  id.close();
  if (expected == 'A' && ok) {
    // FILE_WRITE appends even after seek. Open for random access instead.
    File data = SD.open("BLOCK.BIN", O_READ | O_WRITE);
    const byte patch[] = { 42, 0, 255, 13, 10 };
    ok = data && data.size() == 1024 && data.seek(510)
      && data.write(patch, sizeof(patch)) == sizeof(patch);
    data.flush();
    data.close();
    data = SD.open("BLOCK.BIN");
    ok = ok && data.size() == 1024 && data.seek(509) && data.read() == 253;
    for (byte i = 0; i < sizeof(patch); i++) ok = ok && data.read() == patch[i];
    ok = ok && data.position() == 515 && data.read() == 3;
    data.close();
    const char* names[] = {"LONGNAME.TXT", "LONGNA~1.TXT"};
    for (byte i = 0; i < 2; i++) {
      File alias = SD.open(names[i]);
      ok = ok && alias && alias.read() == '1' + i;
      alias.close();
    }
  }
  SD.end();
  return ok;
}

void setup() {
  Serial.begin(115200);
  pinMode(9, OUTPUT);
  pinMode(10, OUTPUT);
  digitalWrite(9, HIGH);
  digitalWrite(10, HIGH);
  if (!probe(10, 'A')) Serial.println("A FAIL");
  else if (!probe(9, 'B')) Serial.println("B FAIL");
  else Serial.println("PASS");
}
void loop() {
  if (Serial.available()) {
    char expected = Serial.read();
    Serial.println(probe(9, expected) ? "SWAP PASS" : "SWAP FAIL");
  }
}
