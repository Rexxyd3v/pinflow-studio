import * as Blockly from 'blockly';
import {boardFor} from '../editor/sketchTabs.ts';
import {validateFolder,type SketchFolder} from '../editor/sketchFolder.ts';
import { blockTypes } from '../editor/blocks.ts';
import { parseBench, type Layout } from '../circuit/bench.ts';
import { boards,isUnoFamily,supportedBoards } from '../boards/boards.ts';
import type { BoardId } from '../boards/boards.ts';
import type { Generation } from '../editor/generator.ts';

export const projectExtension = 'pinflow.json';
export const maxProjectBytes = 8 * 1024 * 1024;
type WorkspaceState = ReturnType<typeof Blockly.serialization.workspaces.save>;

export interface Project {
  formatVersion: 1;
  name: string;
  board: BoardId;
  boardConfiguration: { fqbn: string };
  workspace: WorkspaceState;
  activePart?:string;
  folder?:SketchFolder;
  sketches?:Record<string,{code:string;workspace?:WorkspaceState;folder?:SketchFolder}>;
  hybrid?: import('../simulation/hybrid.ts').Peer & {enabled:boolean};
  circuit?: Layout;
  code?: string;
  view?: 'circuit' | 'code' | 'blocks';
  pinConfiguration: Generation['pins'];
  requiredLibraries: string[];
  metadata: { createdAt: string; updatedAt: string };
}

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const timestamp = (value: unknown): value is string =>
  typeof value === 'string' && value.length < 40 && Number.isFinite(Date.parse(value));

export function createProject(
  name: string, board: BoardId, workspace: WorkspaceState = {},
  generation?: Generation, createdAt = new Date().toISOString(),
): Project {
  return {
    formatVersion: 1, name: name.trim() || 'Untitled', board,
    boardConfiguration: { fqbn: boards[board].fqbn },
    workspace,
    pinConfiguration: generation?.pins ?? {},
    requiredLibraries: generation?.libraries ?? [],
    metadata: { createdAt, updatedAt: new Date().toISOString() },
  };
}

// All Save, Save As and browser exports must include the actual design.
export function serializeProject(project:Project & Required<Pick<Project,'circuit'|'view'>>) {
  // Indented Blockly chains can be much larger than their compact form.
  let contents=JSON.stringify(project,null,2)+'\n';
  if(new TextEncoder().encode(contents).length>maxProjectBytes) contents=JSON.stringify(project);
  // No Save or Save As may overwrite a file with a project that cannot reopen.
  parseProject(contents);
  return contents;
}

export function projectFilename(name: string): string {
  const stem = name.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '').slice(0, 100);
  return `${stem || 'Untitled'}.${projectExtension}`;
}

function checkWorkspace(state: Record<string, unknown>) {
  const invalid = () => { throw new Error('The project contains invalid Blockly workspace data.'); };
  const ids = new Set<string>();
  const variableIds = new Set<string>();
  let count = 0;

  if (state.variables !== undefined) {
    if (!Array.isArray(state.variables) || state.variables.length > 1000) return invalid();
    for (const variable of state.variables) {
      if (!record(variable) || typeof variable.id !== 'string' || !variable.id ||
          typeof variable.name !== 'string' || !variable.name.trim() || variableIds.has(variable.id) ||
          (variable.type !== undefined && variable.type !== '')) return invalid();
      variableIds.add(variable.id);
    }
  }

  function connection(value: unknown, depth: number) {
    if (!record(value) || (!value.block && !value.shadow)) return invalid();
    if (value.block !== undefined) checkBlock(value.block, depth);
    if (value.shadow !== undefined) checkBlock(value.shadow, depth);
  }

  function checkBlock(value: unknown, depth: number) {
    if (!record(value) || ++count > 2000 || depth > 128 || typeof value.type !== 'string') return invalid();
    if (!blockTypes.has(value.type)) throw new Error(`The project contains an unknown block: ${value.type}.`);
    if (value.id !== undefined) {
      if (typeof value.id !== 'string' || !value.id || ids.has(value.id)) return invalid();
      ids.add(value.id);
    }
    if (value.fields !== undefined && !record(value.fields)) return invalid();
    if (value.type === 'variables_get' || value.type === 'variables_set' || value.type==='math_change') {
      const field = record(value.fields) ? value.fields.VAR : undefined;
      if (!record(field) || typeof field.id !== 'string' || !variableIds.has(field.id)) {
        throw new Error('The project references a variable that does not exist.');
      }
    }
    if (value.inputs !== undefined) {
      if (!record(value.inputs)) return invalid();
      for (const input of Object.values(value.inputs)) connection(input, depth + 1);
    }
    // Sequential statements are siblings. Only nested inputs consume depth.
    if (value.next !== undefined) connection(value.next, depth);
  }

  if (state.blocks !== undefined) {
    if (!record(state.blocks) || state.blocks.languageVersion !== 0 || !Array.isArray(state.blocks.blocks)) return invalid();
    for (const block of state.blocks.blocks) checkBlock(block, 0);
  }
}

