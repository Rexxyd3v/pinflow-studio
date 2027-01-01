import keypadSketch from '../examples/Uno-Keypad/Uno-Keypad.ino?raw';
import {irrigationExample} from './circuit/irrigation.ts';
import rainSketch from '../examples/Uno-Rain.ino?raw';
import {keypadExample,scaleExample,rainExample} from './circuit/bench.ts';
import scaleSketch from '../examples/Uno-HX711/Uno-HX711.ino?raw';
import routerSketch from '../examples/ESP32-Router/ESP32-Router.ino?raw';
import {routerDefaults} from './preview/radio/router.ts';
import {carExample} from './robotics/car.ts';
import wirelessExample from '../examples/esp32-wireless.pinflow.json';
import * as Blockly from 'blockly';
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import spiExample from '../examples/spi-hybrid.pinflow.json';
import wireExample from '../examples/i2c-esp.pinflow.json';
import hybridExample from '../examples/hybrid-uno-esp32.pinflow.json';
import lcdProject from '../examples/uno-lcd.pinflow.json';
import oledI2c from '../examples/OLED-I2C/OLED-I2C.ino?raw';
import oledSpi from '../examples/OLED-SPI/OLED-SPI.ino?raw';
import {oledExample} from './circuit/bench.ts';
import blink from '../examples/uno-led-blink.pinflow.json';
import {roverPreview} from './boards/esp/cameraBridge';
import {WebcamControl} from './boards/esp/CameraMonitor';
import usbRoverSketch from '../examples/Uno-2WD-USB/Uno-2WD-USB.ino?raw';
import lineSketch from '../examples/Uno-Line-Tracer/Uno-Line-Tracer.ino?raw';
import roverSketch from '../examples/ESP32-CAM-2WD/ESP32-CAM-2WD.ino?raw';
import {packProject,unpackProject} from './app/portable.ts';
import gestureSketch from '../examples/ESP32-CAM-Gestures/ESP32-CAM-Gestures.ino?raw';
import gestureLcdSketch from '../examples/ESP32-CAM-Gestures-LCD/ESP32-CAM-Gestures-LCD.ino?raw';
import cameraSketch from '../examples/ESP32-CAM/ESP32-CAM.ino?raw';
import {cameraKit,gestureLcdKit,place as placePart} from './circuit/bench';
import {mountedServos} from './robotics/armMount';
import {armCircuit,armSketch,jointNames} from './robotics/robotArm';
import {useConfirmation} from './app/ConfirmAction';
import {ReleaseNotice} from './app/ReleaseNotice';

import {blankSketch,boardFor,defaultKey,firstController,replacementController,hasSketch,tabKeys,tabLabel} from './editor/sketchTabs.ts';
import {partner,boardKey,pairingSketch} from './simulation/hybrid.ts';
import {isEsp} from './boards/esp/espPins.ts';
import nanoBlink from '../examples/arduino-nano-blink.pinflow.json';
import devKitBlink from '../examples/esp32-devkit-blink.pinflow.json';
import nodeBlink from '../examples/nodemcu-32s-blink.pinflow.json';
import r4Sketch from '../examples/UnoR4WiFi/UnoR4WiFi.ino?raw';
import { boards,isUnoFamily,supportedBoards } from './boards/boards.ts';
import type { BoardId } from './boards/boards.ts';
import { desktop, message, native } from './app/desktop.ts';
import type { Build, Port, Toolchain } from './app/desktop.ts';
import { BlockLibrary, Editor, fitBlocks } from './editor/Editor.tsx';
import { BuildLog, CodeLibrary, Source, revealLine } from './editor/Code.tsx';
import {buildAdvice,unlistedLibraries} from './editor/buildAdvice.ts';
import {buildStage,preparingBuild,type BuildStage} from './app/buildStage.ts';
import {EditorSessions} from './editor/documentHistory.ts';
import { ProjectMenu, type ExampleId } from './app/ProjectMenu.tsx';
import {Preferences,preferences,type KeyAction} from './app/Preferences.tsx';
import {loadVersion} from './app/projectHistory.ts';
import { Appearance, OutputDivider } from './app/Workbench.tsx';
import { Inspector } from './circuit/Circuit.tsx';
import { useSimulation, elapsed } from './simulation/useSimulation.ts';
import {useEspPreparation} from './boards/esp/useEspPreparation';
import type {CircuitNotice} from './circuit/circuitNotices';
import {StudioDialog,type Problem,type Command} from './editor/StudioDialog';
import { Scan,TriangleAlert,CircleAlert,Pause,Search, Globe, ArrowUpRight, Gauge, LibraryBig, CircuitBoard, Blocks, Check, ChevronDown, ChevronUp, CircleCheck, CodeXml, Cpu, Link2, PanelLeft, PanelRight, Play, RefreshCw, Square, Terminal, Upload, X } from 'lucide-react';
import {cppWorkspace,libraryNames} from './editor/cppImport.ts';
import {sketchSymbols} from './editor/cppSymbols.ts';
import {readSketchFolder,folderIndex,changeFile,type FileAction,type SketchFolder} from './editor/sketchFolder.ts';
import {useLibraryHeaders} from './editor/useCompletions.tsx';
import { generate } from './editor/generator.ts';
import { createProject, maxProjectBytes, parseProject, projectFilename, restoreProject, serializeProject } from './app/projects.ts';
import type { Project } from './app/projects.ts';
import { blankProject, previousSession, saveSession, saveBackground, readSession, startSession } from './app/session.ts';
import {useCircuitSession} from './circuit/useCircuitSession.ts';
import { emptyBench, pin as socketId, initial, powerExample, lcdExample, recoveryBench, rememberBench, partCount, kindOf, type Layout } from './circuit/bench';
import { SerialMonitor } from './simulation/SerialMonitor.tsx';

const Bench = lazy(()=>import('./circuit/Bench.tsx'));
const WebPreview=lazy(async()=>({default:(await import('./preview/WebPreview')).WebPreview}));
const LibraryManager=lazy(async()=>({default:(await import('./editor/LibraryManager')).LibraryManager}));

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
const espIndex = 'https://espressif.github.io/arduino-esp32/package_esp32_index.json';

function BoardOutput({text}:{text:string}){
  const view=useRef<HTMLPreElement>(null);
  const follow=useRef(true);
  useEffect(()=>{
    const el=view.current;
    if(!el)return;
    const scroll=()=>{if(follow.current)el.scrollTop=el.scrollHeight;};
    const observer=new ResizeObserver(scroll);
    observer.observe(el);
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    const el=view.current;
    if(el&&follow.current)el.scrollTop=el.scrollHeight;
  },[text]);
  return <pre ref={view} onScroll={({currentTarget:el})=>{
    if(el.clientHeight)follow.current=el.scrollHeight-el.clientHeight-el.scrollTop<5;
  }}>{text||'Waiting for data…'}</pre>;
}

