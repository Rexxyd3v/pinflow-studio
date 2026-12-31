// Only flag common external libraries. Platform and local headers can be
// resolved by compiler search paths that Arduino CLI does not enumerate.
export function unlistedLibraries(headers:string[],installed:string[]){
  const available=new Set(installed);
  return [...new Set(headers)].filter(h=>/^(?:Adafruit_[\w]+|Ultrasonic|ArduinoJson|LiquidCrystal_I2C|DFRobotDFPlayerMini|DHT|DHT_U|HX711|Keypad|ESP32Servo|IRremote|OneWire|DallasTemperature)\.h(?:pp)?$/.test(h)&&!available.has(h));
}
export function buildAdvice(log:string){
  if(/multiple definition of|redefinition of/.test(log))return {message:'A symbol is defined twice. Check duplicate sketch tabs and move shared definitions out of headers.'};
  if(/undefined reference to/.test(log))return {message:'The linker could not find a definition. Check function signatures, source files and linked libraries.'};
  if(/expected .;. before/.test(log))return {message:'Check the previous statement for a missing semicolon.'};
  if(/no matching function for call/.test(log))return {message:'Compare the argument types and count with the library signatures below.'};
  const missing=/fatal error:\s*([^:\r\n]+?): No such file or directory/i.exec(log);
  if(missing){
    const header=missing[1].trim();
    return {header,message:header+' is missing. Check the project folder and library installation. If already installed, check for missing files or dependencies.'};
  }
  if(/text section exceeds|sketch too big/i.test(log))return {message:'Sketch exceeds flash capacity. Reduce embedded data or choose a board with more flash.'};
  if(/data section exceeds|region .data. overflowed/i.test(log))return {message:'Insufficient RAM. Reduce global arrays and buffers.'};
  if(/expected .}. at end of input/.test(log))return {message:'An opening brace is unmatched. Check the end of the last function.'};
  if(/has no member named/.test(log))return {message:'Check the selected board, installed library version and method spelling.'};
  if(/was not declared in this scope/.test(log))return {message:'Check spelling, declaration order and required headers.'};
}
