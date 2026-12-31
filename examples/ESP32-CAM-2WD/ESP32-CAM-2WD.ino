// AI Thinker ESP32-CAM + OV2640 + onboard microSD (1-bit mode).
// L9110S A-IA = GPIO12, B-IA = GPIO13, both IB inputs = GPIO4.
// The onboard white light shares GPIO4 and lights up in reverse.
// Join Rover-CAM, then open http://192.168.4.1/ in Web Preview.
#include <WiFi.h>
#include <WebServer.h>
#include <esp_camera.h>
#include <SD_MMC.h>
#include <mbedtls/base64.h>

WebServer server(80);
bool cardReady = false;
unsigned int photoNumber = 0;
unsigned long started = 0;
bool driving = false;
const char page[] PROGMEM = R"PAGE(
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">

<title>PinFlow | 2WD Controller</title>

<style>
*{box-sizing:border-box}
body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#101114;color:#f2f2f2;font:14px Arial,sans-serif;padding:clamp(8px,2vw,20px)}
.app{width:100%;max-width:480px}
.header,.status,.info,.camera-bar{display:flex;align-items:center;justify-content:space-between;gap:7px}
.header{margin-bottom:12px}
.brand{font-size:20px;font-weight:700;letter-spacing:-1px}
.brand span,.command{color:#a3e635}
.status,.info,.subtitle{color:#b0b0b9;font-size:12px}
.dot{width:8px;height:8px;border-radius:50%;background:#777}
.dot.connected{background:#a3e635;box-shadow:0 0 10px #a3e63580}
.panel{background:#191a1f;border:1px solid #292a30;border-radius:16px;overflow:hidden}
section{padding:14px}
h2{font-size:16px;margin:0 0 5px}
.subtitle{margin-bottom:12px}
.controls{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;max-width:260px;margin:auto}
button{font:inherit;font-weight:600;color:white;background:#24252b;border:1px solid #393a41;border-radius:9px;padding:8px 12px;cursor:pointer;touch-action:none;user-select:none}
button:focus-visible{outline:2px solid #a3e635;outline-offset:2px}
button:disabled{opacity:.55;cursor:default}
.control{height:clamp(42px,8vh,72px);border-radius:12px;font-size:25px;padding:0}
.control.active,.connect{background:#a3e635;color:#151515;border-color:#a3e635}
.stop{background:#392124;border-color:#603137;color:#ff7777;font-size:18px}
.info{margin-top:10px;font-size:11px;letter-spacing:.4px}
.command{font-weight:bold}
.camera-bar{font-size:12px;padding:9px 12px;border-bottom:1px solid #303037}
#message{overflow-wrap:anywhere}
#photo{white-space:nowrap}
figure{margin:0;position:relative;background:#090a0c}
img{display:block;width:100%;aspect-ratio:4/3;object-fit:contain;max-height:38dvh}
#expand{position:absolute;right:8px;bottom:8px;background:#101114c9;font-size:12px}
.wide figure{position:fixed;inset:0;z-index:2}
.wide img{height:100%;max-height:none}
.connect{width:100%;margin-top:8px}
@media(min-width:700px),(orientation:landscape) and (min-width:555px){
  .app{max-width:940px}
  .panel:not(.usb){display:grid;grid-template-columns:1.5fr 1fr;align-items:center}
  .camera-bar{border:0}
  img{max-height:68dvh}
  .panel.usb{max-width:420px;margin:auto}
  .control{height:clamp(44px,11vh,76px)}
}
</style>
</head>
<body>
<div class="app">
  <div class="header">
    <div class="brand">Pin<span>Flow</span> / 2WD</div>
    <div class="status"><i class="dot" id="dot"></i><span id="state">Connecting…</span></div>
  </div>
  <main class="panel" id="panel">
    <div id="camera">
      <figure><img id="view" alt="Camera feed"><button id="expand">Expand</button></figure>
      <div class="camera-bar"><output id="message">ESP32-CAM · Wi-Fi</output><button id="photo">Save photo</button></div>
    </div>
    <section>
      <div id="usb" hidden>
        <h2>Robot Controller</h2>
        <div class="subtitle">USB Serial · Arduino Uno · L9110S</div>
        <button class="connect" id="connectBtn">CONNECT USB</button>
        <hr style="border:0;border-top:1px solid #303037;margin:18px 0">
      </div>
      <h2>Movement</h2>
      <div class="subtitle">Hold a direction to move. Release to stop.</div>
      <div class="controls">
        <i></i><button class="control" aria-label="Forward" data-command="F">↑</button><i></i>
        <button class="control" aria-label="Left" data-command="L">←</button>
        <button class="control stop" aria-label="Stop" data-command="S">■</button>
        <button class="control" aria-label="Right" data-command="R">→</button>
        <i></i><button class="control" aria-label="Reverse" data-command="B">↓</button><i></i>
      </div>
      <div class="info"><span>COMMAND</span><span class="command" id="command">STOP</span></div>
      <div class="info"><span>WASD / ARROWS</span><span>SPACE TO STOP</span></div>
    </section>
  </main>
</div>
<script>
const el=id=>document.getElementById(id);
const usb=location.protocol==='file:' || location.hash==='#usb';
const controls=document.querySelectorAll('.control');
const names={F:'FORWARD',B:'REVERSE',L:'LEFT',R:'RIGHT',S:'STOP'};
const keys={w:'F',s:'B',a:'L',d:'R',arrowup:'F',arrowdown:'B',arrowleft:'L',arrowright:'R'};
let active='S',owner='',heartbeat,port,writer,sequence=0,driveSeq=0,inFlight=0;
const controllerId=Math.random().toString(36).slice(2,10);
function statusText(connected,label){
  el('state').textContent=label;
  el('state').dataset.live=String(connected);
  el('dot').classList.toggle('connected',connected);
}
function show(cmd){
  active=cmd;
  el('command').textContent=names[cmd];
  for(const b of controls)b.classList.toggle('active',cmd!=='S' && b.dataset.command===cmd);
}
// Serialize camera and SD work only. Steering commands carry a sequence so releases never wait for an old heartbeat.
let queue=Promise.resolve();
function schedule(task){
  const result=queue.then(task);
  queue=result.catch(()=>{});
  return result;
}
function request(path,options){
  return schedule(async()=>{
    const r=await fetch(path,options);
    const text=await r.text();
    if(!r.ok)throw Error(text);
    return text;
  });
}
async function send(cmd){
  const id=++driveSeq;
  inFlight=id;
  try{
    if(usb){
      if(writer)await writer.write(new TextEncoder().encode(cmd));
    }else{
      const path='/drive?dir='+cmd+'&from='+controllerId+'&seq='+id;
      const r=await fetch(path,{method:'POST',keepalive:cmd==='S'});
      await r.text();
      if(!r.ok)throw Error('Drive failed');
    }
  }catch(e){
    if(id!==driveSeq)return;
    clearInterval(heartbeat);
    owner='';
    show('S');
    statusText(false,'Drive unavailable');
    if(cmd!=='S')void send('S');
  }finally{if(inFlight===id)inFlight=0}
}
function stop(force=false){
  const moving=active!=='S';
  owner='';
  clearInterval(heartbeat);
  show('S');
  if(moving||force)send('S');
}
function start(cmd,id){
  if(cmd==='S')return stop(true);
  if(usb&&!writer)return;
  owner=id;
  show(cmd);
  send(cmd);
  clearInterval(heartbeat);
  heartbeat=setInterval(()=>{if(!inFlight&&active!=='S')send(active)},150);
}
for(const b of controls){
  b.oncontextmenu=e=>e.preventDefault();
  b.onpointerdown=e=>{
    if(e.button!==0)return;
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    start(b.dataset.command,e.pointerId);
  };
  b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>{
    if(owner===e.pointerId)stop();
  };
  if(b.dataset.command==='S')b.onclick=e=>{if(e.detail===0)stop(true)};
}
document.onkeydown=e=>{
  if(e.ctrlKey||e.altKey||e.metaKey)return;
  const cmd=keys[e.key.toLowerCase()]||(e.code==='Space'?'S':'');
  if(!cmd)return;
  e.preventDefault();
  if(!e.repeat)start(cmd,e.code);
};
document.onkeyup=e=>{if(owner===e.code)stop()};
window.onblur=window.onpagehide=()=>stop();
document.onvisibilitychange=()=>{if(document.hidden)stop()};
el('expand').onclick=()=>{stop();el('expand').textContent=document.body.classList.toggle('wide')?'Close':'Expand'};
el('photo').onclick=async()=>{
  stop();
  el('photo').disabled=true;
  try{el('message').textContent=await request('/photo',{method:'POST'})}
  catch{el('message').textContent='Save failed'}
  finally{el('photo').disabled=false}
};
// Pace against a rolling deadline so decode and timer jitter do not accumulate.
let deadline=performance.now();
async function frame(){
  let wait=0;
  if(!document.hidden)try{
    const jpeg=await request('/frame?n='+(++sequence),{cache:'no-store'});
    const view=el('view');
    view.decoding='async';
    view.src='data:image/jpeg;base64,'+jpeg;
    await view.decode();
    statusText(true,'Live');
  }catch{
    statusText(false,'Camera offline');
    wait=700;
  }
  const now=performance.now();
  // Absorb one late decode without letting a single slow frame shift every deadline.
  deadline=Math.max(now-1000/30,deadline+1000/30);
  if(document.hidden||wait)deadline=now+700;
  setTimeout(frame,Math.max(1,deadline-now));
}
async function disconnect(){
  clearInterval(heartbeat);
  owner='';show('S');
  const out=writer,device=port;
  writer=port=null;
  if(out){
    try{await out.write(new TextEncoder().encode('S'))}catch{}
    out.releaseLock();
  }
  if(device)await device.close().catch(()=>{});
  statusText(false,'Disconnected');
  el('connectBtn').textContent='CONNECT USB';
}
if(usb){
  el('camera').hidden=true;
  el('usb').hidden=false;
  el('panel').classList.add('usb');
  statusText(false,'Disconnected');
  const btn=el('connectBtn');
  if(!navigator.serial){btn.disabled=true;btn.textContent='WEB SERIAL NOT SUPPORTED'}
  navigator.serial?.addEventListener('disconnect',e=>{if(e.target===port)disconnect()});
  btn.onclick=async()=>{
    btn.disabled=true;
    try{
      if(port)return await disconnect();
      port=await navigator.serial.requestPort();
      await port.open({baudRate:115200});
      writer=port.writable.getWriter();
      statusText(true,'Connected');
      btn.textContent='DISCONNECT USB';
    }catch{await disconnect();statusText(false,'Connection failed')}
    finally{btn.disabled=false}
  };
}else frame();
</script>
</body>
</html>
)PAGE";

void motors(char command) {
  bool reverse = command == 'B';
  // Facing forward, channel A drives the right wheel and B the left.
  digitalWrite(12, command == 'F' || command == 'L' ? HIGH : LOW);
  digitalWrite(13, command == 'F' || command == 'R' ? HIGH : LOW);
  digitalWrite(4, reverse ? HIGH : LOW);
  driving = command != 'S';
  started = millis();
}

void drive() {
  // Reject reordered requests from this controller, including a stale
  // heartbeat arriving after STOP. Keep unnumbered clients compatible.
  static String controller;
  static long lastSeq = 0;
  String from = server.arg("from");
  long seq = server.arg("seq").toInt();
  if (from.length() && seq > 0) {
    if (from == controller && seq <= lastSeq) {
      server.send(200, "text/plain", "Ignored");
      return;
    }
    controller = from;
    lastSeq = seq;
  }
  String dir = server.arg("dir");
  char cmd = dir.length() == 1 ? dir[0] : 'S';
  if (dir == "forward") cmd = 'F';
  if (dir == "reverse") cmd = 'B';
  if (dir == "left") cmd = 'L';
  if (dir == "right") cmd = 'R';
  if (cmd != 'F' && cmd != 'B' && cmd != 'L' && cmd != 'R') cmd = 'S';
  motors(cmd);
  server.send(200, "text/plain", String(cmd));
}

// Live frames are transient. Only explicit snapshots go to the card.
void sendFrame() {
  camera_fb_t *frame = esp_camera_fb_get();
  if (!frame) {
    server.send(503, "text/plain", "Choose a camera");
    return;
  }
  size_t length = 0;
  size_t capacity = 4 * ((frame->len + 2) / 3) + 1;
  unsigned char *encoded = (unsigned char *)malloc(capacity);
  bool ok = encoded && !mbedtls_base64_encode(encoded, capacity, &length, frame->buf, frame->len);
  esp_camera_fb_return(frame);
  if (ok) server.send(200, "text/plain", (const char *)encoded);
  else server.send(503, "text/plain", "JPEG too large");
  free(encoded);
}

String photo() {
  if (!cardReady) return "No microSD";
  camera_fb_t *frame = esp_camera_fb_get();
  if (!frame) return "Choose a camera";
  char path[32];
  do {
    snprintf(path, sizeof(path), "/capture-%u.jpg", ++photoNumber);
  } while (SD_MMC.exists(path));
  File file = SD_MMC.open(path, FILE_WRITE);
  bool saved = file && file.write(frame->buf, frame->len) == frame->len;
  file.close();
  esp_camera_fb_return(frame);
  String result = saved ? String("Saved ") + path : String("Write failed");
  Serial.println(result);
  return result;
}

void setup() {
  Serial.begin(115200);
  pinMode(12, OUTPUT);
  pinMode(13, OUTPUT);
  pinMode(4, OUTPUT);
  motors('S');
  camera_config_t c = {};
  c.pin_pwdn = 32;
  c.pin_reset = -1;
  c.pin_xclk = 0;
  c.pin_sccb_sda = 26;
  c.pin_sccb_scl = 27;
  c.pin_d0 = 5;  c.pin_d1 = 18; c.pin_d2 = 19; c.pin_d3 = 21;
  c.pin_d4 = 36; c.pin_d5 = 39; c.pin_d6 = 34; c.pin_d7 = 35;
  c.pin_vsync = 25;
  c.pin_href = 23;
  c.pin_pclk = 22;
  c.xclk_freq_hz = 20000000;
  c.ledc_timer = LEDC_TIMER_0;
  c.ledc_channel = LEDC_CHANNEL_0;
  c.pixel_format = PIXFORMAT_JPEG;
  c.frame_size = FRAMESIZE_QVGA;
  c.jpeg_quality = 12;
  c.fb_count = 1;
  c.fb_location = CAMERA_FB_IN_DRAM;
  while (esp_camera_init(&c) != ESP_OK) {
    Serial.println("Check camera connection and power");
    delay(2000);
  }
  Serial.println("Camera ready");
  // Use 1-bit mode so the card does not share D1 with the flash on GPIO 4.
  cardReady = SD_MMC.begin("/sdcard", true);
  WiFi.softAP("Rover-CAM", "rover2026");
  Serial.println(WiFi.softAPIP());
  server.on("/", [](){ server.send(200, "text/html", page); });
  server.on("/frame", HTTP_GET, sendFrame);
  server.on("/drive", HTTP_POST, drive);
  server.on("/photo", HTTP_POST, [](){
    String result = photo();
    server.send(result.startsWith("Saved") ? 200 : 503, "text/plain", result);
  });
  server.begin();
}

void loop() {
  // A held control refreshes the command every 150 ms.
  if (driving && millis() - started >= 500) motors('S');
  server.handleClient();
  if (Serial.available() && Serial.read() == 'c') photo();
  delay(1);
}