export function App() {
  const {confirmAction,confirmation}=useConfirmation();
  const [updates,showUpdates]=useState(false);
  const [session] = useState(startSession);
  const boot = session.project;
  const canvas = useRef<Blockly.WorkspaceSvg | null>(null);
  const packInput=useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const changeCounter = useRef(0);
  const created = useRef(boot.metadata.createdAt);
  const [librariesOpen,setLibrariesOpen]=useState(false);
  const [librarySearch,setLibrarySearch]=useState('');
  const [libraryRevision,setLibraryRevision]=useState(0);
  const [draft,setDraft]=useState<string>();
  const [folder,setFolder]=useState<SketchFolder|undefined>(boot.folder);
  const [openPath,setOpenPath]=useState('');

  const [preview,setPreview]=useState<'closed'|'visible'|'minimized'>('closed');
  const webOpen=preview==='visible';
  const [oldBootloader,setOldBootloader]=useState(false);
  const [layout, setLayout] = useState(boot.circuit);
  const [legacy,setLegacy]=useState<{backup?:Layout}>();
  const circuitSession=useCircuitSession();
  const [projectEpoch, setProjectEpoch] = useState(0);
  const documents=useMemo(()=>new EditorSessions(),[projectEpoch]);
  const openFiles=useMemo(()=>new Map<string,string>(),[projectEpoch]);
  const [importRevision,bumpImport]=useState(0);
  const [revision, setRevision] = useState(0);
  const [name, setName] = useState(boot.name);
  const [part,setPart]=useState<string>(()=>boot.activePart??boardKey(layout,boot.board)??defaultKey(boot.board));
  const [sketches,setSketches]=useState<NonNullable<Project['sketches']>>(boot.sketches??{});
  const [pairOpen,setPairOpen]=useState(false);
  const [hybrid,setHybrid]=useState<Project['hybrid']>(boot.hybrid);
  const pairDialog=useRef<HTMLDialogElement>(null);
  const [board, setBoard] = useState<BoardId>(boot.board);
  const [file, setFile] = useState<string | null>(null);
  const [dirty, setDirty] = useState(session.dirty);
  const [fileBusy, setFileBusy] = useState(false);
  const [ports, setPorts] = useState<Port[]>([]);
  const [port, setPort] = useState('');
  const [portBusy, setPortBusy] = useState(false);
  const [connected, setConnected] = useState(false);
  const [toolchain, setToolchain] = useState<Toolchain | null>(null);
  const [toolBusy, setToolBusy] = useState(false);
  const [toolError, setToolError] = useState('');
  const [tab, setTab] = useState<Tab>('build');
  const [mode, setMode] = useState<Mode>(boot.view);
  const [collapsed, collapse] = useState(true);
  const [showInspector, toggleInspector] = useState(false);
  const [showLibrary, toggleLibrary] = useState(true);
  const [pin, setPin] = useState(isUnoFamily(boot.board)?'13':'2');
  const benchOpen=mode==='circuit';
  const [panel,setPanel]=useState<'library'|'all'|'part'|''>('library');
  const [snapshot,setSnapshot]=useState<{epoch:number;image:string}>();
  useEffect(()=>{setPanel(board==='esp32cam'&&name.startsWith('ESP32-CAM')?'all':'library')},[projectEpoch]);
  function changePanel(next:typeof panel){
    if(webOpen&&next==='part')return;
    if(webOpen&&next)setPreview('minimized');
    setPanel(previous=>next===''&&previous==='part'?'library':next);
  }
  const [circuitSerial,showCircuitSerial]=useState(false);
  const [focus,setFocus]=useState<{panel:typeof panel;library:boolean;inspector:boolean;serial:boolean;collapsed:boolean;web:boolean}>();
  // Explicitly opening a panel leaves focus mode. Restore the other panels
  // without hiding the one the user opened or reviving a closed preview.
  useLayoutEffect(()=>{
    if(!focus||!(panel||showLibrary||showInspector||circuitSerial||!collapsed||webOpen))return;
    if(!panel&&!webOpen)setPanel(focus.panel);
    if(focus.library)toggleLibrary(true);
    if(focus.inspector&&window.innerWidth>=1020)toggleInspector(true);
    if(focus.serial)showCircuitSerial(true);
    if(!focus.collapsed)collapse(false);
    if(focus.web&&!panel&&preview==='minimized')setPreview('visible');
    setFocus(undefined);
  },[focus,panel,showLibrary,showInspector,circuitSerial,collapsed,webOpen,preview]);
  function toggleFocus(){
    if(focus){
      setPanel(focus.panel);toggleLibrary(focus.library);toggleInspector(focus.inspector);
      showCircuitSerial(focus.serial);collapse(focus.collapsed);
      if(focus.web&&preview==='minimized')setPreview('visible');
      setFocus(undefined);
    }else{
      setFocus({panel,library:showLibrary,inspector:showInspector,serial:circuitSerial,collapsed,web:webOpen});
      setPanel('');toggleLibrary(false);toggleInspector(false);showCircuitSerial(false);collapse(true);
      if(webOpen)setPreview('minimized');
    }
  }
  const [circuitIssues,setCircuitIssue]=useState<CircuitNotice[]>([]);
  const [dc,setDC]=useState(false);
  const [restartId,restart]=useState(0);
  const [studioDialog,setStudioDialog]=useState<'commands'|'diagnostics'>();
  const [extraDialog,setExtraDialog]=useState<'settings'|'history'>();
  const [options,setOptions]=useState(preferences);
  useEffect(()=>{
    try{
      localStorage.setItem('pinflow.options',JSON.stringify(options));
      localStorage.setItem('pinflow.renderQuality',options.quality);
    }catch{/* preferences apply for this session */}
  },[options]);
  const [digital,setDigital]=useState(false);
  useEffect(()=>{setDC(false)},[benchOpen,board]);
  const [status, setStatus] = useState('');
  const [error, setError] = useState(session.warning??'');
  const [buildLog, setBuildLog] = useState('');
  const [staleDiagnostics,setStaleDiagnostics]=useState(false);
  const [attempt,setAttempt]=useState<{key:string;source:string;folder?:SketchFolder}>();
  const [uploadLog, setUploadLog] = useState('');
  const [busy, setBusy] = useState<'compile' | 'upload' | ''>('');
  const [compiled, setCompiled] = useState<{ board: BoardId; source: string; folder?:SketchFolder; build: Build } | null>(null);

  useEffect(() => {
    const wide = window.matchMedia('(min-width: 1020px)');
    const adjust = () => !wide.matches&&toggleInspector(false);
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
      restoreProject(workspace, boot);
      if (boot.code !== undefined && boot.code !== generate(workspace,boot.board).code) setDraft(boot.code);
    } finally {
      Blockly.Events.enable();
    }
    requestAnimationFrame(()=>fitBlocks(workspace));
    setRevision((previous) => previous + 1);
    workspace.addChangeListener((event) => {
      if (!event.isUiEvent && event.type !== Blockly.Events.FINISHED_LOADING) changed();
    });
  }, [changed, boot]);

  const generated=useMemo(()=>canvas.current?generate(canvas.current,board):undefined,[board,revision]);
  const sourceText=mode==='code'||draft!==undefined||folder ? draft??generated?.code??'' : '';
  const symbols=useMemo(()=>sketchSymbols(sourceText),[sourceText]);
  const extra=folder&&Object.hasOwn(folder.files,openPath)?folder.files[openPath]:undefined;
  const fileSymbols=useMemo(()=>extra===undefined?symbols:sketchSymbols(extra),[extra,symbols]);
  // While a secondary file is open, only that file changes in folder.files.
  // Re-index its siblings on navigation, import, load or main sketch changes.
  const otherSources=extra===undefined?folder:sourceText;
  const codeIndex=useMemo(()=>folder?folderIndex(folder,sourceText,extra===undefined?folder.main:openPath):undefined,
    [otherSources,part,projectEpoch,openPath]);
  const result=useMemo(()=>{
    const base=draft===undefined?generated:{code:draft,diagnostics:[],pins:{},libraries:libraryNames(symbols.headers)};
    return base&&codeIndex?{...base,libraries:libraryNames(codeIndex.libraries(fileSymbols.headers))}:base;
  },[draft,generated,symbols,fileSymbols,codeIndex]);
  const canUpload = Boolean(desktop && result?.code && !result.diagnostics.some(d=>d.severity==='error') && port);
  const currentKey=part;
  const candidate=partner(layout,board);
  const candidateKey=candidate?boardKey(layout,candidate):undefined;
  const pairKey=hybrid?.key??(hybrid?boardKey(layout,hybrid.board)??defaultKey(hybrid.board):undefined);
  const keys=tabKeys(layout,currentKey,[...Object.keys(sketches),...(pairKey?[pairKey]:[])]);
  function sourceFor(key:string){
    if(key===currentKey)return result?.code??'';
    return sketches[key]?.code??(key===pairKey?hybrid?.code:undefined)??blankSketch;
  }
  const present=(key:string)=>!!layout.parts[key]&&!layout.parts[key].hidden;
  const peer=hybrid?.enabled&&pairKey&&currentKey!==pairKey&&present(pairKey)&&present(currentKey)?{...hybrid,key:pairKey,code:sourceFor(pairKey)}:undefined;
  function updatePair(key:string,enabled:boolean){
    const target=boardFor(key);
    if(!target)return;
    const code=sketches[key]?.code??(key===pairKey?hybrid?.code:undefined)??pairingSketch;
    if(pairKey && pairKey!==key && !sketches[pairKey])setSketches({...sketches,[pairKey]:{code:sourceFor(pairKey)}});
    setHybrid({board:target,key,enabled,code});
    changed();
  }
  function switchSketch(key:string,view:Mode='code',removal=false){
    const ws=canvas.current;
    const target=boardFor(key);
    if(!target||!ws||busy||fileBusy)return;
    if(key===currentKey){openMode(view);return;}
    const previous=Blockly.serialization.workspaces.save(ws);
    const code=sourceFor(key);
    Blockly.Events.disable();
    try{
      Blockly.serialization.workspaces.load(sketches[key]?.workspace??cppWorkspace(code),ws,{recordUndo:false});
      const exact=generate(ws,target).code===code;
      if(view==='blocks'&&!exact) view='code';
      setDraft(exact?undefined:code);
      ws.clearUndo();
      const next:NonNullable<Project['sketches']>={...sketches,[currentKey]:{code:sourceFor(currentKey),workspace:previous,folder}};
      const incoming=sketches[key]?.folder;
      openFiles.set(currentKey,extra===undefined?'':openPath);
      const last=openFiles.get(key)??'';
      setFolder(incoming);
      setOpenPath(incoming&&Object.hasOwn(incoming.files,last)?last:'');
      setAttempt(undefined);setStaleDiagnostics(false);
      delete next[key];
      if(removal&&hybrid&&pairKey&&(key===pairKey||!present(pairKey)||isUnoFamily(target)===isUnoFamily(hybrid.board))){
        if(key!==pairKey&&!next[pairKey])next[pairKey]={code:sourceFor(pairKey)};
        setHybrid(undefined);
      }else if(hybrid&&isUnoFamily(board)!==isUnoFamily(target)){
        if(pairKey && pairKey!==key && !next[pairKey]) next[pairKey]={code:sourceFor(pairKey)};
        setHybrid({board,key:currentKey,code:sourceFor(currentKey),enabled:hybrid.enabled});
      }
      setSketches(next);
      setPart(key);setBoard(target);setMode(view);setPin(isUnoFamily(target)?'13':'2');
      setBuildLog('');setUploadLog('');setError('');setStatus('');
      changed();
      requestAnimationFrame(()=>fitBlocks(ws));
    }catch(e){
      Blockly.serialization.workspaces.load(previous,ws,{recordUndo:false});
      setError(message(e));
    }finally{Blockly.Events.enable();}
  }
  const mountedKeys=keys.filter(k=>layout.parts[k]&&!layout.parts[k].hidden);
  const sources=Object.fromEntries(keys.map(k=>[k,sourceFor(k)]));
  const folders=Object.fromEntries(keys.map(k=>[k,k===currentKey?folder:sketches[k]?.folder]));
  const sim=useSimulation(currentKey,sources,layout,simulationFirmware,
    line=>{
        if(staleDiagnostics&&/Compiling .+simulation firmware/.test(line)){setStaleDiagnostics(false);setBuildLog(line);}
        else setBuildLog(old=>capped(old,line));
      },projectEpoch,()=>setCompiled(null),dc,folders);
  const runKey=sim.focus;
  const scene=sim.frame;
  const mainAvr=scene.drives.find(d=>!d.esp);
  const mainEsp=scene.drives.find(d=>d.esp)?.esp;
  const probe = { board, sim:sim.probeState, pin, setPin, pins: result?.pins ?? {} };
  const filename = keys.length>1?tabLabel(currentKey).replaceAll(' ','_')+'.ino':projectFilename(name).replace(/\.pinflow\.json$/, '.ino').replaceAll(' ', '_');
  const diagnostics = result?.diagnostics ?? [];
  const errors = diagnostics.filter(note=>note.severity==='error');
  const activeFilename=extra!==undefined?openPath:folder?.main??filename;
  const isCurrent = compiled?.source===result?.code && compiled?.board===board && compiled.folder===folder;
  const outdated=!!attempt&&attempt.key===currentKey&&(attempt.source!==result?.code||attempt.folder!==folder);
  const stale=staleDiagnostics||outdated;
  const advice=useMemo(()=>stale?undefined:buildAdvice(buildLog),[stale,buildLog]);
  const buildStatus=outdated&&/^(Build (succeeded|failed)|Upload (succeeded|failed))/.test(status)
    ?'Code changed · Recompile':status;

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
      if (event.defaultPrevented || event.isComposing || document.querySelector('dialog[open]')) return;
      if((event.ctrlKey||event.metaKey)&&event.shiftKey&&event.key.toLowerCase()==='p'){
        event.preventDefault();
        setStudioDialog('commands');
        return;
      }
      if ((mode === 'blocks' || mode === 'circuit') && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if(benchOpen)changePanel('library');
        else toggleLibrary(true);
        const target=benchOpen?'.web-layout:not([hidden]) .components':'.workspace:not([hidden]) > .library';
        requestAnimationFrame(() => document.querySelector<HTMLInputElement>(target+' input[type=search]')?.select());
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

  const deferredFocus=useRef<{previous:Layout;part:string;epoch:number}|undefined>(undefined);
  useEffect(()=>{
    const pending=deferredFocus.current;
    if(!pending||busy||fileBusy||!canvas.current)return;
    deferredFocus.current=undefined;
    if(pending.epoch!==projectEpoch||pending.part!==currentKey)return;
    const target=replacementController(pending.previous,layout,currentKey,pairKey);
    if(target)switchSketch(target,mode,true);
  },[layout,currentKey,projectEpoch,busy,fileBusy,revision]);

  function editCircuit(next:Layout) {
    const removed=(key:string)=>present(key)&&(!next.parts[key]||next.parts[key].hidden);
    if(removed(currentKey))deferredFocus.current={previous:layout,part:currentKey,epoch:projectEpoch};
    if(hybrid&&pairKey&&removed(pairKey)&&!removed(currentKey)){
      if(!sketches[pairKey])setSketches({...sketches,[pairKey]:{code:sourceFor(pairKey)}});
      setHybrid(undefined);
    }
    setLegacy(undefined);
    if(!hybrid&&keys.length===1&&!mountedKeys.length&&!busy&&!sim.running&&!sim.starting){
      const first=firstController(layout,next);
      if(first&&first.key!==currentKey&&(folder||hasSketch(sourceFor(currentKey))))switchSketch(first.key,mode);
      else if(first&&first.key!==currentKey){
        setPart(first.key);
        setBoard(first.board);
        setPin(isUnoFamily(first.board)?'13':'2');
        setBuildLog('');setUploadLog('');setStatus('');
      }
    }
    setLayout(next);
    changeCounter.current += 1;
    setDirty(true);
  }

  useEffect(()=>{
    // Keep the old circuit-only backup available for explicit recovery.
    if(layout!==boot.circuit || projectEpoch>0) rememberBench(layout);
  },[layout,projectEpoch,boot]);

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
    setFolder(project.folder);
    setOpenPath('');
    setLegacy(project.circuit===undefined?{backup:recoveryBench()}:undefined);
    if(focus){toggleLibrary(focus.library);toggleInspector(focus.inspector);setFocus(undefined);}
    setPreview('closed');
    setLayout(project.circuit ?? emptyBench());
    circuitSession.reset();
    setProjectEpoch(epoch=>epoch+1);
    const design=project.circuit && partCount(project.circuit)>0?project.circuit:undefined;
    setMode(project.view??(pendingCode!==undefined?'code':design?'circuit':'blocks'));
    setPin('13');
    requestAnimationFrame(()=>fitBlocks(workspace));
    setName(project.name);
    setBoard(project.board);
    setPart(project.activePart??(project.circuit&&boardKey(project.circuit,project.board))??defaultKey(project.board));
    const others={...project.sketches};
    const second=project.hybrid;
    if(second){
      const key=second.key??(project.circuit&&boardKey(project.circuit,second.board))??defaultKey(second.board);
      others[key]??={code:second.code};
    }
    setSketches(others);
    setHybrid(project.hybrid);
    pairDialog.current?.close();
    setFile(path);
    created.current = project.metadata.createdAt;
    changeCounter.current += 1;
    setRevision((value) => value + 1);
    setCompiled(null);
    setDirty(false);
    setStatus(design?text+' · '+partCount(design)+' parts · '+design.wires.length+' wires':text);
    setError('');
    setTab('build');
    setAttempt(undefined);setStaleDiagnostics(false);
    setBuildLog('');
    setUploadLog('');
  }

  function mayReplace() {
    return !dirty || confirmAction('Discard unsaved changes?',
      'Changes to “'+(name||'Untitled')+'” will be lost. Cancel to save your project first.','Discard changes');
  }

  async function newProject() {
    if (await mayReplace()) load(blankProject(board), null, 'New project');
  }
  async function restorePrevious(){
    const saved=previousSession();
    if(!saved){setError('No earlier autosave is available.');return;}
    const {name,metadata}=saved.project;
    if(!await confirmAction('Restore previous autosave?',
      'Replace the current workspace with “'+name+'” from '+new Date(metadata.updatedAt).toLocaleString()+'. Cancel to save your work first.','Restore autosave'))return;
    try{
      load(saved.project,null,'Restored previous autosave');
      setDirty(true);
    }catch(error){setError(message(error))}
  }

  async function restoreVersion(id:number){
    try{
      const {project}=readSession(await loadVersion(id));
      if(!await confirmAction('Restore saved version?', 'Open a copy of “'+project.name+'” from '+new Date(project.metadata.updatedAt).toLocaleString()+'? This replaces the current workspace.','Restore version'))return;
      load(project,null,'Restored a local version');
      setDirty(true);
    }catch(e){setError(message(e));}
  }

  async function loadExample(example: ExampleId) {
    if(fileBusy || busy || sim.starting || !await mayReplace()) return false;
    if(example==='uart') return openHybridExample();
    if(example==='i2c') return openHybridExample('I²C');
    if(example==='spi') return openHybridExample('SPI');
    if(example==='wireless') return openWirelessExample();
    try {
      if(example==='irrigation'){
        load({...blankProject('uno'),name:'Plant irrigation',circuit:irrigationExample(),view:'circuit'},
          null,'Run simulation to water the basil. Select the tank to refill or the hose to change its outlet.');
        return true;
      }
      if(example==='rain'){
        load({...createProject('Rain garden','uno',cppWorkspace(rainSketch)),code:rainSketch,
          circuit:rainExample(),view:'circuit',activePart:'uno'},
          null,'Drag the bottle onto the soil or FC-37. Run simulation to see the plate reading.');
        return true;
      }
      if(example==='scale'){
        load({...createProject('HX711 · 5 kg scale','uno',cppWorkspace(scaleSketch)),code:scaleSketch,
          circuit:scaleExample(),view:'circuit',activePart:'uno',requiredLibraries:['HX711 Arduino Library']},
          null,'Run and select the pan to change the weight. Send t in Serial monitor to tare.');
        showCircuitSerial(true);
        return true;
      }
      if(example==='keypad'){
        load({...createProject('Uno keypad','uno',cppWorkspace(keypadSketch)),code:keypadSketch,circuit:keypadExample(),view:'circuit',activePart:'uno'},
          null,'Run the simulation and press keys to see them in Serial monitor.');
        showCircuitSerial(true);
        return true;
      }
      if(example==='router'){
        const circuit=emptyBench();
        circuit.parts.router={x:-27,z:-8,router:{...routerDefaults(),ssid:'PinFlow Lab',password:'pinflow123'}};
        circuit.parts.espDev={x:146,z:18};
        load({...createProject('ESP32 Wi-Fi router','esp32',cppWorkspace(routerSketch)),code:routerSketch,circuit,view:'circuit',activePart:'espDev'},
          null,'Run simulation, then open Wi-Fi in Web Preview. Join PinFlow Lab with pinflow123 and open the ESP32 page.');
        setPin('2');setPreview('visible');
        return true;
      }
      if(example==='oled'||example==='oledSpi'){
        const spi=example==='oledSpi',code=spi?oledSpi:oledI2c;
        load({...createProject('Uno OLED · '+(spi?'SPI':'I²C'),'uno',cppWorkspace(code)),code,circuit:oledExample(spi),view:'circuit'},null,'Uno OLED · Uses Adafruit SSD1306, GFX and BusIO.');
        return true;
      }
      if(example==='power'){
        load({...blankProject('uno'),name:'Uno 5V LED',circuit:powerExample(),view:'circuit'},null,'Opened Uno 5V LED example');
        return true;
      }
      if(example==='unoWifi'){
        const circuit=emptyBench();
        circuit.parts.unoWifi={x:0,z:0};
        load({...createProject('UNO R4 WiFi · Heartbeat','unoWifi',cppWorkspace(r4Sketch)),code:r4Sketch,circuit,view:'circuit'},null,'Run to start the LED matrix and PinFlow-R4 access point.');
        return true;
      }
      if(example==='mega'){
        const code=`void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  pinMode(53, OUTPUT);
}

void loop() {
  digitalWrite(53, HIGH);
  digitalWrite(LED_BUILTIN, HIGH);
  delay(500);
  digitalWrite(53, LOW);
  digitalWrite(LED_BUILTIN, LOW);
  delay(500);
}
`;
        const circuit=structuredClone(initial);
        circuit.parts.uno.hidden=true;
        circuit.parts.mega={x:-43,z:0};
        circuit.wires[0].a='MEGA D53';
        circuit.wires[2].b='MEGA GND 4';
        circuit.wires[2].a='BB A12';
        load({...createProject('Mega 2560 Blink','mega',cppWorkspace(code)),code,circuit,view:'circuit'},null,'Mega 2560 · D53 and built-in LED');
        setPin('53');
        return true;
      }
      if(example==='blink'){
        load({...blinkProject(),circuit:initial}, null, 'Opened Uno LED Blink example');
        return true;
      }
      if(example==='usbCar'){
        const {circuit}=carExample('carTwo');
        load({...createProject('2WD USB Controller','uno',cppWorkspace(usbRoverSketch)),code:usbRoverSketch,circuit,view:'circuit'},null,'Run simulation → Web Preview → Chrome → Connect USB');
        setPin('3');setDC(false);setMode('circuit');
        return true;
      }
      if(example==='carTwo'||example==='carFour'||example==='lineCar'){
        const {name,code,circuit}=carExample(example,example==='lineCar'?lineSketch:undefined);
        load({...createProject(name,'uno',cppWorkspace(code)),code,circuit,view:'circuit'},null,
          example==='lineCar'?'Run simulation to follow the black line. Open Serial monitor for left and right readings.':name+' · Run simulation to drive');
        setPin('3');setDC(false);setMode('circuit');
        return true;
      }
      if(example==='cameraCar'){
        const {name,code,circuit}=carExample(example,roverSketch);
        load({...createProject(name,'esp32cam',cppWorkspace(code)),code,circuit,view:'circuit'},null,'Run simulation and choose Virtual camera for the driver view');
        setPin('12');setDC(false);setMode('circuit');
        return true;
      }
      if(example==='gestures'||example==='gestureLcd'){
        const lcd=example==='gestureLcd';
        const code=lcd?gestureLcdSketch:gestureSketch;
        const circuit=lcd?gestureLcdKit():cameraKit();
        circuit.parts.espCam.tilt=90;
        load({...createProject(lcd?'ESP32-CAM Gestures + LCD':'ESP32-CAM Gestures','esp32cam',cppWorkspace(code)),code,circuit,view:'circuit'},null,'Choose Use webcam, then Gestures. Serial starts automatically. Thumbs up flashes GPIO4.');
        setPin('4');setDC(false);setMode('circuit');
        return true;
      }
      if(example==='espCam'){
        const circuit=placePart(cameraKit(),'microSd',{x:0,z:0})!;
        circuit.parts.espCam.tilt=90;
        load({...createProject('ESP32-CAM','esp32cam',cppWorkspace(cameraSketch)),code:cameraSketch,circuit,view:'circuit'},null,'Run simulation and choose a camera source');
        setPin('4');setDC(false);setMode('circuit');
        return true;
      }
      if(example==='arm'){
        load({...createProject('4-DOF Robot Arm','uno',cppWorkspace(armSketch)),code:armSketch,circuit:armCircuit(),view:'circuit'},null,'Run simulation, then connect your web controller via Virtual USB at 115200 baud');
        setPin('3');
        return true;
      }
      const lcdBoard=example==='nanoLcd'?'nano':example==='espLcd'?'espDev':example==='nodeLcd'?'nodeMcu':example==='wroomLcd'?'wroomU':undefined;
      const project=parseProject(JSON.stringify(example==='lcd'||lcdBoard?lcdProject:example==='nano'?nanoBlink:example==='espDev'?devKitBlink:nodeBlink));
      if(example==='lcd'||lcdBoard) project.circuit=lcdExample(lcdBoard);
      if(example==='nodeMcu') project.board='nodemcu';
      if(lcdBoard) {
        project.board=boardFor(lcdBoard)!;
        project.boardConfiguration={fqbn:boards[project.board].fqbn};
        project.name=lcdBoard==='nano'?'Arduino Nano LCD':lcdBoard==='espDev'?'ESP32 DevKit LCD':lcdBoard==='wroomU'?'ESP32-WROOM-32U LCD':'NodeMCU LCD';
      }
      load({...project,view:'circuit'},null,project.name+' · Run simulation');
      setPin(isUnoFamily(project.board)?'13':'2');
      setDC(false);
      setMode('circuit');
      return true;
    } catch(failure) {setError(message(failure));return false;}
  }

  function openWirelessExample(){
    try{
      load(parseProject(JSON.stringify(wirelessExample)),null,'Run all in Hybrid, then open Wi-Fi or Bluetooth in Web Preview.');
      setPin('18');setPreview('visible');
    }catch(e){setError(message(e));}
  }

  function openHybridExample(bus:'UART'|'I²C'|'SPI'='UART'){
    try{
      const project=parseProject(JSON.stringify(bus==='SPI'?spiExample:bus==='I²C'?wireExample:hybridExample));
      if(bus==='I²C'){
        project.hybrid={key:'uno',board:'uno',enabled:true,code:project.sketches!.uno.code};
      }
      load(project,null,bus+' · Run simulation and open Hybrid → Serial output');
      setPin(bus==='I²C'?'21':'23');
    }catch(e){setError(message(e));}
  }

  async function recoverCircuit() {
    if (!await mayReplace()) return;
    const circuit = recoveryBench();
    if (!circuit) return;
    const id = Object.keys(circuit.parts).find(key=>!circuit.parts[key].hidden && boardFor(key));
    load({...blankProject(id ? boardFor(id) : undefined),name:'Recovered circuit',circuit}, null, 'Recovered wiring only');
    changed();
  }

  async function importPack(event:ChangeEvent<HTMLInputElement>){
    const selected=event.target.files?.[0];
    event.target.value='';
    if(!selected||!await mayReplace())return;
    setError('');setFileBusy(true);
    try{
      const project=await unpackProject(selected);
      load(project,null,'Opened portable project with independent microSD copies');
    }catch(error){setError(message(error));}
    finally{setFileBusy(false);}
  }

  async function exportPack(){
    const ws=canvas.current;
    if(!ws)return;
    setError('');setFileBusy(true);
    try{
      const project=snapshotProject(ws);
      const pack=await packProject(project);
      const url=URL.createObjectURL(pack);
      const anchor=document.createElement('a');
      anchor.href=url;
      anchor.download=projectFilename(project.name).replace(/\.pinflow\.json$/,'.pinflowpack');
      anchor.click();
      setTimeout(()=>URL.revokeObjectURL(url),60000);
      setStatus('Portable export requested · includes microSD contents');
    }catch(error){setError(message(error));}
    finally{setFileBusy(false);}
  }

  async function openProject() {
    if (!await mayReplace()) return;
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
      if (selected.size > maxProjectBytes) throw new Error('Project files are limited to 8 MB.');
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
      // The project stores both the source and its editable blocks.
      const converted={...snapshotProject(workspace),view:'blocks',dirty:false};
      if(new TextEncoder().encode(JSON.stringify(converted)).length>maxProjectBytes)
        throw new Error('Adding blocks would exceed the 8 MB project limit. Your sketch is still editable in Code.');
      workspace.clearUndo();
      setDraft(undefined);
      setError('');
      // Applying a saved text draft replaces the editable workspace too.
      changed();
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
    if(buildLog||busy)setStaleDiagnostics(true);
    if(folder && extra!==undefined) setFolder({...folder,files:{...folder.files,[openPath]:source}});
    else setDraft(source===generated?.code?undefined:source);
    changed();
  }

  function manageSource(action:FileAction,name:string){
    const ws=canvas.current;
    if(!ws||fileBusy||busy)return;
    const base=folder??{main:filename,name:filename.replace(/\.ino$/i,''),files:{}};
    const current=result?.code??'';
    const next=changeFile(base,current,activeFilename,action,name);
    parseProject(JSON.stringify({...snapshotProject(ws),folder:next.folder,code:next.code,dirty:true}));
    if(next.code!==current)setDraft(next.code);
    if(action==='delete'||action==='rename'&&activeFilename!==base.main)documents.forget(currentKey,activeFilename);
    if(action==='rename')bumpImport(n=>n+1);
    setFolder(next.folder);
    setOpenPath(next.path===next.folder.main?'':next.path);
    setCompiled(null);setBuildLog('');setError('');changed();
  }
  function jumpToBuild(path:string,line:number,column:number){
    setOpenPath(path===folder?.main?'':path);
    openMode('code');
    requestAnimationFrame(()=>revealLine(line,column));
  }

  async function openFolder(files:File[]){
    setFileBusy(true);
    try{
      const imported=await readSketchFolder(files);
      // hasSketch ignores comments for simulation, but notes and invalid
      // blocks still belong to the user and must not be silently discarded.
      const hasEdits=folder||draft!==undefined||hasSketch(sourceFor(currentKey))||
        canvas.current?.getAllBlocks(false).some(b=>b.type!=='pf_setup'&&b.type!=='pf_loop');
      if(hasEdits && !await confirmAction('Replace this board’s code?',
        'Import a copy of “'+imported.folder.name+'” into '+tabLabel(currentKey)+'. Its current code and blocks will be replaced. The original folder stays unchanged.','Import folder')) return;
      const ws=canvas.current;
      if(!ws)return;
      const snapshot=snapshotProject(ws);
      // Verify it fits the project and can reopen before replacing any edits.
      const next={...snapshot,workspace:{},folder:imported.folder,code:imported.code};
      parseProject(JSON.stringify(next));
      Blockly.Events.disable();
      try{ws.clear();ws.clearUndo();}finally{Blockly.Events.enable();}
      documents.forget(currentKey);
      bumpImport(n=>n+1);
      setAttempt(undefined);
      setFolder(imported.folder);
      setOpenPath('');
      setDraft(imported.code);
      setCompiled(null);
      setError('');
      setBuildLog('');
      setStatus('Imported '+imported.folder.name+' · Save to keep edits in this project');
      changed();
    }catch(failure){setError(message(failure));}
    finally{setFileBusy(false);}
  }

  function openMode(next:Mode) {
    if(next===mode || (next==='blocks' && !applyDraft())) return;
    setMode(next);
  }

  function snapshotProject(workspace: Blockly.WorkspaceSvg, circuit=layout) {
    const generation=generate(workspace,board);
    const project={
      ...createProject(name,board,Blockly.serialization.workspaces.save(workspace),generation,created.current),
      circuit,activePart:currentKey,sketches,folder,
      hybrid:hybrid&&pairKey?{...hybrid,key:pairKey,code:sourceFor(pairKey)}:undefined,
      code:draft ?? generation.code,
      view:mode,
    };
    if((draft!==undefined||folder)&&result) project.requiredLibraries=result.libraries;
    return project;
  }

  // Coalesce typing and drag edits. Flush pending changes on exit.
  const unsavedSince=useRef(0);
  useLayoutEffect(() => {
    const workspace = canvas.current;
    if (!workspace || !revision || (session.warning && !changeCounter.current)) return;
    let live=true,complete=false;
    const persist = () => {
      if(complete)return true;
      try {
        saveSession(snapshotProject(workspace), dirty);
        complete=true;
        return true;
      } catch (failure) {
        setError('Autosave failed. Save your project manually. ' + message(failure));
        return false;
      }
    };
    unsavedSince.current||=performance.now();
    const timer=window.setTimeout(()=>{
      unsavedSince.current=0;
      try{
        saveBackground(snapshotProject(workspace),dirty,error=>{
          if(!live)return;
          complete=!error;
          if(error)setError('Project storage · '+message(error));
        });
      }catch(e){setError('Autosave failed. '+message(e));}
    },Math.max(0,Math.min(380,2000-performance.now()+unsavedSince.current)));
    const closing = (event: BeforeUnloadEvent) => {
      if (!persist() && dirty) event.preventDefault();
    };
    const hidden = () => { if (document.hidden) persist(); };
    window.addEventListener('beforeunload', closing);
    window.addEventListener('pagehide', persist);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      live=false;clearTimeout(timer);
      window.removeEventListener('beforeunload', closing);
      window.removeEventListener('pagehide', persist);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [revision,layout,mode,board,currentKey,sketches,hybrid,draft,folder,name,dirty,projectEpoch,session]);

  async function save(as: boolean, circuit=layout) {
    const workspace = canvas.current;
    if (!workspace) return 'Workspace unavailable';
    setError('');
    setFileBusy(true);
    const counter = changeCounter.current;
    try {
      const project=snapshotProject(workspace,circuit);
      const contents = serializeProject(project);
      const filename = projectFilename(project.name);
      const summary=partCount(circuit)+' parts · '+circuit.wires.length+' wires';
      if (desktop) {
        const saved = await native.save(as ? null : file, filename, contents);
        if (!saved) return 'Save canceled. Changes remain in the circuit.';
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
      return desktop?'Project saved':'Project exported';
    } catch (failure) {
      setError(message(failure));
      return 'Save failed. '+message(failure);
    } finally {
      setFileBusy(false);
    }
  }

  const [compileStage,setCompileStage]=useState<BuildStage>(preparingBuild);
  const compileProgress=compileStage.percent;
  const activeBuild=useRef<AbortController|null>(null);
  function cancelBuild(){
    const job=activeBuild.current;
    if(!job||job.signal.aborted)return;
    job.abort(new DOMException('Compilation cancelled.','AbortError'));
    setCompileStage(stage=>({...stage,phase:'cancelling'}));
    setStatus('Cancelling…');
    void native.cancelCompile().catch(e=>{if(activeBuild.current===job)setError(message(e));});
  }
  async function compile(simulating=false) {
    if (!canvas.current||activeBuild.current) return;
    const current = draft===undefined?generate(canvas.current,board):{code:draft,diagnostics:[]};
    setError('');
    setCompiled(null);
    if(!simulating)sim.invalidateFirmware();
    setStaleDiagnostics(false);
    setTab('build');
    setAttempt({key:currentKey,source:current.code??'',folder});
    collapse(false);
    if (!current.code) {
      setBuildLog(current.diagnostics.map(({ severity, message: detail }) => `${severity}: ${detail}`).join('\n'));
      setStatus(draft!==undefined?'Enter an Arduino sketch first.':'Fix the block errors before compiling.');
      return;
    }
    const request=new AbortController();
    activeBuild.current=request;
    setCompileStage(preparingBuild);
    setBusy('compile');
    setBuildLog(current.diagnostics.map(({ message: detail }) => `Warning: ${detail}\n`).join(''));
    setStatus('Compiling…');
    try {
      const built = await native.compile(board, current.code, (line) => {
        if(activeBuild.current!==request||request.signal.aborted)return;
        setBuildLog(previous=>capped(previous,line));
        const stage=buildStage(line);
        if(stage)setCompileStage(stage);
      },folder);
      request.signal.throwIfAborted();
      setCompiled({ board, source: current.code, folder, build: built });
      setBuildLog((previous) => capped(previous, `\nBuild succeeded. Firmware files\n${built.artifacts.join('\n')}\n`));
      setStatus('Build succeeded');
      return built;
    } catch (failure) {
      setBuildLog((previous) => capped(previous, `\n${message(failure)}\n`));
      if(request.signal.aborted||/compilation cancelled/i.test(message(failure))){
        setStatus('Compilation cancelled');
        if(simulating)throw new DOMException('Compilation cancelled.','AbortError');
        return;
      }
      setStatus('Build failed');
    } finally {
      activeBuild.current=null;
      setBusy('');
      refreshToolchain();
    }
  }

  async function simulationFirmware() {
    const build = isCurrent && compiled ? compiled.build : await compile(true);
    return build?.unoHex;
  }

  async function upload() {
    if (!canUpload || locked || sim.starting) return;
    const startedAt=changeCounter.current;
    // Upload always belongs to the source and target currently selected.
    const ready=isCurrent && compiled ? compiled.build : await compile();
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
    setUploadLog(board==='esp32cam'?'Manual 3.3 V UART · Hold GPIO0 at GND and press RST before connecting. After upload, release GPIO0 and reset again.\n':'');
    setStatus(`Uploading to ${port}…`);
    try {
      if (connected) {
        await native.serialDisconnect();
        setConnected(false);
        setUploadLog(previous=>previous+'Serial Monitor disconnected for upload.\n');
      }
      await native.upload(board, port, ready.id, (line) => setUploadLog((previous) => capped(previous, line)),board==='nano'&&oldBootloader);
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
  const core = toolchain?.[board==='unoWifi'?'unoWifi':isUnoFamily(board)?'uno':'esp32'];
  const libraryHeaders=useLibraryHeaders(board,libraryRevision,core,mode==='code');
  const install = board==='unoWifi'?'arduino-cli core update-index\narduino-cli core install arduino:renesas_uno':isUnoFamily(board) ? 'arduino-cli core update-index\narduino-cli core install arduino:avr'
    : `arduino-cli core update-index --additional-urls ${espIndex}\narduino-cli core install esp32:esp32 --additional-urls ${espIndex}`;

  const coreLabel = !desktop ? 'Browser preview' : toolBusy ? 'Checking Arduino CLI…'
    : core ? boards[board].core + ' ' + core : toolchain ? 'Board core missing' : 'Toolchain unavailable';
  const locked = fileBusy || !!busy;
  const active=dc||sim.running;
  // Open once for actual serial output. Respect dismissal until the next run.
  const serialSeen=useRef(false);
  const outputKey=sim.serialOutput?runKey:sim.runningKeys.find(key=>sim.outputFor(key));
  useEffect(()=>{
    if(!sim.running){serialSeen.current=false;return;}
    if(serialSeen.current||!outputKey)return;
    if(focus||webOpen||sim.cameras.length)return;
    serialSeen.current=true;
    if(!sim.manualMonitor&&outputKey!==runKey)sim.selectMonitor(outputKey);
    if(benchOpen)showCircuitSerial(true);
    else if(tab!=='upload'){setTab('serial');collapse(false);}
  },[sim.running,outputKey,benchOpen,focus,webOpen,sim.cameras.length,tab,runKey]);
  const sdkHeaders=useMemo(()=>codeIndex?.libraries(fileSymbols.headers)??
    (sourceText===result?.code?fileSymbols.headers:sketchSymbols(result?.code??'').headers),
    [codeIndex,fileSymbols,sourceText,result?.code]);
  const unlisted=useMemo(()=>libraryHeaders.ready&&mode==='code'&&!isCurrent?
    unlistedLibraries(sdkHeaders,libraryHeaders.installed):[],[libraryHeaders.ready,mode,isCurrent,sdkHeaders,libraryHeaders.installed]);
  const sdk=useEspPreparation(board==='unoWifi'?'esp32':board,sdkHeaders,toolchain?.esp32,
    !!(locked||active||sim.starting||sim.preparing==='Preparing firmware…'||librariesOpen||pairOpen));
  const issue=circuitIssues.find(note=>!note.warning);
  const visibleParts=Object.keys(layout.parts).filter(k=>!layout.parts[k].hidden).map(kindOf);
  const code=result?.code??'';
  const missingBoard=mountedKeys.length>0&&!mountedKeys.includes(currentKey);
  const placementHint=missingBoard?'Place '+tabLabel(currentKey)+' in Circuit or select a mounted board.':'';
  const passiveUno=board==='uno'&&!digital&&!hasSketch(code);
  const powerOnly=mountedKeys.length<2 && !peer && benchOpen && !visibleParts.some(isEsp) &&
    (!mountedKeys.length || (!missingBoard && (passiveUno || !desktop)));
  function toggleRun() {
    if(dc) setDC(false);
    else if(sim.running||sim.starting) sim.stopAndPrepare();
    else if(powerOnly) setDC(true);
    else {
      sim.start(peer?[currentKey,peer.key]:[currentKey]);
    }
  }
  const [runOptions,setRunOptions]=useState(false);
  const multiple=mountedKeys.length>1;
  const runTab=()=>sim.keys.includes(currentKey)?sim.stopBoard(currentKey):sim.start([currentKey]);
  const openBlocks = () => openMode('blocks');
  const cannotRun=!sim.starting&&!active&&((!powerOnly&&!!sim.unavailable)||locked);
  const pauseLabel=sim.paused?'Resume simulation':'Pause simulation';
  function restartRun(){
    sim.setPaused(false);
    restart(n=>n+1);
    if(!dc){const keys=sim.keys;void sim.stop();sim.start(keys);}
  }
  const showOutput=(tab:Tab)=>{if(benchOpen)openMode('code');setTab(tab);collapse(false);};
  const inspect={label:'Inspect circuit',run:()=>{openMode('circuit');changePanel('all');}};
  const buildOutput={label:'View build output',run:()=>showOutput('build')};
  const problems:Problem[]=circuitIssues.map(note=>({...note,action:note.source==='Motion'?
    {label:'Show circuit',run:()=>openMode('circuit')}:inspect}));
  for(const note of diagnostics)problems.push({source:'Blocks',message:note.message,warning:note.severity!=='error',
    action:note.blockId?{label:'Locate block',run:()=>{openMode('blocks');focusBlock(note.blockId!)}}:buildOutput});
  if(sim.error)problems.push({source:'Simulation',message:sim.error,action:buildOutput});
  if(error)problems.push({source:'Workspace',message:error,action:inspect});
  if(toolError)problems.push({source:'Toolchain',message:toolError,action:buildOutput});
  if(!outdated&&(status==='Build failed'||status==='Upload failed')){
    const uploadFailed=status==='Upload failed';
    const lines=(uploadFailed?uploadLog:buildLog).split('\n');
    const message=lines.find(line=>/fatal|error:|failed to|exceeds available/i.test(line))||lines.filter(Boolean).at(-1)||status;
    problems.push({source:status,message,action:uploadFailed?{label:'View upload logs',run:()=>showOutput('upload')}:buildOutput});
  }
  if(placementHint)problems.push({source:'Board',message:placementHint,action:inspect,warning:true});
  const problemCount=problems.filter(p=>!p.warning).length;
  const commands:Command[]=[
    {label:'Preferences',run:()=>setExtraDialog('settings')},
    {label:'Version history',run:()=>setExtraDialog('history'),disabled:locked},
    {label:'Open project',run:openProject,disabled:locked},
    {label:'Save project',run:()=>save(false),shortcut:'Ctrl+S',disabled:locked},
    {label:'Save project as…',run:()=>save(true),shortcut:'Ctrl+Shift+S',disabled:locked},
    {label:'Circuit workspace',run:()=>openMode('circuit')},
    {label:'Blocks workspace',run:openBlocks},
    {label:'Code editor',run:()=>openMode('code')},
    {label:'Search components',shortcut:'Ctrl+K',run:()=>{openMode('circuit');changePanel('library');requestAnimationFrame(()=>document.querySelector<HTMLInputElement>('.components input[type=search]')?.focus());}},
    inspect,{label:'Diagnostics',run:()=>setStudioDialog('diagnostics')},
    {label:focus?'Exit focus mode':'Focus mode',run:toggleFocus},
    {label:'Circuit debugger',run:()=>{openMode('circuit');changePanel('all')}},
    {label:'Serial monitor',run:()=>{if(benchOpen)showCircuitSerial(true);else showOutput('serial');}},
    {label:'Web preview',run:()=>{openMode('circuit');setPreview('visible');}},
    {label:'Compile sketch',run:()=>compile(),disabled:!desktop||locked||sim.starting},
    buildOutput,{label:active||sim.starting?'Stop simulation':'Run simulation',run:toggleRun,disabled:cannotRun},
    {label:pauseLabel,run:()=>sim.setPaused(!sim.paused),disabled:!active||sim.starting},
    {label:'Step simulation 20 ms',run:sim.stepFrame,disabled:!sim.canStep,shortcut:options.keys.step},
    {label:'Restart simulation',run:restartRun,disabled:!active||sim.starting||locked},
  ];
  useEffect(()=>{
    function action(e:KeyboardEvent){
      if(!e.defaultPrevented&&!e.altKey&&!e.isComposing&&(e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='f'&&!document.querySelector('dialog[open]')){
        e.preventDefault();if(!e.repeat)toggleFocus();return;
      }
      if(e.repeat||e.defaultPrevented||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.isComposing||document.querySelector('dialog[open]'))return;
      const match=(Object.keys(options.keys) as KeyAction[]).find(k=>options.keys[k]===e.key);
      if(!match)return;
      e.preventDefault();
      if(match==='serial'){if(benchOpen)showCircuitSerial(open=>!open);else showOutput('serial');}
      if(match==='debug'){openMode('circuit');changePanel('all');}
      if(match==='step'&&sim.canStep)sim.stepFrame();
      if(match==='run'&&!cannotRun)toggleRun();
      if(match==='compile'&&desktop&&!locked&&!sim.starting)void compile();
      if(match==='pause'&&active&&!sim.starting)sim.setPaused(!sim.paused);
    }
    window.addEventListener('keydown',action);
    return ()=>window.removeEventListener('keydown',action);
  });
  return (
    <main data-guides={options.guides} style={{'--editor-size':options.font+'px'} as React.CSSProperties}>
      {extraDialog&&<Preferences snapshot={()=>canvas.current?snapshotProject(canvas.current):undefined} mode={extraDialog} options={options} change={setOptions} restore={restoreVersion} close={()=>setExtraDialog(undefined)}/>}
      {studioDialog&&<StudioDialog key={studioDialog} mode={studioDialog} problems={problems} commands={commands} close={()=>setStudioDialog(undefined)}/>}
      <header className="topbar">
        <div className="identity">
          <img className="logo" src="/pinflow.svg" alt="" width="29" height="29" />
          <strong>PinFlow</strong>
          <ProjectMenu preferences={()=>setExtraDialog('settings')} history={()=>setExtraDialog('history')} updates={()=>showUpdates(true)} name={name} rename={v=>{setName(v);changed();}} dirty={dirty} locked={locked} restorePrevious={restorePrevious}
            exportPack={exportPack} importPack={()=>packInput.current?.click()}
            create={newProject} open={openProject} recover={!partCount(layout)?recoverCircuit:undefined} example={loadExample} save={save} />
          <input type="file" accept=".pinflowpack,.pinflow" hidden ref={packInput} onChange={importPack}/>
          <input ref={fileInput} type="file" accept=".json,application/json" onChange={openBrowserFile} hidden />
        </div>
        <nav className="modes" aria-label="Workspace">
          {modes.map(([id,label,Icon])=><button key={id} aria-pressed={mode===id} onClick={()=>openMode(id)}>
            <Icon />{label}</button>)}
        </nav>
        <div className="actions">
          {sim.cameras.map(cam=><WebcamControl multipart={/\.client\s*\(/.test(sources[cam.key]??'')} key={cam.id} camera={cam.bridge} label={tabLabel(cam.key)}/>)}
          <div className="action-group">
            <button onClick={()=>compile()} disabled={!desktop||locked||sim.starting} title={desktop?'Compile sketch':'Compile in Windows app'} aria-label="Compile">
              <Check /><span>{busy==='compile'?'Compiling…':'Compile'}</span></button>
            {busy==='compile'&&<button onClick={cancelBuild} aria-label="Cancel compilation">Cancel</button>}
            <button onClick={upload} disabled={!desktop||locked||!canUpload||sim.starting} aria-label="Upload" title={canUpload?board==='esp32cam'?'Upload to '+port+' · For manual UART, connect GPIO0 to GND and reset first.':'Compile current code and upload to '+port:desktop?'Select a port and enter valid code':'Open the Windows app to upload'}
              ><Upload /><span>{busy==='upload'?'Uploading…':'Upload'}</span></button>
          </div>
          {active&&!sim.starting&&<button className="pause-run" aria-label={pauseLabel} title={pauseLabel} onClick={()=>sim.setPaused(!sim.paused)}>{sim.paused?<Play/>:<Pause/>}</button>}
          <div className="run-options" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setRunOptions(false)}}
            onKeyDown={e=>{if(e.key==='Escape'&&runOptions){e.stopPropagation();setRunOptions(false);e.currentTarget.querySelector<HTMLButtonElement>('.run-toggle')?.focus()}}}>
          <button className="primary" data-running={active||sim.starting} onClick={toggleRun}
            title={active||sim.starting?'Stop simulation':peer?'Run both board sketches':powerOnly?'Simulate DC power without compiling':placementHint || sim.unavailable || (board==='unoWifi'?'Run UNO R4 compatibility simulation (QEMU)':sim.qemu?'Run ESP32 firmware':'Run AVR firmware')}
            aria-label={active||sim.starting?'Stop simulation':'Run simulation'}
            disabled={cannotRun}>
            {active||sim.starting?<Square fill="currentColor" />:<Play fill="currentColor" />}
            {active||sim.starting?'Stop':'Run'}<span>{sim.keys.length>1?' all':peer&&!active&&!sim.starting?' both':' simulation'}</span>
          </button>
          {(multiple||active)&&<>
            <button className="primary run-toggle" aria-label="Board run options" aria-expanded={runOptions}
              data-running={active||sim.starting} onClick={()=>setRunOptions(!runOptions)}><ChevronDown/></button>
            {runOptions&&<div className="studio-pop" role="group" aria-label="Board run options" onClick={()=>setRunOptions(false)}>
              {active&&<>
                <button disabled={locked||sim.starting} onClick={restartRun}><RefreshCw/>Restart simulation</button>
                <strong>{sim.realtime?'Speed · ESP32 real time':'Simulation speed'}</strong>
                <div className="sim-rates">{[.1,.25,.5,1,2].map(speed=><button key={speed} disabled={sim.realtime} aria-pressed={speed===sim.speed}
                  onClick={()=>sim.setSpeed(speed)}>{speed}×</button>)}</div>
                <button disabled={!sim.canStep} onClick={e=>{e.stopPropagation();sim.stepFrame();}}
                  title={sim.realtime?'ESP32 runs in real time':'Pause to step one frame'}>Step 20 ms <kbd>{options.keys.step}</kbd></button>
              </>}
              {multiple&&<><strong>{tabLabel(currentKey)}</strong>
              <button disabled={!desktop||dc||locked||missingBoard||sim.keys.includes(currentKey)||!!sim.unavailable}
                onClick={()=>sim.start([currentKey])}><Play/>Run selected board</button>
              <button disabled={!desktop||dc||locked||mountedKeys.every(k=>sim.keys.includes(k))}
                onClick={()=>sim.start(mountedKeys)}><Cpu/>Run all boards ({mountedKeys.length})</button>
              <button disabled={!sim.keys.includes(currentKey)} onClick={()=>sim.stopBoard(currentKey)}><Square/>Stop selected board</button></>}
            </div>}
          </>}
          </div>
        </div>
      </header>

      {confirmation}
      {desktop&&<ReleaseNotice open={updates} blocked={dirty||locked||active||sim.starting} review={()=>showUpdates(true)} close={()=>showUpdates(false)}/>}
      {librariesOpen && <Suspense fallback={null}><LibraryManager initialQuery={librarySearch} close={()=>{setLibrariesOpen(false);setLibrarySearch('')}} required={result?.libraries??[]}
        architecture={boards[board].core.split(':')[1]} onInstalled={()=>{setLibraryRevision(n=>n+1);setCompiled(null);sim.invalidateFirmware();sdk.invalidate();}}/></Suspense>}

      {legacy && <div className="circuit-recovery" role="status">
        <span>This file has no circuit. {legacy.backup?'The last local design may belong to another project.':'No local design is available.'}</span>
        {legacy.backup && <button disabled={locked||active} onClick={()=>{
          editCircuit(legacy.backup!);
          circuitSession.reset();
          setProjectEpoch(epoch=>epoch+1);
          setMode('circuit');
          setFile(null);
          setStatus('Local circuit attached · Save as a new project');
        }}>Attach local circuit ({partCount(legacy.backup)} parts, {legacy.backup.wires.length} wires)</button>}
        <button className="quiet" aria-label="Dismiss recovery" onClick={()=>setLegacy(undefined)}><X/></button>
      </div>}

      {(error || sim.error) && <div className="inline-error" role="alert">{error || sim.error}
        {!error&&advice&&<button className="text-button" onClick={()=>{openMode('code');setTab('build');collapse(false)}}>View build output</button>}
        <button className="quiet" aria-label="Dismiss" onClick={()=>error?setError(''):sim.clearError()}><X /></button></div>}

      <div className="web-layout" hidden={!benchOpen}>{(benchOpen||sim.running||sim.starting||sim.cameras.length>0) && <Suspense fallback={<div style={{flex:1}}>Loading circuit…</div>}>
        <Bench quality={options.quality} setQuality={quality=>setOptions(old=>({...old,quality}))} alignment={options.alignment}
          activity={busy==='compile'?{target:tabLabel(attempt?.key??currentKey),phase:compileStage.phase}:sim.activity}
          rate={active?sim.rate:1} clock={sim.latest?.ms} restartId={restartId} visible={benchOpen} air={sim.air} session={circuitSession} confirmAction={confirmAction} saveProject={locked?undefined:save} cameras={sim.cameras} cameraControl={key=>{
          const rover=roverPreview(sources[key]??'',roverSketch);
          if(!rover&&sources[key]?.trim()!==cameraSketch.trim())return;
          const port=sim.portFor(key);
          const log=sim.outputFor(key);
          const paused=log.lastIndexOf('Auto capture OFF')>log.lastIndexOf('Auto capture ON');
          const status=log.match(/Saved \/capture(?:-\d+)?\.jpg|Write failed|No microSD[^\r\n]*/g)?.at(-1);
          const ready=!port.owned&&(port.listening||rover&&sim.runningKeys.includes(key));
          return {capture:ready?()=>sim.sendSerial('c',key):undefined,status,rover,paused,
            toggle:ready?()=>sim.sendSerial(paused?'a':'s',key):undefined};
        }} tracks={sim.tracks} muteTracks={sim.muteTracks} openSketch={switchSketch} key={projectEpoch} layout={layout} setLayout={editCircuit} drives={scene.drives.length?scene.drives:undefined} avrKey={mainAvr?.key} pullups={mainAvr?.pullups} tx={mainAvr?.tx} rx={mainAvr?.rx} esp={mainEsp} buttons={sim.buttons} feedback={sim.feedback} tones={scene.tones} pwm={scene.pwm} servoPulseUs={scene.servoPulseUs} frames={scene.lcd} outputs={mainAvr?.outputs??0} driven={mainAvr?.driven??0} running={active} starting={(sim.starting||busy==='compile')&&!active} workerFor={sim.workerFor} dc={dc}
          power={()=>setDC(!dc)} reportDigital={setDigital} reportIssue={setCircuitIssue} library={panel==='library'&&!webOpen} inspector={webOpen||panel==='library'?'':panel} onPanel={changePanel}
          onSnapshot={image=>setSnapshot({image,epoch:projectEpoch})}/>
      </Suspense>}
        {preview!=='closed' && <Suspense fallback={<div role="status">Loading preview…</div>}><WebPreview usbRover={keys.find(k=>boardFor(k)==='uno'&&sources[k]?.trim()===usbRoverSketch.trim())} layout={layout} key={projectEpoch}
          hidden={!benchOpen || !webOpen || librariesOpen || pairOpen || updates || !!confirmation}
          minimize={()=>setPreview('minimized')} sim={sim} board={tabLabel(runKey)} close={()=>setPreview('closed')}/></Suspense>}
      </div>
      <div hidden={benchOpen && !circuitSerial} className={benchOpen?'circuit-terminal':'workspace'+(showInspector?' with-inspector':'')+(showLibrary?'':' no-library')}>
        <aside className="library" aria-label="Library" hidden={benchOpen || !showLibrary}>
          {mode==='blocks' && <BlockLibrary ws={canvas.current} focus={focusBlock} />}
          {mode==='code' && <CodeLibrary filename={activeFilename} symbols={fileSymbols} folder={folder} choose={setOpenPath} />}
        </aside>
        <div className="work-area">
          <section className="stage" aria-label="Editor" hidden={benchOpen}>
            <Editor project={name} target={board} board={tabLabel(currentKey)} viewCode={()=>openMode('code')} onReady={onReady} active={mode==='blocks'} revision={revision} />
            {mode==='code' && <Source sessions={documents} key={JSON.stringify([projectEpoch,importRevision,currentKey,extra===undefined?'':activeFilename])} sketchKeys={keys} current={currentKey} select={switchSketch}
              output={collapsed&&<>
                <button className="quiet" aria-label="Show output" title="Show output" onClick={()=>collapse(false)}>
                  <Terminal/>Output<ChevronUp/>
                </button>
                {isCurrent&&<span className="passed"><CircleCheck/>Build passed</span>}
              </>}
              mainCode={result?.code??''} manage={manageSource} log={stale?'':buildLog} jump={jumpToBuild} showHelp={options.help}
              board={board} {...libraryHeaders} symbols={fileSymbols} helpers={codeIndex?.helpers}
              folder={folder} choose={setOpenPath} openFolder={openFolder}
              running={sim.keys} locked={locked} reset={()=>sim.resetBoard(currentKey)}
              run={runTab} disabled={!desktop||locked||dc||!result?.code?.trim()||!mountedKeys.includes(currentKey)}
              filename={activeFilename} code={extra??result?.code??''} blocks={openBlocks} edit={editCode} pending={draft!==undefined} />}
          </section>

          <section className={benchOpen?'panels serial':'panels'+(collapsed?' folded':'')+(tab==='serial'?' serial':'')} aria-label="Outputs" hidden={mode==='code'&&collapsed}>
            <OutputDivider />
            <div className="tabs" role="tablist" aria-label="Output tabs" hidden={benchOpen}>
              <Terminal aria-hidden="true" />
              {tabs.map(([key,label])=><button key={key} id={'tab-'+key} role="tab" aria-controls={'panel-'+key}
                aria-selected={!collapsed && key===tab} onClick={()=>{setTab(key);collapse(false);}}>{label}{key==='serial'&&sim.running&&keys.length>1?' · '+tabLabel(runKey):''}</button>)}
              {isCurrent && <span className="passed"><CircleCheck />Build passed</span>}
              {outdated&&!busy&&<span className="outdated-build" title="Code has changed since the last compilation">Previous build</span>}
              <button className="fold" aria-label={collapsed?'Show output':'Hide output'} onClick={()=>collapse(!collapsed)}>
                {collapsed?<ChevronUp />:<ChevronDown />}</button>
            </div>
            <div className="panel" role="tabpanel" id="panel-build" hidden={benchOpen||collapsed||tab!=='build'} aria-labelledby="tab-build">
              {!advice&&!busy&&unlisted.length>0&&<div className="diagnostics">Not found in library index · {unlisted.map(header=>
                <button key={header} className="text-button" disabled={locked||sim.starting} onClick={()=>{setLibrarySearch(header);setLibrariesOpen(true)}}>{header}</button>)}</div>}
              {advice&&<div className="diagnostics" role="status">{advice.message} {desktop&&advice.header&&
                <button className="text-button" disabled={locked||sim.starting} onClick={()=>{setLibrarySearch(advice.header!);setLibrariesOpen(true)}}>Find library</button>}</div>}
              {diagnostics.length>0 && <ul className="diagnostics">{diagnostics.map((note,i)=><li className={note.severity} key={i}>
                <strong>{note.severity==='error'?'Error · ':'Warning · '}</strong>
                {note.blockId ? <button className="text-button" onClick={()=>focusBlock(note.blockId!)}>{note.message}</button> : note.message}
              </li>)}</ul>}
              {busy==='compile'&&<div className="compile-progress" role="status"><progress aria-label="Estimated compilation progress" value={compileProgress} max={100}/><span>{compileProgress}% · Estimated build stage</span></div>}
              <pre className="console-body" tabIndex={0}>{buildLog?stale?buildLog:<BuildLog log={buildLog} main={folder?.main??filename} folder={folder} jump={jumpToBuild}/>:toolError ||
                (!desktop ? 'Use the Windows app to compile, upload and simulate.' : toolchain && !core ? install :
                  errors.length ? 'Resolve the errors above before compiling.' : 'Ready to compile for '+boards[board].name+'.')}</pre>
            </div>
            <div className="panel" role="tabpanel" id="panel-upload" hidden={benchOpen||collapsed||tab!=='upload'} aria-labelledby="tab-upload">
              <pre className="console-body" tabIndex={0}>{uploadLog || 'Compile your sketch and select a serial port to upload.'}</pre>
            </div>
            <SerialMonitor sim={sim} circuit={benchOpen} close={()=>showCircuitSerial(false)} hidden={benchOpen?!circuitSerial:collapsed || tab!=='serial'} lock={!!busy} port={port} connected={connected} setConnected={setConnected} />
          </section>
        </div>
        {!benchOpen && showInspector && <aside className="inspector">
          <h2>Circuit<button title="Open circuit" aria-label="Open circuit" onClick={()=>openMode('circuit')}><ArrowUpRight/></button></h2>
          <button className="circuit-thumbnail" onClick={()=>openMode('circuit')}>
            {snapshot?.epoch===projectEpoch&&snapshot.image?<img src={snapshot.image} alt="Return to circuit"/>:<><CircuitBoard/>{partCount(layout)} parts · {layout.wires.length} wires</>}
          </button>
          {layout.arm&&<section className="servo-links"><h3>Servo connections</h3>
            {mountedServos(layout).map((id,i)=>{
              const sig=socketId(id,'SERVO SIG');
              const link=layout.wires.find(w=>w.a===sig||w.b===sig);
              return <div key={id}><Gauge/>{jointNames[i]}<code>{link?(link.a===sig?link.b:link.a):'Open'}</code></div>
            })}
          </section>}
          <details key={String(active)} open={active||undefined}><summary>Pin monitor</summary><Inspector probe={probe}/></details>
          <button className="inspect-board" onClick={()=>{changePanel('all');openMode('circuit')}}><Cpu/>Inspect circuit</button>
        </aside>}
      </div>

      <dialog onClose={()=>setPairOpen(false)} ref={pairDialog} className="pair-dialog">
        <h2>Board simulations <button className="quiet" aria-label="Close hybrid settings" onClick={()=>pairDialog.current?.close()}><X/></button></h2>
        <div className="pair-options">
          <strong>{sim.runningKeys.length} of {mountedKeys.length} running</strong>
          <button disabled={dc||locked||!desktop||mountedKeys.every(k=>sim.keys.includes(k))} onClick={()=>sim.start(mountedKeys)}>Run all</button>
          <button disabled={!sim.keys.length} onClick={()=>sim.stop()}>Stop all</button>
        </div>
        {mountedKeys.map(key=>{
          const live=sim.keys.includes(key);
          return <div className="board-run" key={key}>
            <div><strong>{tabLabel(key)}</strong>
              <small>{sim.runningKeys.includes(key)?'Running':live?'Starting…':'Stopped'}</small></div>
            <button disabled={locked} onClick={()=>{pairDialog.current?.close();switchSketch(key);}}><CodeXml/>Code</button>
            <button aria-label={'Reset '+tabLabel(key)} disabled={locked||!sim.runningKeys.includes(key)} onClick={()=>sim.resetBoard(key)}><RefreshCw/>Reset</button>
            <button aria-label={(live?'Stop ':'Run ')+tabLabel(key)} disabled={!live&&(locked||dc||!desktop)} onClick={()=>live?sim.stopBoard(key):sim.start([key])}>
              {live?<Square/>:<Play/>}{live?'Stop':'Run'}</button>
          </div>;
        })}
        {sim.error&&<p role="alert">{sim.error}</p>}
        {sim.link&&<p>{sim.link}</p>}
        {sim.wireStatus&&<p>I²C · {sim.wireStatus}</p>}
        {sim.spiStatus&&<p>SPI · {sim.spiStatus}</p>}
        {sim.keys.length>0&&<details>
          <summary>Serial output</summary>
          {sim.keys.map(k=><div key={k}><strong>{tabLabel(k)}</strong>
            <BoardOutput text={sim.outputFor(k).slice(-1500)}/></div>)}
        </details>}
        {(candidate||peer)&&<details>
          <summary>Arduino + ESP32 shortcut</summary>
          <div className="pair-options">
            <label><input type="checkbox" disabled={locked||active||sim.starting||(!candidate&&!peer)}
              checked={!!peer} onChange={e=>updatePair(pairKey??candidateKey??'',e.target.checked)}/> Run both boards</label>
            <select aria-label="Second board" disabled={locked||active||sim.starting}
              value={pairKey??candidateKey??''} onChange={e=>updatePair(e.target.value,!!peer)}>
              {keys.filter(key=>isUnoFamily(boardFor(key)!)!==isUnoFamily(board)).map(key=>
                <option value={key} key={key}>{tabLabel(key)}{mountedKeys.includes(key)?'':' · missing'}</option>)}
            </select>
          </div>
          <p>Use a common ground and matching baud rates. Connect ESP TX0 to Arduino RX. Use a voltage divider from Arduino TX to ESP RX0.</p>
          {pairKey&&<BoardOutput text={sim.outputFor(pairKey).slice(-3000)}/>}
        </details>}
        <button className="primary" onClick={()=>pairDialog.current?.close()}>Done</button>
      </dialog>
      <footer>
        {!benchOpen&&<button title="Toggle library" aria-label="Toggle library" aria-pressed={showLibrary} onClick={()=>{
          canvas.current?.getToolbox()?.clearSelection();toggleLibrary(!showLibrary);
        }}><PanelLeft /></button>}
        <button id="circuit-serial" aria-label="Serial monitor" aria-expanded={benchOpen?circuitSerial:!collapsed&&tab==='serial'} aria-controls="panel-serial"
          onClick={()=>{if(benchOpen)showCircuitSerial(open=>!open);else{setTab('serial');collapse(tab==='serial'&&!collapsed)}}}><Terminal/><span>Serial monitor</span></button>
        <button aria-pressed={benchOpen&&webOpen} aria-label="Web Preview"
          title={benchOpen&&webOpen?'Minimize Web Preview':preview==='minimized'?'Restore Web Preview':'Open Web Preview'}
          onClick={()=>{if(!benchOpen)openMode('circuit');setPreview(benchOpen&&webOpen?'minimized':'visible')}}><Globe/><span>Web preview</span></button>
            <button aria-label="Arduino Library Manager" title={desktop?'Arduino Library Manager':'Open the Windows app to manage Arduino libraries'}
              disabled={!desktop||locked||sim.starting} onClick={()=>setLibrariesOpen(true)}><LibraryBig/><span>Libraries</span></button>
        {(mountedKeys.length>1||hybrid)&&<button aria-pressed={sim.keys.length>1} title="Manage board simulations" onClick={()=>{setPairOpen(true);pairDialog.current?.showModal();}}><Link2/>Hybrid</button>}
        <div className="status" role="status" title={placementHint || buildStatus || sim.unavailable || 'Ready'}>
          <i className={active?'dot lit':'dot'} />
          <span className="truncate">{active&&sim.paused?'Paused':dc?'DC simulation · No code':sim.keys.length>1?sim.runningKeys.length+'/'+sim.keys.length+' running · '+(sim.link||sim.phase):sim.running&&keys.length>1?tabLabel(runKey)+' running':sim.running&&board==='unoWifi'?'UNO R4 · Compatibility mode':sim.latest?.esp?'ESP32 firmware · QEMU':sim.running?'Simulation running':sim.starting?sim.phase||'Preparing simulation…':placementHint||sim.preparing||(outdated&&buildStatus)||sdk.status||buildStatus||'Ready'}</span>
          {sim.latest && (!showInspector || mode === 'circuit') && <code>{elapsed(sim.latest.ms)}</code>}
        </div>
        <button className={'health '+(problemCount?'problem':problems.length?'warning':'')} aria-label="Diagnostics" title={problems.length?problems.map(p=>p.message).join('\n'):'Diagnostics · No issues reported'} onClick={()=>setStudioDialog('diagnostics')}>
          {problemCount?<CircleAlert/>:problems.length?<TriangleAlert/>:<CircleCheck/>}
          {issue?.label??(problemCount?problemCount+(problemCount===1?' error':' errors'):circuitIssues[0]?.label??(problems.length?'Warnings':'No errors'))}</button>
        <button aria-label="Command palette" title="Commands (Ctrl+Shift+P)" aria-keyshortcuts="Control+Shift+P" onClick={()=>setStudioDialog('commands')}><Search/></button>
        <div className="hardware">
          {desktop&&<button className="core" aria-label="Check toolchain" title={coreLabel+' · '+(toolError||toolchain?.version||'Check toolchain')} disabled={locked||toolBusy}
            onClick={()=>{if(benchOpen)openMode('code');setTab('build');collapse(false);refreshToolchain();}}><Check/></button>}
          <label className="board-picker"><Cpu /><select title={boards[board].name} aria-label="Board" value={board} disabled={locked||!!peer||sim.starting} onChange={e=>{
            const id=e.target.value as BoardId;
            const key=boardKey(layout,id)??defaultKey(id);
            if(keys.includes(key)||keys.length>1||mountedKeys.length||folder||hasSketch(code))switchSketch(key,mode);
            else {setPart(key);setBoard(id);setPin(isUnoFamily(id)?'13':'2');setStatus('');setBuildLog('');setUploadLog('');changed();}
          }}>{supportedBoards.map(id=><option key={id} value={id}>{boards[id].name}</option>)}</select></label>
          {board==='nano'&&<label title="Nano upload profile"><select aria-label="Nano bootloader" disabled={locked}
            value={oldBootloader?'old':'standard'} onChange={e=>setOldBootloader(e.target.value==='old')}>
            <option value="standard">ATmega328P</option><option value="old">Old bootloader</option>
          </select></label>}
          <label className="port-picker" data-desktop={desktop}><Link2 /><select aria-label="Port" value={port} disabled={!desktop||locked||connected||portBusy||!ports.length}
            title={selectedPort?.detail ?? (desktop?'Connect a board with a USB data cable and refresh ports.':'Open PinFlow Studio for Windows to use USB.')}
            onChange={e=>setPort(e.target.value)}>
            <option value="">{portPlaceholder}</option>
            {ports.map(p=><option key={p.name} value={p.name}>{p.name} · {p.detail}</option>)}
          </select></label>
          <button title="Refresh ports" aria-label="Refresh ports" onClick={refreshPorts} disabled={!desktop||locked||connected||portBusy}>
            <RefreshCw className={portBusy?'spin':''} /></button>
          <Appearance />
          <button title={(focus?'Exit focus mode':'Focus mode')+' (Ctrl+Shift+F)'} aria-label="Focus mode" aria-pressed={!!focus} onClick={toggleFocus}><Scan/></button>
          <button title="Toggle inspector" aria-label="Toggle inspector" aria-pressed={benchOpen?!webOpen&&(panel==='part'||panel==='all'):showInspector} onClick={()=>{
            if(benchOpen)changePanel(!webOpen&&(panel==='all'||panel==='part')?'library':'all');
            else toggleInspector(!showInspector);
          }}><PanelRight /></button>
        </div>
      </footer>
    </main>
  );
}
