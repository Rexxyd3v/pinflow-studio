import * as Blockly from 'blockly';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import '../src/editor/blocks.ts';
import { boards } from '../src/boards/boards.ts';
import type { BoardId } from '../src/boards/boards.ts';
import { generate } from '../src/editor/generator.ts';
import { parseProject, restoreProject } from '../src/app/projects.ts';
import { LcdNetwork } from '../src/electronics/lcd.ts';
import { createUno } from '../src/boards/avr/uno.ts';

const installedCli = [
  process.env.ProgramFiles, process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs'),
].filter(Boolean).map((root) => join(root!, 'Arduino IDE', 'resources', 'app', 'lib', 'backend', 'resources', 'arduino-cli.exe'))
  .find(existsSync);
const cli = process.env.PINFLOW_ARDUINO_CLI || installedCli || 'arduino-cli';

const project = parseProject(readFileSync(new URL('../examples/uno-lcd.pinflow.json', import.meta.url), 'utf8'));
const workspace = new Blockly.Workspace();
restoreProject(workspace, project);
const selected = process.argv.slice(2);
const targets: BoardId[] = selected.length ? selected.map((arg) => {
  if (arg !== 'uno' && arg !== 'nano' && arg !== 'esp32') throw new Error(`Unknown target: ${arg}`);
  return arg;
}) : ['uno', 'esp32'];
mkdirSync('.verification', { recursive: true });

for (const board of targets) {
  // Use an output-capable pin exposed on the ESP32 Dev Module profile.
  for (const block of workspace.getAllBlocks(false)) {
    if (block.getField('PIN')) block.setFieldValue(board !== 'esp32' ? '13' : '23', 'PIN');
  }
  const result = generate(workspace, board);
  if (!result.code) throw new Error(JSON.stringify(result.diagnostics));
  const folder = mkdtempSync(resolve('.verification', `lcd-${board}-`));
  const sketch = join(folder, 'PinFlowSketch');
  const output = join(folder, 'firmware');
  mkdirSync(sketch);
  const tmp = join(folder, 'tmp');
  mkdirSync(tmp);
  writeFileSync(join(sketch, 'PinFlowSketch.ino'), result.code);
  console.log(`Compiling ${boards[board].fqbn}`);
  const build = spawnSync(cli, ['compile', '--fqbn', boards[board].fqbn, '--build-path', join(folder, 'build'), '--output-dir', output, sketch], { stdio: 'inherit', env: { ...process.env, TEMP: tmp, TMP: tmp, ARDUINO_BUILD_CACHE_PATH: resolve('.verification', 'arduino-cache') } });
  if (build.error || build.status !== 0) {
    console.error(build.error ?? `Compiler exited with status ${build.status ?? build.signal}.`);
    process.exitCode = 1;
    continue;
  }
  const extension = board !== 'esp32' ? '.hex' : '.bin';
  const artifacts = readdirSync(output).filter((name) => name.endsWith(extension));
  if (!artifacts.length) throw new Error(`No ${extension} firmware was produced.`);
  if (board !== 'esp32') {
    const bus=new LcdNetwork();
    bus.update({lcd:'ready'});
    const run=createUno(readFileSync(join(output,'PinFlowSketch.ino.hex'),'utf8'),undefined,bus);
    run(500);
    console.log(folder,bus.frames());
    assert.equal(bus.frames().lcd.rows[0].trim(),'PinFlow Studio');
    assert.equal(bus.frames().lcd.rows[1].trim(),'Hello, world!');
    run(1600);
    assert.equal(bus.frames().lcd.rows[1].trim(),'I2C 0x27   READY');
  }
}
