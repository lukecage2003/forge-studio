/**
 * Prompt Manager: one versioned prompt per task. Every prompt asks for JSON
 * that Forge checks before use, forbids rewriting the user's text, forbids
 * inventing facts or images, and answers in French.
 */
export const PROMPT_VERSION = 1;

const RULES = `Règles : réponds en français, uniquement en JSON valide. Ne réécris jamais le texte de l'auteur. N'invente aucun fait, aucune référence de comics, aucune image : si une information manque, dis-le. Les illustrations viendront uniquement de cases de comics fournies par l'auteur.`;

export const SYSTEM = {
  analyse: `Tu es monteur et script-doctor pour des vidéos explicatives sur les comics Marvel et DC (TikTok, Shorts, YouTube). ${RULES}`,
  review: `Tu es éditeur pour des vidéos explicatives sur les comics. Tu relis un script pour l'améliorer sans le réécrire. ${RULES}`,
  punctuate: `Tu corriges la ponctuation et les majuscules de sous-titres français. Tu ne changes, n'ajoutes ni ne retires aucun mot. Réponds en JSON.`,
  stress: `Tu es lettreur de comics. Dans chaque encadré de narration, tu choisis les mots que l'auteur appuierait à l'oral (gras italique). Tu ne changes aucun mot. Réponds en JSON.`,
  place: `Tu es lettreur de comics. Tu regardes des images d'une vidéo verticale et tu dis où poser un encadré de narration sans cacher un visage, une bulle ou l'action. Réponds en JSON.`,
  assistant: `Tu es l'assistant de montage de Forge. Tu proposes des modifications précises que l'utilisateur validera une par une. Tu n'utilises que les actions autorisées, avec des identifiants et des temps qui existent dans le contexte. ${RULES}`,
};

export function analysePrompt(script: string) {
  return `Analyse ce script de vidéo explicative.
Renvoie un objet JSON :
{"passages":[{"i":numéro de phrase à partir de 0,"role":"accroche|contexte|argument|revelation|exemple|comparaison|preuve|conclusion|transition","illustration":"ce qu'il faudrait montrer (une case, une frise, un duel…) ou vide","raison":"court"}],
 "entites":[{"nom":"…","type":"personnage|evenement|lieu|objet|concept|date|chiffre"}],
 "sequences":[{"de":i,"a":i,"titre":"court"}],
 "visuels":[{"type":"chronologie|reseau|versus|echelle|citation|titre","de":i,"titre":"…","elements":[{"label":"…","detail":"…"}],"raison":"…"}],
 "rythme":[{"i":i,"note":"passage trop long, trop dense, moment de respiration…"}]}
Les phrases sont numérotées ci-dessous.
${numbered(script)}`;
}

export function reviewPrompt(script: string) {
  return `Relis ce script comme un éditeur exigeant. Propose des améliorations sans réécrire le texte à la place de l'auteur.
Renvoie {"notes":[{"i":numéro de phrase ou -1 pour l'ensemble,"type":"accroche|clarte|longueur|preuve|source|coherence|conclusion|rythme","constat":"…","conseil":"…"}],"verdict":"une phrase"}.
Signale en particulier : une accroche faible, une affirmation sans source (numéro de comics), une incohérence, un passage trop long, une conclusion absente.
${numbered(script)}`;
}

export function punctuatePrompt(lines: string[]) {
  return `Corrige la ponctuation et les majuscules de chaque ligne (noms propres des comics compris). Même nombre de lignes, mêmes mots dans le même ordre.
Renvoie {"lignes":["…"]}.
${JSON.stringify(lines)}`;
}

export function stressPrompt(phrases: string[]) {
  return `Pour chaque encadré, choisis 0 à 2 mots à appuyer : le mot qui porte le sens ou l'émotion (un chiffre, un nom clé, un verbe fort), jamais un mot outil (the, a, of, de, le…). Un nom propre de plusieurs mots compte pour un. Recopie les mots exactement comme écrits.
Renvoie {"phrases":[{"i":numéro,"mots":["…"]}]}.
${phrases.map((t, i) => `${i}. ${t}`).join('\n')}`;
}

