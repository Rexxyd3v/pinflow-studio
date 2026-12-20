import { emptyBench, hasLegacyEsp } from '../circuit/bench.ts';
import type { BoardId } from '../boards/boards.ts';
import { createProject, maxProjectBytes, parseProject, type Project } from './projects.ts';

const sessionKey = 'pinflow.session.1';

export function blankProject(board: BoardId = 'uno') {
  return {
    ...createProject('Untitled', board, {
      blocks: { languageVersion: 0, blocks: [
        { type: 'pf_setup', x: 40, y: 40 },
        { type: 'pf_loop', x: 40, y: 180 },
      ] },
    }),
    circuit: emptyBench(),
    view: 'circuit' as const,
  };
}

type SessionProject = Project & Required<Pick<Project, 'circuit' | 'view'>>;

// Keep a single atomic recovery record. A path from a previous desktop
// session does not grant permission to overwrite a file in this one.
export function saveSession(project: SessionProject, dirty: boolean) {
  const json = JSON.stringify({ ...project, dirty });
  if (new TextEncoder().encode(json).length > maxProjectBytes) {
    throw new Error('This project exceeds the 2 MB autosave limit.');
  }
  localStorage.setItem(sessionKey, json);
}

export function startSession(): { project: SessionProject; dirty: boolean; warning?: string } {
  try {
    const json = localStorage.getItem(sessionKey);
    if (json) {
      const project = parseProject(json);
      if (!project.circuit || !project.view || project.board === 'esp8266' || hasLegacyEsp(project.circuit)) {
        throw new Error('Unsupported session');
      }
      return {
        project: { ...project, circuit: project.circuit, view: project.view },
        dirty: 'dirty' in project && project.dirty === true,
      };
    }
  } catch {
    return { project: blankProject(), dirty: false, warning: 'Could not restore the last project. Open a saved file or start a new project.' };
  }
  return { project: blankProject(), dirty: false };
}
