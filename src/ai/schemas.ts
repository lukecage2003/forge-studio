/**
 * The exact shape of each AI answer, as JSON Schema. A model that runs on this computer
 * (WebLLM through XGrammar, Ollama, LM Studio) is held to it while it writes: it can't
 * answer with an unknown action, a shot that doesn't exist or half a JSON. The content is
 * still checked afterwards (ai/tasks), whatever the model.
 */
export type Schema = Record<string, unknown>;

const str = { type: 'string' }, num = { type: 'number' }, int = { type: 'integer' };
const oneOf = (v: readonly string[]) => ({ type: 'string', enum: [...v] });
const list = (items: Schema, maxItems?: number) => ({ type: 'array', items, ...(maxItems ? { maxItems } : {}) });
const obj = (properties: Record<string, Schema>): Schema => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });

const ROLES = ['accroche', 'contexte', 'argument', 'revelation', 'exemple', 'comparaison', 'preuve', 'conclusion', 'transition'];

export const analyseSchema = (): Schema => obj({
  passages: list(obj({ i: int, role: oneOf(ROLES), illustration: str, raison: str })),
  entites: list(obj({ nom: str, type: oneOf(['personnage', 'evenement', 'lieu', 'objet', 'concept', 'date', 'chiffre']) })),
  sequences: list(obj({ de: int, a: int, titre: str })),
  visuels: list(obj({ type: oneOf(['chronologie', 'reseau', 'versus', 'echelle', 'citation', 'titre']), de: int, titre: str, elements: list(obj({ label: str, detail: str })), raison: str })),
  rythme: list(obj({ i: int, note: str })),
});
export const reviewSchema = (): Schema => obj({
  notes: list(obj({ i: int, type: oneOf(['accroche', 'clarte', 'longueur', 'preuve', 'source', 'coherence', 'conclusion', 'rythme']), constat: str, conseil: str })),
  verdict: str,
});
export const punctuateSchema = (n: number): Schema => obj({ lignes: { type: 'array', items: str, minItems: n, maxItems: n } });
export const stressSchema = (): Schema => obj({ phrases: list(obj({ i: int, mots: list(str, 2) })) });
export const placeSchema = (): Schema => obj({ plans: list(obj({ i: int, zones: list(oneOf(['tl', 'tr', 'ml', 'mr', 'bl', 'br']), 6) })) });

/** the assistant's answer: only actions that exist, on shots and tools of THIS project */
export function assistantSchema(o: { shotIds: string[]; commandIds: string[]; rush: boolean; voice: boolean }): Schema {
  const act = (type: string, props: Record<string, Schema>, why = true) => obj({ type: { const: type }, ...props, ...(why ? { raison: str } : {}) });
  const shot = { shotId: oneOf(o.shotIds) };
  const actions = [
    ...(o.shotIds.length ? [
      act('shot.duration', { ...shot, seconds: num }),
      act('shot.transition', { ...shot, transition: oneOf(['cut', 'fade', 'slide', 'zoom', 'whip', 'wipe', 'defocus', 'halftone']) }),
      act('shot.delete', shot),
      act('shot.layout', { ...shot, layout: oneOf(['full', 'split', 'pip', 'grid', 'page']) }),
      act('shot.motion', { ...shot, motion: oneOf(['zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'pan-up', 'pan-down', 'static']) }),
    ] : []),
    act('title.add', { at: num, text: str }),
    act('visual.suggest', { at: num, kind: oneOf(['chronologie', 'reseau', 'versus', 'echelle', 'citation']), title: str, items: list(obj({ label: str, sub: str }), 8) }),
    ...(o.rush ? [act('rush.cut', { s: num, e: num })] : []),
    act('subtitle.replace', { from: str, to: str }),
    act('music.volume', { factor: num }),
    act('subs.size', { factor: num }),
    ...(o.voice ? [act('voice.speed', { speed: num })] : []),
    ...(o.commandIds.length ? [act('command', { id: oneOf(o.commandIds) })] : []),
    act('note', { text: str }, false),
  ];
  return obj({ resume: str, propositions: list({ anyOf: actions }, 8) });
}
