import test from 'node:test';
import assert from 'node:assert/strict';
import {csvRows,checksum,writeChunk,planTransfer,sameRevision,validatePath,parseLog,isAppend} from '../src/storage/cardStorage.ts';
import {calculator,cellText,column,encodeRows} from '../src/storage/sheet.ts';
import {fatVolume,type CardWrite} from '../src/storage/sdSpi.ts';
import {dataStart,cluster} from '../src/storage/cardStorage.ts';

test('live log keeps complete rows and resumes split CRLF, numbers and quoted records',()=>{
  let state=parseLog('time,value\r\n1,2\r');
  const first=state.rows[0];
  let full='time,value\r\n1,2\r';
  for(const part of ['\n2,4','2\r\n3,"two\nlines"','"more"', '\n4,5\n']){
    full+=part;
    state=parseLog(part,',',state);
    assert.deepEqual(state.rows,csvRows(full));
    assert.equal(state.rows[0],first);
  }
  assert.equal(state.rows[2][1],'42');
  assert.equal(state.rows[3][1],'two\nlines"more');
  assert.equal(state.columns,2);
  assert.throws(()=>parseLog('5,"pending',',',state),/row 6/);
});
test('live logs only reuse verified appends from the same revision and volume',()=>{
  const base={card:'test',name:'temp.csv',size:5,modified:7,crc32:55};
  const more={...base,modified:8,size:10,crc32:79,appendBase:'7:5:55'};
  const last={...more,size:18,modified:9};
  assert.ok(isAppend(base,more)&&isAppend(more,last)&&isAppend(base,last));
  for(const diff of [{name:'log.csv'},{card:'other'},{appendBase:undefined},{size:4},{crc32:undefined}])
    assert.equal(isAppend(base,{...last,...diff}),false);
});

test('AVR FAT CRC remains correct across overwrite and unaligned append',async()=>{
  const bytes=new Uint8Array(740).fill(12);
  const blob=new Blob([bytes]);
  const commits:Omit<CardWrite,'card'>[]=[];
  const disk=fatVolume([{name:'DATA.CSV',size:bytes.length,crc32:await checksum(blob),blob,modified:1,
    read:i=>bytes.slice(i,i+512)}],f=>commits.push(f));
  const sector=dataStart+cluster;
  assert.ok(disk.write(sector,new Uint8Array(512).fill(45)));
  assert.ok(disk.write(sector+1,new Uint8Array(512).fill(24)));
  const root=disk(dataStart);
  new DataView(root.buffer).setUint32(28,900,true);
  assert.ok(disk.write(dataStart,root));
  assert.equal(commits.length,3);
  for(const commit of commits)assert.equal(commit.volumeCrc,await checksum(commit.blob));
});

test('SD chunk CRC matches fresh scan for overwrites, mixed extensions and appends',async()=>{
  let data=new Blob([new Uint8Array(1024*1024).fill(82)]);
  await checksum(data);
  for(const start of [0,1,2,333,65535,data.size-4,data.size+5]){
    data=await writeChunk(data,start,new Uint8Array([31,99,137,9,64,53,92,17,20]));
    assert.equal(await checksum(data),await checksum(data.slice()));
  }
  await assert.rejects(writeChunk(data,data.size+1,new Uint8Array()),/offset/);
});
test('file revisions stay stable during unrelated writes and detect replacement',()=>{
  const file={name:'audio.wav',card:'sd',size:34,modified:20,crc32:123};
  assert.ok(sameRevision(file,{...file}));
  for(const change of [{card:'other'},{name:'a'},{modified:21},{size:0},{crc32:567}])
    assert.ok(!sameRevision(file,{...file,...change}));
});
test('SD directory move and copy include nested items and guard against conflicts',()=>{
  const rows=['data/one.csv','data/a/two.txt','note.txt'].map(name=>({card:'sd',name,size:1,modified:0}));
  const move=(to:string,copy=false)=>planTransfer(rows,{from:'data',to,copy}).result.map(r=>r.name);
  assert.deepEqual(move('logs'),['note.txt','logs/one.csv','logs/a/two.txt']);
  assert.equal(move('logs',true).length,5);
  for(const to of ['DATA/child','note.txt','note.txt/sub','../a','a\\b','a//b'])assert.throws(()=>move(to));
  assert.throws(()=>validatePath('name.'));
});
test('CSV and TSV preserve empty strings, quotes and multiline fields and flag incomplete rows',()=>{
  for(const sep of [',','\t']){
    const rows=[['a','b'],['a,b','hey\t','"test"\nnext'],['']];
    assert.deepEqual(csvRows(encodeRows(rows,sep),sep),rows);
    assert.throws(()=>csvRows('1,2\n"oops',sep),/row 2/);
  }
  assert.equal(cellText(new Date('2026-04-01T08:00:03Z')),'2026-04-01 08:00:03');
});
test('spreadsheet numeric functions, references and invalid expressions',()=>{
  const calc=calculator([['2','3','=A1+B1*2','=SUM(A1:B2)','=AVG(A1:B2)','=MAX(A1:B2)-MIN(A1:B2)','=COUNT(A1:B2)'],
    ['4','5','=D2','=C2','=1/0','=alert(1)','=SUM(A1:XFD1000000)']]);
  assert.deepEqual([2,3,4,5,6].map(x=>calc(x,0)),['8','14','3.5','3','4']);
  assert.deepEqual([2,3,4,5,6].map(x=>calc(x,1)),['#CYCLE!','#CYCLE!','#DIV/0!','#REF!','#RANGE!']);
  assert.equal(column(26),'AA');
});
