import assert from 'node:assert/strict';
import test from 'node:test';
import {CPU,usart0Config} from 'avr8js';
import {createUnoUart} from '../src/boards/avr/uno.ts';

const {UCSRA,UCSRB,UDR,rxCompleteInterrupt}=usart0Config;

test('full-duplex Uno preserves each unread digit across transmit interrupt changes',()=>{
  const cpu=new CPU(new Uint16Array(64));
  const uart=createUnoUart(cpu);
  const enabled=0x98; // RX interrupt, receiver and transmitter
  cpu.writeData(UCSRB,enabled);
  for(const byte of Buffer.from('121,90,150,90\n')){
    uart.writeByte(byte,true);
    cpu.writeData(UCSRA,0x42);
    cpu.writeData(UCSRB,enabled|0x20);
    cpu.writeData(UCSRB,enabled);
    assert.ok(cpu.data[UCSRA]&0x80);
    assert.equal(cpu.nextInterrupt,rxCompleteInterrupt);
    assert.equal(cpu.readData(UDR),byte);
    assert.equal(cpu.data[UCSRA]&0x80,0);
    assert.equal(cpu.nextInterrupt,-1);
  }
});

test('disabling the Uno receiver clears a pending receive interrupt',()=>{
  const cpu=new CPU(new Uint16Array(64));
  const uart=createUnoUart(cpu);
  cpu.writeData(UCSRB,0x98);
  uart.writeByte(65,true);
  cpu.writeData(UCSRB,0x08);
  assert.equal(cpu.data[UCSRA]&0x80,0);
  assert.equal(cpu.nextInterrupt,-1);
});
