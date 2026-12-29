// Viewed face up, with the tail pointing towards the user. No common or power pin.
export const keypadLines = ['R1','R2','R3','R4','C1','C2','C3','C4'] as const;
export const keypadContacts = Array.from('123A456B789C*0#D', (glyph,i) => ({
  glyph, row: keypadLines[i >> 2], column: keypadLines[4 + i % 4],
  red: !/^[0-9]$/.test(glyph),
}));
export const keypadSocket = (line:typeof keypadLines[number]) => 'KEYPAD '+line;
export const keypadGeometry = {width:70, face:77, halfLength:81, pitch:2.54, socketY:1.65};
