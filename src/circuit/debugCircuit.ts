import {getSockets,kindOf,net,pin,type Layout} from './bench.ts';
import {logicId,logicChips} from '../electronics/logicIC.ts';
import {sensors} from '../electronics/sensors.ts';
import {connectedNet,type solveDC} from '../electronics/dc.ts';

export type Finding={part:string;pins:string[];reason:string;fix:string};

// Follow copper, switch contacts and solder joints. Don't infer continuity
// from equal voltages (two independent supplies can have the same voltage).
export function debugCircuit(layout:Layout,dc:ReturnType<typeof solveDC>){
  const findings:Finding[]=[];
  const groups=new Map<string,Set<string>>();
  function group(id:string){
    const root=net(id),cached=groups.get(root);
    if(cached)return cached;
    const nodes=connectedNet(dc.links,id);
    for(const n of nodes)groups.set(n,nodes);
    return nodes;
  }
  const grounds=new Set<Set<string>>(),power=new Set<Set<string>>();
  const seats=new Map<string,number>();
  for(const part of Object.values(layout.parts))if(!part.hidden)
    for(const hole of part.holes??[])seats.set(net(hole),(seats.get(net(hole))??0)+1);
  const sockets=getSockets(layout);
  const rails=new Map<string,Map<Set<string>,string>>();
  for(const {id,part} of sockets){
    if(layout.parts[part].hidden)continue;
    if(!['uno','nano','mega','unoWifi','espDev','espCam','wroomU','nodeMcu'].includes(kindOf(part)))continue;
    const rail=id.match(/(?:^| )(GND|5V|3V3|3\.3V) *\d*$/)?.[1];
    if(!rail)continue;
    const nodes=group(id);
    (rail==='GND'?grounds:power).add(nodes);
    if(!rails.has(part))rails.set(part,new Map());
    const seen=rails.get(part)!,other=seen.get(nodes);
    if(!other)seen.set(nodes,id);
    else if(!other.includes(rail)&&!findings.some(f=>f.part===part&&f.reason==='Supply short')){
      findings.push({part,pins:[other,id],reason:'Supply short',fix:'Separate these rails. Check jumpers and solder bridges.'});
    }
  }
  for(const [part,p] of Object.entries(layout.parts)){
    if(p.hidden)continue;
    const kind=kindOf(part);
    if(kind!=='led'&&kind!=='resistor')continue;
    const pins=p.holes??(kind==='led'?['LED +','LED −']:['R1 A','R1 B']).map(id=>pin(part,id));
    if(pins.length!==2)continue;
    const [a,b]=pins.map(group);
    if(a===b)findings.push({part,pins,reason:'Both legs on one net',fix:'Move one leg to a separate strip or remove the bypass.'});
    else if(kind==='led'&&((grounds.has(a)&&power.has(b))||dc.readings.some(r=>r.key===part&&r.state==='Reversed')))findings.push({part,pins,reason:'LED reversed across supply',fix:'Orient the anode toward positive and the cathode toward ground. Keep a resistor in series.'});
    else if(kind==='led'&&power.has(a)&&grounds.has(b))findings.push({part,pins,reason:'LED directly across supply',fix:'Add a current-limiting resistor in series.'});
    else {
      const open=pins.filter(id=>!dc.links.get(net(id))?.size&&(seats.get(net(id))??0)<2);
      if(open.length===1||p.holes&&open.length)findings.push({part,pins:open,reason:'Open lead',fix:'Connect the free leg to complete the path.'});
    }
  }
  for(const board of dc.protectedBoards)if(board.issue)findings.push({part:board.key,pins:[],reason:board.issue,fix:'Inspect board current and supply voltage. Disconnect excess loads.'});
  const short=/short circuit/i.test(dc.fault)&&findings.some(f=>f.reason==='Supply short'&&(!dc.faultSource||dc.faultSource===f.part));
  if(dc.fault&&!short&&!findings.some(f=>dc.fault.includes(f.reason)))findings.unshift({part:dc.faultSource??'',pins:[],reason:dc.fault,fix:'Check supply polarity, return paths and shared rails.'});
  // A supply trip invalidates downstream voltages. Show the cause first.
  if(dc.fault)return findings;
  for(const ic of dc.logicICs){
    const chip=logicChips[ic.kind];
    const ids=(ns:number[])=>ns.map(n=>layout.parts[ic.key].holes?.[chip.leads.indexOf(n)]??pin(ic.key,logicId(ic.kind,n)));
    if(ic.issue){
      const bad=/ · ([\d, ]+)$/.exec(ic.issue);
      findings.push({part:ic.key,pins:ids(bad?bad[1].split(',').map(Number):[chip.supply,chip.ground]),reason:ic.issue,
        fix:bad?'Check the input voltage and output load.':'Check IC orientation, supply voltage and ground.'});
    }else if(ic.floating.length)findings.push({part:ic.key,pins:ids(ic.floating),reason:'Floating inputs',fix:'Set a defined logic level. Use a pull-up or pull-down for switched inputs.'});
  }
  for(const ic of dc.logicICs){
    if(!ic.enabled||!logicChips[ic.kind].openDrain)continue;
    const outputs=ic.gates.filter(g=>g.drive==='Z'&&ic.levels[g.out]==='Z')
      .map(g=>layout.parts[ic.key].holes?.[logicChips[ic.kind].leads.indexOf(g.out)]??pin(ic.key,logicId(ic.kind,g.out)))
      .filter(id=>(dc.links.get(net(id))?.size??0)>(layout.parts[ic.key].holes?1:0)||(seats.get(net(id))??0)>1);
    if(outputs.length)findings.push({part:ic.key,pins:outputs,reason:'Open-drain output floating',
      fix:'Add a pull-up resistor from the output to a compatible logic supply.'});
  }
  const required:Record<string,string[]>={
    hxAmp:['DT','SCK'],motionImu:['SDA','SCL'],dhtBlue:['DOUT'],dhtWhite:['DATA'],dallas:['DQ']
  };
  for(const sensor of dc.sensorReadings){
    const spec=sensors[sensor.kind],p=layout.parts[sensor.key];
    if(!sensor.issue){
      const ids=required[sensor.kind]?.map(name=>p.holes?.[spec.pins.indexOf(name)]??pin(sensor.key,spec.id+' '+name));
      if(ids){
        const disconnected=ids.filter(id=>!dc.links.get(net(id))?.size&&(seats.get(net(id))??0)<2);
        const short=ids.length===2&&group(ids[0])===group(ids[1]);
        if(short||disconnected.length)findings.push({part:sensor.key,pins:short?ids:disconnected,
          reason:short?'Data and clock shorted':'Sensor signal disconnected',
          fix:short?'Use separate data and clock nets.':'Connect the signal to the controller pin used by the sketch.'});
      }
      continue;
    }
    const pins=spec.pins.flatMap((name,i)=>(
      sensor.issue.includes('overload')?sensor.outputs.some(o=>o.name===name&&Math.abs(o.ma)>(name==='E+'?30:25)):
      ['VCC','GND','E+','E-'].includes(name))?[p.holes?.[i]??pin(sensor.key,spec.id+' '+name)]:[]);
    findings.push({part:sensor.key,pins,reason:sensor.issue,fix:'Check the supply, common ground and sensor load.'});
  }
  // Address conflicts are scoped to a powered bus, not the entire project.
  const responders=new Map<Set<string>,Map<string,string>>();
  function checkAddress(part:string,pins:string[],address:number){
    const [data,clock,ground]=pins.map(group);
    if(data===clock||data===ground||clock===ground)return;
    let peers=responders.get(data);
    if(!peers)responders.set(data,peers=new Map());
    const identity=JSON.stringify([[...clock][0],[...ground][0],address]);
    const other=peers.get(identity);
    if(other)findings.push({part,pins:pins.slice(0,2),reason:'Shared I²C address 0x'+address.toString(16).toUpperCase(),
      fix:'Also used by '+other+'. Writes reach both devices. For independent control change one address and its sketch, or use separate buses.'});
    else peers.set(identity,part);
  }
  for(const d of dc.displays){
    const kind=kindOf(d.key);
    if(!d.power||d.issue||!['lcd','oled','pcaPwm'].includes(kind))continue;
    const prefix=kind==='lcd'?'LCD ':kind==='oled'?'OLED ':'PCA ';
    const pins=['SDA','SCL','GND'].map(n=>pin(d.key,prefix+n));
    checkAddress(d.key,pins,layout.parts[d.key].lcdAddress??(kind==='lcd'?39:kind==='oled'?60:64));
  }
  for(const {key,address} of dc.digital.imu??[]){
    const spec=sensors.motionImu;
    const pins=['SDA','SCL','GND'].map(n=>layout.parts[key].holes?.[spec.pins.indexOf(n)]??pin(key,spec.id+' '+n));
    checkAddress(key,pins,address);
  }
  for(const d of dc.displays)if(d.issue){
    const signal=/SDA|SCL|SPI|I²C/.test(d.issue);
    const pins=sockets.filter(s=>s.part===d.key&&(signal?/ (SDA|SCL|SCK|MOSI|CS|DC|RES)$/:/ (GND|VCC)$/).test(s.id)).map(s=>s.id);
    findings.push({part:d.key,pins,reason:d.issue,fix:signal?'Trace data and clock separately. Check the controller pin assignments and common ground.':'Check power, common ground and controller reset.'});
  }
  for(const r of [...dc.routes,...dc.wireLinks])if(r.issue){
    const reason=('address' in r?'I²C':'UART')+' · '+r.issue;
    if(!findings.some(f=>f.part===r.from&&f.reason===reason))
      findings.push({part:r.from,pins:[],reason,fix:'Check the connection to '+r.to+' and both board settings.'});
  }
  return findings;
}

// Identify one shortest physical path, excluding branches on the same net.
export function faultPath(layout:Layout,links:Map<string,Set<string>>,pins:string[]){
  const path=new Set<number>();
  if(pins.length!==2)return path;
  const [start,end]=pins.map(net);
  const parent=new Map([[start,start]]);
  for(const node of parent.keys()){
    if(parent.has(end))break;
    for(const next of links.get(node)??[])if(!parent.has(next))parent.set(next,node);
  }
  if(parent.has(end))for(let n=end;n!==start;){
    const prev=parent.get(n)!;
    const i=layout.wires.findIndex(w=>net(w.a)===prev&&net(w.b)===n||net(w.b)===prev&&net(w.a)===n);
    if(i>=0)path.add(i);
    n=prev;
  }
  return path;
}
