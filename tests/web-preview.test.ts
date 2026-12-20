import assert from 'node:assert/strict';
import test from 'node:test';
import {browserAddress} from '../src/preview/webProject.ts';

test('Browser opens public, loopback and LAN addresses',()=>{
  assert.equal(browserAddress(' example.org/app?q=1#led '),'https://example.org/app?q=1#led');
  assert.equal(browserAddress('localhost:8080/test'),'http://localhost:8080/test');
  assert.equal(browserAddress('192.168.4.1'),'http://192.168.4.1/');
  assert.equal(browserAddress('https://localhost:3000'),'https://localhost:3000/');
});
test('Browser rejects privileged URLs and embedded passwords',()=>{
  for(const raw of ['javascript:alert(1)','file:///C:/test','data:text/html,x','http://ipc.localhost','http://tauri.localhost./','https://me:secret@test.com','//invalid','']) assert.throws(()=>browserAddress(raw));
});

test('Web Preview searches for keywords and preserves direct addresses',()=>{
  for(const query of ['facebook','Facebook login','arduino & ESP32 + Servo']){
    const url=new URL(browserAddress(query));
    assert.equal(url.origin,'https://www.google.com');
    assert.equal(url.searchParams.get('q'),query);
  }
  assert.equal(browserAddress('facebook.com'),'https://facebook.com/');
  assert.equal(browserAddress('http://esp32/'),'http://esp32/');
  assert.equal(browserAddress('robot.local/status'),'http://robot.local/status');
});
