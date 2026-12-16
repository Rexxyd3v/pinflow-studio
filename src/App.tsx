import * as Blockly from 'blockly';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import lcdProject from '../examples/uno-lcd.pinflow.json';
import blink from '../examples/uno-led-blink.pinflow.json';
import {espRobot} from './espRobot';
import {robotCircuit,robotSketch} from './robotArm';
import {WebPreview} from './WebPreview';

import {isEsp} from './espPins.ts';
import nanoBlink from '../examples/arduino-nano-blink.pinflow.json';
import wifiBlink from '../examples/nodemcu-esp8266-v2-blink.pinflow.json';
import devKitBlink from '../examples/esp32-devkit-blink.pinflow.json';
import nodeBlink from '../examples/nodemcu-32s-blink.pinflow.json';
import { boards,isAvr } from './boards.ts';
import type { BoardId } from './boards.ts';
import { desktop, message, native } from './desktop.ts';
import type { Build, Port, Toolchain } from './desktop.ts';
import { BlockLibrary, Editor, fitBlocks } from './Editor.tsx';
import { CodeLibrary, Source } from './Code.tsx';
import { LibraryManager } from './LibraryManager.tsx';
import { ProjectMenu } from './ProjectMenu.tsx';
import { Appearance, OutputDivider } from './Workbench.tsx';
import { Inspector } from './Circuit.tsx';
import { useSimulation, elapsed } from './useSimulation.ts';
import { LibraryBig, CircuitBoard, Blocks, Check, ChevronDown, ChevronUp, CircleCheck, CodeXml, Cpu, Link2, PanelLeft, PanelRight, Play, RefreshCw, Square, Terminal, Upload, X } from 'lucide-react';
import {cppWorkspace,cppLibraries} from './cppImport.ts';
import { generate } from './generator.ts';
import { createProject, maxProjectBytes, parseProject, projectFilename, restoreProject, serializeProject } from './projects.ts';
import type { Project } from './projects.ts';
import { emptyBench, initial, lcdExample, restoreBench, recoveryBench, rememberBench, partCount, kindOf, type Layout } from './bench';
import { SerialMonitor } from './SerialMonitor.tsx';

const Bench = lazy(()=>import('./Bench.tsx'));

const tabs = [
  ['build', 'Build output'], ['serial', 'Serial monitor'], ['upload', 'Upload logs'],
] as const;
const modes = [['circuit', 'Circuit', CircuitBoard], ['blocks', 'Blocks', Blocks], ['code', 'Code', CodeXml]] as const;
type Mode = typeof modes[number][0];
function blinkProject() {
  const project = parseProject(JSON.stringify(blink));
  const loop = project.workspace.blocks.blocks.find((b: {type: string}) => b.type === 'pf_loop');
  if (loop) {
    const shortWindow = window.innerHeight < 700;
    loop.x = shortWindow ? 345 : 40;
    loop.y = shortWindow ? 40 : 210;
  }
  return project;
}
type Tab = typeof tabs[number][0];
const capped = (previous: string, line: string) => (previous + line).slice(-150000);
const wifiIndex='https://arduino.esp8266.com/stable/package_esp8266com_index.json';
const espIndex = 'https://espressif.github.io/arduino-esp32/package_esp32_index.json';

