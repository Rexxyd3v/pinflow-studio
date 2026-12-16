import { Channel, invoke, isTauri } from '@tauri-apps/api/core';
import type { BoardId } from './boards.ts';

export const desktop = isTauri();
export type Port = { name: string; detail: string };
export type Toolchain = { executable: string; version: string; uno: string | null; esp8266: string | null; esp32: string | null };
export type ArduinoLibrary = {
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
  open: () => invoke<ProjectFile | null>('open_project'),
  save: (path: string | null, filename: string, contents: string) =>
    invoke<string | null>('save_project', { path, filename, contents }),
  ports: () => invoke<Port[]>('list_ports'),
  toolchain: () => invoke<Toolchain>('toolchain_status'),
  libraries: (query: string) => invoke<ArduinoLibrary[]>('search_libraries', { query }),
  refreshLibraries: () => invoke<void>('update_library_index'),
  installLibrary: (name: string, version: string) => invoke<void>('install_library', { name, version }),
  compile: (board: BoardId, source: string, onLog: (text: string) => void) =>
    invoke<Build>('compile_sketch', { board, source, output: outputChannel(onLog) }),
  upload: (board: BoardId, port: string, buildId: number, onLog: (text: string) => void) =>
    invoke<void>('upload_sketch', { board, port, buildId, output: outputChannel(onLog) }),
  serialConnect: (port: string, baud: number) => invoke<void>('serial_connect', { port, baud }),
  serialDisconnect: () => invoke<void>('serial_disconnect'),
  serialRead: () => invoke<number[]>('serial_read'),
  serialWrite: (text: string) => invoke<void>('serial_write', { text }),
};

export const message = (error: unknown) => error instanceof Error ? error.message : String(error);