export function parseProject(source: string): Project {
  if (new TextEncoder().encode(source).length > maxProjectBytes) throw new Error('Project files are limited to 8 MB.');
  let data: unknown;
  try {
    data = JSON.parse(source.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('This file does not contain valid JSON.');
  }
  if (!record(data) || !Object.hasOwn(data, 'formatVersion')) throw new Error('This file is missing the PinFlow project version.');
  if (data.formatVersion !== 1) throw new Error(`Unsupported PinFlow project version: ${String(data.formatVersion)}. This prototype reads version 1.`);
  if (typeof data.name !== 'string' || !data.name.trim() || data.name.length > 120 ||
      !isBoardId(data.board) || !record(data.workspace) ||
      !record(data.boardConfiguration) || data.boardConfiguration.fqbn !== boards[data.board].fqbn ||
      !record(data.pinConfiguration) || !Array.isArray(data.requiredLibraries) ||
      !data.requiredLibraries.every((library) => typeof library === 'string') ||
      !record(data.metadata) || !timestamp(data.metadata.createdAt) || !timestamp(data.metadata.updatedAt)) {
    throw new Error('This PinFlow project has missing or invalid settings.');
  }
  if(data.hybrid!==undefined){
    const h=data.hybrid;
    if(!record(h)||(h.key!==undefined&&(typeof h.key!=='string'||boardFor(h.key)!==h.board||h.key===data.activePart))||typeof h.code!=='string'||typeof h.enabled!=='boolean'||
       !supportedBoards.some(id=>id===h.board && (!h.enabled||isUnoFamily(id)!==isUnoFamily(data.board as BoardId))))
      throw new Error('Invalid hybrid board or sketch.');
  }
  if(data.circuit!==undefined) data.circuit=parseBench(data.circuit);
  if(data.code!==undefined && typeof data.code!=='string') throw new Error('The project contains invalid Arduino code.');
  if(data.folder!==undefined) validateFolder(data.folder);
  if(data.view!==undefined && !['circuit','code','blocks'].some(view=>view===data.view))
    throw new Error('The project contains an invalid workspace view.');
  if(data.activePart!==undefined && (typeof data.activePart!=='string'||boardFor(data.activePart)!==data.board))
    throw new Error('Invalid active sketch board.');
  if(data.sketches!==undefined){
    if(!record(data.sketches))throw new Error('Invalid sketch tabs.');
    for(const [key,sketch] of Object.entries(data.sketches)){
      if(!boardFor(key)||key===data.activePart||!record(sketch)||typeof sketch.code!=='string')
        throw new Error('Invalid board sketch.');
      if(sketch.folder!==undefined) validateFolder(sketch.folder);
      if(sketch.workspace!==undefined){
        if(!record(sketch.workspace))throw new Error('Invalid board blocks.');
        checkWorkspace(sketch.workspace);
        const other=new Blockly.Workspace();
        try{
          checkBlockConnections(sketch.workspace,other);
          Blockly.serialization.workspaces.load(sketch.workspace,other,{recordUndo:false});
        }finally{other.dispose();}
      }
    }
  }
  checkWorkspace(data.workspace);

  // Validate with the same serializers before replacing the user's visible workspace.
  const staged = new Blockly.Workspace();
  try {
    checkBlockConnections(data.workspace, staged);
    Blockly.serialization.workspaces.load(data.workspace, staged, { recordUndo: false });
  } catch (error) {
    throw new Error(`The Blockly workspace could not be restored. ${String(error)}`);
  } finally {
    staged.dispose();
  }
  return data as unknown as Project;
}

function isBoardId(value:unknown):value is BoardId {
  return supportedBoards.some(id=>id===value);
}

function checkBlockConnections(state: WorkspaceState, workspace: Blockly.Workspace) {
  type Node = Parameters<typeof Blockly.serialization.blocks.append>[0];
  type Connection = { block?: Node; shadow?: Node };
  function check(node: Node, socket?: Blockly.Connection) {
    const block = workspace.newBlock(node.type);
    const plug = block.outputConnection ?? block.previousConnection;
    if (socket) {
      const required = socket.type === Blockly.ConnectionType.INPUT_VALUE
        ? Blockly.ConnectionType.OUTPUT_VALUE : Blockly.ConnectionType.PREVIOUS_STATEMENT;
      if (!plug || plug.type !== required || !workspace.connectionChecker.doTypeChecks(socket, plug)) {
        throw new Error(`Incompatible block connection for ${block.type}.`);
      }
    }
    for (const [name, value] of Object.entries(node.fields ?? {})) {
      const field = block.getField(name);
      if (!field) throw new Error(`Unknown field ${name} on ${block.type}.`);
      if (field instanceof Blockly.FieldDropdown && !(field instanceof Blockly.FieldVariable)
          && !field.getOptions(false).some(([, id]) => id === value)) {
        throw new Error(`Invalid ${name.toLowerCase()} on ${block.type}.`);
      }
      if (field instanceof Blockly.FieldNumber && (typeof value !== 'number' || !Number.isFinite(value))) {
        throw new Error(`Invalid number on ${block.type}.`);
      }
    }
    for (const [name, input] of Object.entries(node.inputs ?? {})) {
      const connection = block.getInput(name)?.connection;
      if (!connection) throw new Error(`Unknown input ${name} on ${block.type}.`);
      visit(input, connection);
    }
    if (node.next) {
      if (!block.nextConnection) throw new Error(`Unexpected next block on ${block.type}.`);
      visit(node.next, block.nextConnection);
    }
    block.dispose(false);
  }
  function visit(item: Connection, socket: Blockly.Connection) {
    if (item.shadow) check(item.shadow, socket);
    if (item.block) check(item.block, socket);
  }

  // Temporary IDs from inspection must be gone before the real serialization load.
  Blockly.Events.disable();
  try {
    for (const node of (state.blocks?.blocks ?? []) as Node[]) check(node);
    workspace.clear();
  } finally {
    Blockly.Events.enable();
  }
}

export function restoreProject(workspace: Blockly.Workspace, project: Project) {
  Blockly.serialization.workspaces.load(project.workspace, workspace, { recordUndo: false });
  workspace.clearUndo();
}