export function App() {
  const canvas = useRef<Blockly.WorkspaceSvg | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const changeCounter = useRef(0);
  const created = useRef(new Date().toISOString());
  const [librariesOpen,setLibrariesOpen]=useState(false);
  const [draft,setDraft]=useState<string>();

  const [preview,setPreview]=useState<'closed'|'visible'|'minimized'>('closed');
  const webOpen=preview==='visible';
  const [layout, setLayout] = useState(restoreBench);
  const [legacy,setLegacy]=useState<{backup?:Layout}>();
  const [projectEpoch, setProjectEpoch] = useState(0);
  const [revision, setRevision] = useState(0);
  const [name, setName] = useState(blink.name);
  const [board, setBoard] = useState<BoardId>('uno');
  const [file, setFile] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [fileBusy, setFileBusy] = useState(false);
  const [ports, setPorts] = useState<Port[]>([]);
  const [port, setPort] = useState('');
  const [portBusy, setPortBusy] = useState(false);
  const [connected, setConnected] = useState(false);
  const [toolchain, setToolchain] = useState<Toolchain | null>(null);
  const [toolBusy, setToolBusy] = useState(false);
  const [toolError, setToolError] = useState('');
  const [tab, setTab] = useState<Tab>('build');
  const [mode, setMode] = useState<Mode>('blocks');
  const [collapsed, collapse] = useState(()=>window.innerHeight < 630);
  const [showInspector, toggleInspector] = useState(()=>window.innerWidth>=1020);
  const [showLibrary, toggleLibrary] = useState(true);
  const [pin, setPin] = useState('13');
  const benchOpen=mode==='circuit';
  const [circuitSerial,showCircuitSerial]=useState(false);
  const [circuitIssue,setCircuitIssue]=useState('');
  const [dc,setDC]=useState(false);
  const [digital,setDigital]=useState(false);
  useEffect(()=>{setDC(false)},[benchOpen,board]);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [buildLog, setBuildLog] = useState('');
  const [uploadLog, setUploadLog] = useState('');
  const [busy, setBusy] = useState<'compile' | 'upload' | ''>('');
  const [compiled, setCompiled] = useState<{ board: BoardId; source: string; build: Build } | null>(null);

  useEffect(() => {
    const wide = window.matchMedia('(min-width: 1020px)');
    const adjust = () => toggleInspector(wide.matches);
    wide.addEventListener('change', adjust);
    return () => wide.removeEventListener('change', adjust);
  }, []);

  useEffect(() => {
    if (window.innerWidth < 1020) toggleInspector(false);
  }, [mode]);

  const changed = useCallback(() => {
    changeCounter.current += 1;
    setDirty(true);
    setRevision((previous) => previous + 1);
  }, []);

  const onReady = useCallback((workspace: Blockly.WorkspaceSvg) => {
    canvas.current = workspace;
    Blockly.Events.disable();
    try {
      restoreProject(workspace, blinkProject());
    } finally {
      Blockly.Events.enable();
    }
    requestAnimationFrame(()=>fitBlocks(workspace));
    setRevision((previous) => previous + 1);
    workspace.addChangeListener((event) => {
      if (!event.isUiEvent && event.type !== Blockly.Events.FINISHED_LOADING) changed();
    });
  }, [changed]);

  const generated=useMemo(()=>canvas.current?generate(canvas.current,board):undefined,[board,revision]);
  const result=useMemo(()=>draft===undefined?generated:{
    code:draft, diagnostics:[], pins:{}, libraries:cppLibraries(draft)
  },[draft,generated]);
  const canUpload = Boolean(desktop && result?.code && !result.diagnostics.some(d=>d.severity==='error') && port);
  const sim = useSimulation(board, result?.code ?? '', layout, simulationFirmware);
  const probe = { board, sim, pin, setPin, pins: result?.pins ?? {} };
  const filename = projectFilename(name).replace(/\.pinflow\.json$/, '.ino').replaceAll(' ', '_');
  const diagnostics = result?.diagnostics ?? [];
  const errors = diagnostics.filter(note=>note.severity==='error');
  const isCurrent = compiled?.source===result?.code && compiled?.board===board;

  function focusBlock(id: string) {
    setMode('blocks');
    requestAnimationFrame(() => {
      const workspace = canvas.current;
      workspace?.getToolbox()?.clearSelection();
      workspace?.centerOnBlock(id);
      workspace?.getBlockById(id)?.select();
    });
  }

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((mode === 'blocks' || mode === 'circuit') && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        toggleLibrary(true);
        requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.library input[type=search]')?.select());
        return;
      }
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase()!=='s') return;
      event.preventDefault();
      if (!fileBusy && !busy && !event.repeat) void save(event.shiftKey);
    };
    document.addEventListener('keydown',key);
    return () => document.removeEventListener('keydown',key);
  });

  const refreshPorts = useCallback(async () => {
    if (!desktop) return;
    setPortBusy(true);
    try {
      const found = await native.ports();
      setPorts(found);
      setPort((current) => found.some((item) => item.name === current) ? current : found.length === 1 ? found[0].name : '');
      return found;
    } catch (failure) {
      setError(message(failure));
    } finally {
      setPortBusy(false);
    }
  }, []);

  const refreshToolchain = useCallback(async () => {
    if (!desktop) return;
    setToolBusy(true);
    setToolError('');
    try {
      const found = await native.toolchain();
      setToolchain(found);
      return found;
    } catch (failure) {
      setToolchain(null);
      setToolError(message(failure));
    } finally {
      setToolBusy(false);
    }
  }, []);

  useEffect(() => {
    refreshPorts();
    refreshToolchain();
  }, [refreshPorts, refreshToolchain]);

  useEffect(() => {
    if (!desktop && dirty) {
      const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
      window.addEventListener('beforeunload', warn);
      return () => window.removeEventListener('beforeunload', warn);
    }
  }, [dirty]);

  function editCircuit(next:Layout) {
    setLegacy(undefined);
    setLayout(next);
    changeCounter.current += 1;
    setDirty(true);
  }

  useEffect(()=>{
    // Never cache a built-in fallback as if it were the user's design.
    if(layout!==initial || projectEpoch>0) rememberBench(layout);
  },[layout,projectEpoch]);

  function load(project: Project, path: string | null, text: string) {
    const workspace = canvas.current;
    if (!workspace) throw new Error('The Blockly workspace is still starting.');
    const oldState = Blockly.serialization.workspaces.save(workspace);
    Blockly.Events.disable();
    try {
      restoreProject(workspace, project);
    } catch (failure) {
      Blockly.serialization.workspaces.load(oldState, workspace);
      throw failure;
    } finally {
      Blockly.Events.enable();
    }
    sim.stop();
    setDC(false);
    const generatedCode=generate(workspace,project.board).code;
    const pendingCode=project.code===generatedCode?undefined:project.code;
    setDraft(pendingCode);
    setLegacy(project.circuit===undefined?{backup:recoveryBench()}:undefined);
    setPreview('closed');
    setLayout(project.circuit ?? emptyBench());
    setProjectEpoch(epoch=>epoch+1);
    const design=project.circuit && partCount(project.circuit)>0?project.circuit:undefined;
    const editingCode=pendingCode!==undefined && project.view!=='circuit';
    setMode(editingCode?'code':design?'circuit':project.view??'blocks');
    setPin('13');
    requestAnimationFrame(()=>fitBlocks(workspace));
    setName(project.name);
    setBoard(project.board);
    setFile(path);
    created.current = project.metadata.createdAt;
    changeCounter.current += 1;
    setRevision((value) => value + 1);
    setCompiled(null);
    setDirty(false);
    setStatus(design?text+' · '+partCount(design)+' parts · '+design.wires.length+' wires':text);
    setError('');
    setTab('build');
    setBuildLog('');
    setUploadLog('');
  }

  function mayReplace() {
    return !dirty || window.confirm('Discard the current unsaved changes?');
  }

  function robotExample(target:BoardId){
    if(locked || active || !mayReplace())return;
    try{
      const {code,circuit}=target==='uno'||target==='nano'
        ? {code:robotSketch,circuit:robotCircuit(target==='nano')} : espRobot(target);
      load({...createProject('Robot Arm USB',target,cppWorkspace(code)),
        code,circuit,view:'circuit'},null,'Robot Arm USB');
      setPreview('visible');
    }catch(e){setError(message(e))}
  }

  function newProject() {
    if (mayReplace()) load({...createProject('Untitled', board),circuit:emptyBench()}, null, 'New project');
  }

  function loadExample(example: "lcd"|"espDev"|"nodeMcu"|"espLcd"|"nodeLcd"|"nano"|"nodeWifi"|"nanoLcd"|"wifiLcd") {
    if(fileBusy || busy || sim.starting || !mayReplace()) return false;
    try {
      const lcdBoard=example==='nanoLcd'?'nano':example==='wifiLcd'?'nodeWifi':example==='espLcd'?'espDev':example==='nodeLcd'?'nodeMcu':undefined;
      const project=parseProject(JSON.stringify(example==='lcd'||lcdBoard?lcdProject:example==='nano'?nanoBlink:example==='nodeWifi'?wifiBlink:example==='espDev'?devKitBlink:nodeBlink));
      if(example==='lcd'||lcdBoard) project.circuit=lcdExample(lcdBoard);
      if(example==='nodeMcu') project.board='nodemcu';
      if(lcdBoard) {
        project.board=lcdBoard==='nano'?'nano':lcdBoard==='nodeWifi'?'esp8266':lcdBoard==='nodeMcu'?'nodemcu':'esp32';
        project.boardConfiguration={fqbn:boards[project.board].fqbn};
        project.name=lcdBoard==='nano'?'Arduino Nano LCD':lcdBoard==='nodeWifi'?'ESP8266 V2 LCD':lcdBoard==='espDev'?'ESP32 DevKit LCD':'NodeMCU LCD';
      }
      load({...project,view:'circuit'},null,project.name+' · Run simulation');
      setPin(isAvr(project.board)?'13':example==='nodeWifi'?'5':'2');
      setDC(false);
      setMode('circuit');
      return true;
    } catch(failure) {setError(message(failure));return false;}
  }

  function openExample() {
    if (!mayReplace()) return;
    try {
      load({...blinkProject(),circuit:initial}, null, 'Opened Uno LED Blink example');
    } catch (failure) {
      setError(message(failure));
    }
  }

  async function openProject() {
    if (!mayReplace()) return;
    setError('');
    if (!desktop) {
      fileInput.current?.click();
      return;
    }
    setFileBusy(true);
    try {
      const opened = await native.open();
      if (opened) load(parseProject(opened.contents), opened.path, 'Project opened');
    } catch (failure) {
      setError(message(failure));
    } finally {
      setFileBusy(false);
    }
  }

  async function openBrowserFile(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0];
    event.target.value = '';
    if (!selected) return;
    try {
      if (selected.size > maxProjectBytes) throw new Error('Project files are limited to 2 MB.');
      load(parseProject(await selected.text()), null, 'Project opened');
    } catch (failure) {
      setError(message(failure));
    }
  }

  function applyDraft() {
    if(draft===undefined) return true;
    const workspace=canvas.current;
    if(!workspace) return false;
    const previous=Blockly.serialization.workspaces.save(workspace);
    Blockly.Events.disable();
    try {
      Blockly.serialization.workspaces.load(cppWorkspace(draft),workspace,{recordUndo:false});
      const roundTrip=generate(workspace,board);
      if(roundTrip.code!==draft) throw new Error('The converted sketch differs from the source. Your code is still in the editor.');
      workspace.clearUndo();
      setDraft(undefined);
      setError('');
      setRevision(value=>value+1);
      setStatus('Code applied to Blocks');
      requestAnimationFrame(()=>fitBlocks(workspace));
      return true;
    } catch(failure) {
      Blockly.serialization.workspaces.load(previous,workspace,{recordUndo:false});
      setError(message(failure));
      return false;
    } finally {
      Blockly.Events.enable();
    }
  }

  function editCode(source:string) {
    setDraft(source===generated?.code?undefined:source);
    changed();
  }

  function openMode(next:Mode) {
    if(next===mode || (next==='blocks' && !applyDraft())) return;
    setMode(next);
  }

  async function save(as: boolean) {
    const workspace = canvas.current;
    if (!workspace) return;
    setError('');
    setFileBusy(true);
    const counter = changeCounter.current;
    try {
      const generation=generate(workspace,board);
      const project={
        ...createProject(name,board,Blockly.serialization.workspaces.save(workspace),generation,created.current),
        circuit:layout,
        code:draft ?? generation.code,
        view:mode,
      };
      if(draft!==undefined) project.requiredLibraries=cppLibraries(draft);
      const contents = serializeProject(project);
      const filename = projectFilename(project.name);
      const summary=partCount(layout)+' parts · '+layout.wires.length+' wires';
      if (desktop) {
        const saved = await native.save(as ? null : file, filename, contents);
        if (!saved) return;
        setFile(saved);
        setStatus('Saved · '+summary);
      } else {
        const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setStatus('Exported · '+summary);
      }
      if (counter === changeCounter.current) {
        setName(project.name);
        setDirty(false);
      }
    } catch (failure) {
      setError(message(failure));
    } finally {
      setFileBusy(false);
    }
  }

  async function compile() {
    if (!canvas.current) return;
    const current = draft===undefined?generate(canvas.current,board):{code:draft,diagnostics:[]};
    setError('');
    setCompiled(null);
    setTab('build');
    collapse(false);
    if (!current.code) {
      setBuildLog(current.diagnostics.map(({ severity, message: detail }) => `${severity}: ${detail}`).join('\n'));
      setStatus(draft!==undefined?'Enter an Arduino sketch first.':'Fix the block errors before compiling.');
      return;
    }
    setBusy('compile');
    setBuildLog(current.diagnostics.map(({ message: detail }) => `Warning: ${detail}\n`).join(''));
    setStatus('Compiling…');
    try {
      const built = await native.compile(board, current.code, (line) => setBuildLog((previous) => capped(previous, line)));
      setCompiled({ board, source: current.code, build: built });
      setBuildLog((previous) => capped(previous, `\nBuild succeeded. Firmware files\n${built.artifacts.join('\n')}\n`));
      setStatus('Build succeeded');
      return built;
    } catch (failure) {
      setBuildLog((previous) => capped(previous, `\n${message(failure)}\n`));
      setStatus('Build failed');
    } finally {
      setBusy('');
      refreshToolchain();
    }
  }

  async function simulationFirmware() {
    const current = compiled && compiled.board === board && compiled.source === result?.code;
    const build = current ? compiled.build : await compile();
    return build?.unoHex;
  }

  async function upload() {
    if (!canUpload || locked || sim.starting) return;
    const startedAt=changeCounter.current;
    // Upload always belongs to the source and target currently selected.
    const ready=compiled && compiled.source===result?.code && compiled.board===board ? compiled.build : await compile();
    if(!ready) return;
    if(changeCounter.current!==startedAt) {
      setStatus('Project changed during compilation. Click Upload to build the latest code.');
      return;
    }
    sim.stop();
    setDC(false);
    setError('');
    setBusy('upload');
    setTab('upload');
    collapse(false);
    setUploadLog('');
    setStatus(`Uploading to ${port}…`);
    try {
      if (connected) {
        await native.serialDisconnect();
        setConnected(false);
        setUploadLog('Serial Monitor disconnected for upload.\n');
      }
      await native.upload(board, port, ready.id, (line) => setUploadLog((previous) => capped(previous, line)));
      setUploadLog((previous) => capped(previous, '\nUpload succeeded.\n'));
      setStatus(`Upload succeeded on ${port}`);
    } catch (failure) {
      setUploadLog((previous) => capped(previous, `\n${message(failure)}\n`));
      setStatus('Upload failed');
    } finally {
      setBusy('');
      refreshPorts();
    }
  }

  const selectedPort = ports.find((item) => item.name === port);
  const portPlaceholder = !desktop ? 'Windows app only'
    : portBusy ? 'Detecting ports…' : ports.length ? 'Select a port' : 'No ports detected';
  const core = toolchain?.[isAvr(board)?'uno':board==='esp8266'?'esp8266':'esp32'];
  const install = board==='esp8266'? `arduino-cli core update-index --additional-urls ${wifiIndex}\narduino-cli core install esp8266:esp8266 --additional-urls ${wifiIndex}`
    : isAvr(board) ? 'arduino-cli core update-index\narduino-cli core install arduino:avr'
    : `arduino-cli core update-index --additional-urls ${espIndex}\narduino-cli core install esp32:esp32 --additional-urls ${espIndex}`;

  const coreLabel = !desktop ? 'Browser preview' : toolBusy ? 'Checking Arduino CLI…'
    : core ? boards[board].core + ' ' + core : toolchain ? 'Board core missing' : 'Toolchain unavailable';
  const locked = fileBusy || !!busy;
  const active=dc||sim.running;
  const issue=benchOpen && circuitIssue;
  const usesSerial=/\bSerial\s*\./.test(result?.code??'');
  const visibleParts=Object.keys(layout.parts).filter(k=>!layout.parts[k].hidden).map(kindOf);
  const espOnly=(visibleParts.some(isEsp)||visibleParts.includes('nano')) && !visibleParts.includes('uno');
  const powerOnly=benchOpen && (board!=='uno'?!!sim.unavailable:espOnly || (!digital && !usesSerial) || !!sim.unavailable);
  function toggleRun() {
    if(dc) setDC(false);
    else if(sim.running) sim.stop();
    else if(powerOnly) setDC(true);
    else void sim.start();
  }
  const openBlocks = () => openMode('blocks');
  return (
    <main>
      <header className="topbar">
        <div className="identity">
          <img className="logo" src="/pinflow.svg" alt="" width="29" height="29" />
          <strong>PinFlow <span>Studio</span></strong>
          <ProjectMenu name={name} rename={v=>{setName(v);changed();}} dirty={dirty} locked={locked}
            create={newProject} open={openProject} example={openExample} save={save} />
          <input ref={fileInput} type="file" accept=".json,application/json" onChange={openBrowserFile} hidden />
        </div>
        <nav className="modes" aria-label="Workspace">
          {modes.map(([id,label,Icon])=><button key={id} aria-pressed={mode===id} onClick={()=>openMode(id)}>
            <Icon />{label}</button>)}
        </nav>
        <div className="actions">
          <div className="action-group">
            <button aria-label="Arduino Library Manager" title={desktop?'Arduino Library Manager':'Open the Windows app to manage Arduino libraries'}
              disabled={!desktop||locked||sim.starting} onClick={()=>setLibrariesOpen(true)}><LibraryBig/><span>Libraries</span></button>
            <button onClick={compile} disabled={!desktop||locked||sim.starting} title={desktop?'Compile sketch':'Compile in Windows app'} aria-label="Compile">
              <Check /><span>{busy==='compile'?'Compiling…':'Compile'}</span></button>
            <button onClick={upload} disabled={!desktop||locked||!canUpload||sim.starting} aria-label="Upload" title={canUpload?'Compile current code and upload to '+port:desktop?'Select a port and enter valid code':'Open the Windows app to upload'}
              ><Upload /><span>{busy==='upload'?'Uploading…':'Upload'}</span></button>
          </div>
          <button className="primary" onClick={toggleRun}
            title={active?'Stop simulation':powerOnly?'Simulate DC power without compiling':sim.unavailable || (!isAvr(board)?'Run GPIO preview':'Run AVR firmware')}
            aria-label={active?'Stop simulation':'Run simulation'}
            disabled={sim.starting || (!active && ((!powerOnly && !!sim.unavailable)||locked))}>
            {active?<Square fill="currentColor" />:<Play fill="currentColor" />}
            {active?'Stop':sim.starting?'Starting…':'Run'}{!sim.starting && <span> simulation</span>}
          </button>
        </div>
      </header>

      {librariesOpen && <LibraryManager close={()=>setLibrariesOpen(false)} required={result?.libraries??[]}
        architecture={boards[board].core.split(':')[1]} onInstalled={()=>setCompiled(null)}/>}

      {legacy && <div className="circuit-recovery" role="status">
        <span>This file has no circuit. {legacy.backup?'The last local design may belong to another project.':'No local design is available.'}</span>
        {legacy.backup && <button disabled={locked||active} onClick={()=>{
          editCircuit(legacy.backup!);
          setProjectEpoch(epoch=>epoch+1);
          setMode('circuit');
          setFile(null);
          setStatus('Local circuit attached · Save as a new project');
        }}>Attach local circuit ({partCount(legacy.backup)} parts, {legacy.backup.wires.length} wires)</button>}
        <button className="quiet" aria-label="Dismiss recovery" onClick={()=>setLegacy(undefined)}><X/></button>
      </div>}

      {(error || sim.error) && <div className="inline-error" role="alert">{error || sim.error}
        <button className="quiet" aria-label="Dismiss" onClick={()=>error?setError(''):sim.stop()}><X /></button></div>}

      <div className="web-layout" hidden={!benchOpen}>{benchOpen && <Suspense fallback={<div style={{flex:1}}>Loading circuit…</div>}>
        <Bench key={projectEpoch} layout={layout} setLayout={editCircuit} avrKey={sim.avrKey} pullups={sim.latest?.pullups} tx={sim.latest?.tx} rx={sim.latest?.rx} esp={sim.latest?.esp} buttons={sim.buttons} tones={sim.latest?.tones} pwm={sim.latest?.pwm} setWiring={sim.setWiring} servoPulseUs={sim.latest?.servoPulseUs} frames={sim.latest?.lcd} setBus={sim.setBus} loadExample={loadExample} outputs={sim.latest?.outputs ?? 0} driven={sim.latest?.driven ?? 0} running={active} dc={dc}
          power={()=>setDC(!dc)} reportDigital={setDigital} reportIssue={setCircuitIssue} library={showLibrary&&!webOpen} inspector={showInspector&&!webOpen}/>
      </Suspense>}
        {preview!=='closed' && <WebPreview key={projectEpoch}
          hidden={!benchOpen || !webOpen || librariesOpen}
          minimize={()=>setPreview('minimized')} sim={sim} board={boards[board].name} example={robotExample} close={()=>setPreview('closed')}/>}
      </div>
      <div hidden={benchOpen && !circuitSerial} className={benchOpen?'circuit-terminal':'workspace'+(showInspector?' with-inspector':'')+(showLibrary?'':' no-library')}>
        <aside className="library" aria-label="Library" hidden={benchOpen || !showLibrary}>
          {mode==='blocks' && <BlockLibrary ws={canvas.current} focus={focusBlock} />}
          {mode==='code' && <CodeLibrary filename={filename} code={result?.code ?? ''} />}
        </aside>
        <div className="work-area">
          <section className="stage" aria-label="Editor" hidden={benchOpen}>
            <Editor onReady={onReady} active={mode==='blocks'} revision={revision} />
            {mode==='code' && <Source filename={filename} code={result?.code ?? ''} blocks={openBlocks} edit={editCode} pending={draft!==undefined} />}
          </section>

          <section className={benchOpen?'panels serial':'panels'+(collapsed?' folded':'')+(tab==='serial'?' serial':'')} aria-label="Outputs">
            <OutputDivider />
            <div className="tabs" role="tablist" aria-label="Output tabs" hidden={benchOpen}>
              <Terminal aria-hidden="true" />
              {tabs.map(([key,label])=><button key={key} id={'tab-'+key} role="tab" aria-controls={'panel-'+key}
                aria-selected={!collapsed && key===tab} onClick={()=>{setTab(key);collapse(false);}}>{label}</button>)}
              {isCurrent && <span className="passed"><CircleCheck />Build passed</span>}
              <button className="fold" aria-label={collapsed?'Show output':'Hide output'} onClick={()=>collapse(!collapsed)}>
                {collapsed?<ChevronUp />:<ChevronDown />}</button>
            </div>
            <div className="panel" role="tabpanel" id="panel-build" hidden={benchOpen||collapsed||tab!=='build'} aria-labelledby="tab-build">
              {diagnostics.length>0 && <ul className="diagnostics">{diagnostics.map((note,i)=><li className={note.severity} key={i}>
                <strong>{note.severity==='error'?'Error · ':'Warning · '}</strong>
                {note.blockId ? <button className="text-button" onClick={()=>focusBlock(note.blockId!)}>{note.message}</button> : note.message}
              </li>)}</ul>}
              <pre className="console-body" tabIndex={0}>{buildLog || toolError ||
                (!desktop ? 'Use the Windows app to compile, upload and simulate.' : toolchain && !core ? install :
                  errors.length ? 'Resolve the errors above before compiling.' : 'Ready to compile for '+boards[board].name+'.')}</pre>
            </div>
            <div className="panel" role="tabpanel" id="panel-upload" hidden={benchOpen||collapsed||tab!=='upload'} aria-labelledby="tab-upload">
              <pre className="console-body" tabIndex={0}>{uploadLog || 'Compile your sketch and select a serial port to upload.'}</pre>
            </div>
            <SerialMonitor sim={sim} circuit={benchOpen} hidden={benchOpen?!circuitSerial:collapsed || tab!=='serial'} lock={!!busy} port={port} connected={connected} setConnected={setConnected} />
          </section>
        </div>
        {!benchOpen && showInspector && <aside className="inspector"><Inspector probe={probe} /></aside>}
      </div>

      <footer>
        <button title="Toggle library" aria-label="Toggle library" aria-pressed={showLibrary} onClick={()=>{
          canvas.current?.getToolbox()?.clearSelection();
          toggleLibrary(!showLibrary);
        }}><PanelLeft /></button>
        {benchOpen && <button aria-pressed={webOpen}
          title={webOpen?'Minimize Web Preview':preview==='minimized'?'Restore Web Preview':'Open Web Preview'}
          onClick={()=>setPreview(webOpen?'minimized':'visible')}>Web Preview</button>}
        {benchOpen && <button id="circuit-serial" aria-expanded={circuitSerial} aria-controls="panel-serial"
          onClick={()=>showCircuitSerial(open=>!open)}><Terminal/>Serial monitor{circuitSerial?<ChevronDown/>:<ChevronUp/>}</button>}
        <div className="status" role="status" title={status || sim.unavailable || 'Ready'}>
          <i className={active?'dot lit':'dot'} />
          <span className="truncate">{dc?'DC simulation · No code':sim.latest?.esp?(sim.latest.loader?'Download mode · Reset board':board==='esp8266'?'ESP8266 GPIO preview':'ESP32 GPIO preview'):sim.running?'Simulation running':sim.starting?'Preparing simulation…':status || 'Ready'}</span>
          {sim.latest && (!showInspector || mode === 'circuit') && <code>{elapsed(sim.latest.ms)}</code>}
        </div>
        <button className={'health '+(issue||errors.length?'problem':'')} onClick={()=>{if(issue){toggleInspector(true);return;}if(benchOpen)openBlocks();setTab('build');collapse(false);}}>
          <CircleCheck />{issue?'Circuit fault':errors.length?errors.length+(errors.length===1?' error':' errors'):'No errors'}</button>
        <div className="hardware">
          <button className="core" title={(toolError||toolchain?.version||'')+' · Check toolchain'} disabled={!desktop||locked||toolBusy}
            onClick={()=>{setTab('build');collapse(false);refreshToolchain();}}>{coreLabel}</button>
          <label><Cpu /><select aria-label="Board" value={board} disabled={locked} onChange={e=>{
            setBoard(e.target.value as BoardId); setPin('13'); setStatus(''); setBuildLog(''); setUploadLog(''); changed();
          }}>{Object.entries(boards).map(([id,b])=><option key={id} value={id}>{b.name}</option>)}</select></label>
          <label><Link2 /><select aria-label="Port" value={port} disabled={!desktop||locked||connected||portBusy||!ports.length}
            title={selectedPort?.detail ?? (desktop?'Connect a board with a USB data cable and refresh ports.':'Open PinFlow Studio for Windows to use USB.')}
            onChange={e=>setPort(e.target.value)}>
            <option value="">{portPlaceholder}</option>
            {ports.map(p=><option key={p.name} value={p.name}>{p.name} · {p.detail}</option>)}
          </select></label>
          <button title="Refresh ports" aria-label="Refresh ports" onClick={refreshPorts} disabled={!desktop||locked||connected||portBusy}>
            <RefreshCw className={portBusy?'spin':''} /></button>
          <Appearance />
          <button title="Toggle inspector" aria-label="Toggle inspector" aria-pressed={showInspector} onClick={()=>toggleInspector(!showInspector)}><PanelRight /></button>
        </div>
      </footer>
    </main>
  );
}
