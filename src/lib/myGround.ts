import type { Project } from '../types';
import { getState, update } from '../store';
import { groundOf } from '../engine/brand';
import type { GroundId } from '../engine/ground';
import { getChannel, setChannel } from './channel';

/** the set of the channel: `on` = behind the panels of every new project */
export interface MyGround { name: string; id: GroundId; tint?: string; on: boolean }

/** the channel's set put on a project; without one, the project as it is */
export function withMyGround(p: Project, g: MyGround | undefined): Project {
  if (!g) return p;
  const brand = { ...(p.brand ?? {}), name: g.name, ground: g.id, ...(g.tint ? { tint: g.tint } : {}) };
  return { ...p, brand, ...(g.on ? { background: 'chaine' as const } : {}) };
}

/** a change of the set: on this project, and on the next ones. A name or a colour alone does not put it behind the panels */
export function setMyGround(patch: { name?: string; id?: GroundId; tint?: string; on?: true }): void {
  const was = getState().project.brand ?? {}, kept = getChannel().ground;
  const g: MyGround = { name: patch.name ?? was.name ?? kept?.name ?? '', id: patch.id ?? was.ground ?? kept?.id ?? 'noms', tint: patch.tint ?? was.tint ?? kept?.tint ?? groundOf(getState().project).tint, on: !!(patch.id || patch.on) || getState().project.background === 'chaine' };
  update((p) => withMyGround(p, g), 'ground');
  setChannel({ ground: g });
}

/** two ways for the set to live with the edit: the light of the panel shown, the low end of the music */
export function setGroundLife(patch: { follow?: boolean; pulse?: boolean }): void {
  update((p) => ({ ...p, brand: { ...(p.brand ?? {}), ...patch } }), 'ground');
}

/** another ground chosen for the project: the next ones do not start with the set any more; its name and colour are kept */
export function leaveMyGround(): void {
  const g = getChannel().ground;
  if (g?.on) setChannel({ ground: { ...g, on: false } });
}

/** no set any more: the printed paper of a new project */
export function dropMyGround(): void {
  update((p) => ({ ...p, background: 'paper' }), 'ground');
  leaveMyGround();
}
