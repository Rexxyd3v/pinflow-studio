import {checkAvrUpload} from '../boards/avr/avrUpload.ts';
import {r4SimulationSource} from '../boards/unoWifi.ts';
import {simulationSource} from '../preview/radio/radio.ts';
import { Channel, invoke, isTauri } from '@tauri-apps/api/core';
import type { BoardId } from '../boards/boards.ts';
import {buildSources,type SketchFolder,type SourceFiles} from '../editor/sketchFolder.ts';

export const desktop = isTauri();
export type Port = { name: string; detail: string };
export type Toolchain = { executable: string; version: string; uno: string | null; unoWifi: string | null; esp32: string | null };
export type ArduinoLibrary = {
  missing?:string[];
  name: string; author: string; description: string;
  versions: string[]; installed: string[]; architectures: string[];
};
export type Build = { id: number; firmware: string; artifacts: string[]; unoHex: string | null };
type ProjectFile = { path: string; contents: string };

function outputChannel(onLog: (text: string) => void) {
  const output = new Channel<string>();
  output.onmessage = onLog;
  return output;
}

export const native = {
  cancelCompile:()=>invoke<void>("cancel_compile"),
  prepareEspSdk:(board:BoardId,headers:string[]|null)=>
    invoke<'busy'|'ready'|'interrupted'|'unavailable'>('prepare_esp_sdk',{board,headers}),
  espBoot:(id:number,key:string,board:BoardId,source:string,action:'run'|'prepare'|'standby',log:(s:string)=>void,batch=false,files?:SourceFiles)=>{
    const adapt=(text:string)=>simulationSource(board==='unoWifi'?r4SimulationSource(text):text);
    return invoke<void>('esp_boot',{id,key,batch,board,source:adapt(source),action,output:outputChannel(log),
      files:files&&Object.fromEntries(Object.entries(files).map(([path,text])=>[path,/\.(?:c|S)$/.test(path)?text:adapt(text)]))});
  },
  espExchange:(id:number,input:string)=>invoke<string[]>('esp_exchange',{id,input}),
  espPost:(id:number,input:string)=>invoke<string[]>('esp_exchange',{id,input,postOnly:true}),
  espStop:(id:number)=>invoke<void>('esp_stop',{id}),
  open: () => invoke<ProjectFile | null>('open_project'),
  save: (path: string | null, filename: string, contents: string) =>
    invoke<string | null>('save_project', { path, filename, contents }),
  ports: () => invoke<Port[]>('list_ports'),
  toolchain: () => invoke<Toolchain>('toolchain_status'),
  libraries: (query: string) => invoke<ArduinoLibrary[]>('search_libraries', { query }),
  libraryHeaders: (board: BoardId) => invoke<string[]>('library_headers', {board}),
  refreshLibraries: () => invoke<void>('update_library_index'),
  installLibrary: (name: string, version: string) => invoke<void>('install_library', { name, version }),
  compile: (board: BoardId, source: string, onLog: (text: string) => void, folder?:SketchFolder) =>
    invoke<Build>('compile_sketch', { board, ...buildSources(source,folder), output: outputChannel(onLog) }),
  upload: (board: BoardId, port: string, buildId: number, onLog: (text: string) => void, oldBootloader=false) => {
    const send=(log:(text:string)=>void)=>invoke<void>('upload_sketch',
      {board,port,buildId,oldBootloader,output:outputChannel(log)});
    return board==='uno'||board==='mega'||board==='nano'?checkAvrUpload(send,onLog):send(onLog);
  },
  serialConnect: (port: string, baud: number) => invoke<void>('serial_connect', { port, baud }),
  serialDisconnect: () => invoke<void>('serial_disconnect'),
  serialRead: () => invoke<number[]>('serial_read'),
  serialWrite: (text: string) => invoke<void>('serial_write', { text }),
};

export const message = (error: unknown) => error instanceof Error ? error.message : String(error);