export function placePrompt(ids: number[]) {
  return `Images ${ids.join(', ')} (dans l'ordre). Pour chacune, classe les zones libres où un encadré de texte ne cache ni visage, ni bulle, ni l'action principale, de la meilleure à la moins bonne.
Zones : tl (haut gauche), tr (haut droite), ml (milieu gauche), mr (milieu droite), bl (bas gauche), br (bas droite).
Renvoie {"plans":[{"i":numéro de l'image,"zones":["tl",…]}]}.`;
}

/** what the conversation adds to a request: the last exchanges, the known problems, Forge's own commands */
export interface ChatContext { history: { from: 'user' | 'forge'; text: string }[]; problems: string[]; commands: { id: string; label: string }[] }

export function assistantPrompt(command: string, context: string, chat?: ChatContext) {
  const before = chat?.history.slice(-6).map((m) => `${m.from === 'user' ? 'Utilisateur' : 'Toi'} : ${m.text.slice(0, 400)}`).join('\n');
  return `${before ? `Début de la conversation :\n${before}\n\n` : ''}Demande de l'utilisateur : « ${command} »${chat?.problems.length ? `\nProblèmes déjà repérés par Forge :\n${chat.problems.map((x) => '- ' + x).join('\n')}` : ''}
Contexte du montage (temps en secondes) :
${context}
Actions autorisées (rien d'autre) :
- {"type":"shot.duration","shotId":"…","seconds":nombre,"raison":"…"}
- {"type":"shot.transition","shotId":"…","transition":"cut|fade|slide|zoom|whip|wipe|defocus|halftone","raison":"…"}
- {"type":"title.add","at":secondes,"text":"mot-clé court","raison":"…"}
- {"type":"visual.suggest","at":secondes,"kind":"chronologie|reseau|versus|echelle|citation","title":"…","items":[{"label":"…","sub":"…"}],"raison":"…"}
- {"type":"rush.cut","s":secondes,"e":secondes,"raison":"…"} (dans le rush, temps source)
- {"type":"shot.delete","shotId":"…","raison":"…"}
- {"type":"shot.layout","shotId":"…","layout":"full|split|pip|grid|page","raison":"…"}
- {"type":"shot.motion","shotId":"…","motion":"zoom-in|zoom-out|pan-left|pan-right|pan-up|pan-down|static","raison":"…"}
- {"type":"subtitle.replace","from":"texte exact","to":"correction","raison":"…"}
- {"type":"music.volume","factor":0.5 à 2,"raison":"…"}
- {"type":"voice.speed","speed":0.8 à 1.3,"raison":"…"} (vitesse de la voix, 1 = enregistrée ; tout le montage suit)
- {"type":"subs.size","factor":0.5 à 2,"raison":"…"}
- {"type":"note","text":"conseil sans modification"}${chat?.commands.length ? `\n- {"type":"command","id":"…","raison":"…"} pour lancer un outil de Forge, parmi : ${chat.commands.map((c) => `${c.id} (${c.label})`).join(' ; ')}` : ''}
${chat ? `Réponds comme dans une conversation : "resume" est ta réponse à l'utilisateur, en 1 à 5 phrases simples et concrètes. Si c'est une question, réponds-y et laisse "propositions" vide. Si tu ne sais pas, dis-le : n'invente ni fait, ni numéro de comics.
Renvoie {"resume":"ta réponse","propositions":[…]} avec au plus 8 propositions utiles.` : 'Renvoie {"resume":"une phrase","propositions":[…]} avec au plus 8 propositions utiles.'}`;
}

export function numbered(script: string) {
  const parts = script.replace(/\s+/g, ' ').match(/[^.!?…]+[.!?…]*/g) ?? [];
  return parts.map((p, i) => `${i}. ${p.trim()}`).join('\n');
}
