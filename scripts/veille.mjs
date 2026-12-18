// Veille hebdomadaire des aides pour GENTIA SYLVA.
// - Clé API lue UNIQUEMENT dans la variable d'environnement GEMINI_API_KEY (secret GitHub).
// - Gemini cherche (Google Search grounding) et résume ; il ne décide jamais de l'éligibilité.
// - Seuls les liens vers des domaines officiels sont conservés.
// - Aucune donnée personnelle, comptable ou client n'est envoyée.
import { readFile, writeFile } from 'node:fs/promises';

const OUT = new URL('../public/veille.json', import.meta.url);
const KEY = process.env.GEMINI_API_KEY;
const MOCK = process.env.MOCK === '1';
const API = 'https://generativelanguage.googleapis.com/v1beta';
const REPLI = ['gemini-flash-latest', 'gemini-flash-lite-latest'];

// Demande à Google la liste des modèles ouverts à CETTE clé, et classe les « flash » du plus récent au plus ancien.
async function modelesDisponibles() {
  const choisis = [];
  if (process.env.GEMINI_MODEL) choisis.push(process.env.GEMINI_MODEL);
  try {
    let page = '', noms = [];
    for (let i = 0; i < 5; i++) {
      const r = await fetch(`${API}/models?pageSize=200${page ? '&pageToken=' + page : ''}`, { headers: { 'x-goog-api-key': KEY }, signal: AbortSignal.timeout(30000) });
      if (!r.ok) break;
      const j = await r.json();
      noms.push(...(j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.replace(/^models\//, '')));
      if (!j.nextPageToken) break; page = j.nextPageToken;
    }
    const flash = noms.filter(n => /flash/i.test(n) && !/(image|tts|audio|live|embed|vision|exp|thinking|nano|banana)/i.test(n));
    const version = n => { const m = n.match(/gemini-(\d+(?:\.\d+)?)/); return m ? parseFloat(m[1]) : 0; };
    const rang = n => (/lite/i.test(n) ? 1 : 0) + (/preview/i.test(n) ? 2 : 0) + (/latest/i.test(n) ? 0.5 : 0);
    flash.sort((a, b) => (version(b) - version(a)) || (rang(a) - rang(b)) || a.localeCompare(b));
    choisis.push(...flash);
  } catch {}
  choisis.push(...REPLI);
  return [...new Set(choisis)].slice(0, 8);
}

export const OFFICIELS = ['bpifrance.fr', 'bpifrance-creation.fr', 'bourgognefranchecomte.fr', 'aer-bfc.com', 'euipo.europa.eu',
  'inpi.fr', 'service-public.fr', 'service-public.gouv.fr', 'entreprendre.service-public.gouv.fr', 'ademe.fr', 'agirpourlatransition.ademe.fr',
  'francetravail.fr', 'lafrenchtech.gouv.fr', 'economie.gouv.fr', 'entreprises.gouv.fr', 'impots.gouv.fr', 'urssaf.fr', 'les-aides.fr',
  'aides-entreprises.fr', 'cci.fr', 'europa.eu', 'ec.europa.eu', 'agriculture.gouv.fr', 'franceagrimer.fr', 'onf.fr', 'cnpf.fr',
  'fibois-bfc.fr', 'franceboisforet.fr', 'info.gouv.fr', 'gouvernement.fr', 'legifrance.gouv.fr', 'initiative-france.fr', 'reseau-entreprendre.org'];

const today = new Date().toISOString().slice(0, 10);

// Fiches vérifiées à la main sur les sources officielles : elles remplacent ce que l'IA a pu dire de faux ou de daté.
export const CORRECTIFS = [
  { re: /\bacre\b|aide (à|a) la cr[ée]ation (ou|et) (à |a )?la reprise/i, fiche: {
    organisme: 'Urssaf', type: 'exonération', axe: 'création',
    montant: 'Réduction de 25 % des cotisations sociales (taux à 75 %) jusqu\'à la fin du 3e trimestre civil suivant le début d\'activité',
    eligibilite_ei_micro: 'à confirmer',
    resume: 'Exonération partielle de cotisations pour les créateurs. Plus automatique depuis 2026 : demande à déposer à l\'Urssaf dans les 60 jours suivant le début d\'activité.',
    conditions: 'Réservée à certains publics : ARE/ASP, demandeur d\'emploi non indemnisé 6 mois sur 18, RSA/ASS, 18-25 ans (29 si handicap), moins de 30 ans sans ARE, reprise d\'entreprise en difficulté, CAPE, création en QPV ou en ZFRR/ZFRR+, PreParE. Pas d\'ACRE dans les 3 années précédentes. Être salarié n\'ouvre pas droit.',
    depenses_avant_depot_interdites: false, lien: 'https://entreprendre.service-public.gouv.fr/vosdroits/F11677',
    note_verification: 'Fiche officielle service-public (mise à jour du 01/07/2026), vérifiée le 18/12/2026. Voir l\'onglet Éligibilité ACRE de l\'appli.' } },
  { re: /bourse french tech(?!.*[ée]mergence)/i, fiche: {
    organisme: 'Bpifrance', type: 'subvention', axe: 'innovation',
    montant: 'Jusqu\'à 70 % des dépenses éligibles, plafonnée à 30 000 €',
    eligibilite_ei_micro: 'à confirmer',
    resume: 'Subvention pour la maturation d\'un projet innovant à fort potentiel, pour une entreprise de moins d\'un an.',
    conditions: 'Entreprise de moins d\'un an. Les entrepreneurs en entreprise individuelle sont éligibles à condition d\'être accompagnés par une structure dotée d\'un comité de sélection (incubateur, accélérateur, réseau). Aucune dépense avant dépôt.',
    depenses_avant_depot_interdites: true, lien: 'https://les-aides.fr/aide/M3OP3w/bpifrance.bourse-french-tech.pdf',
    note_verification: 'Fiche Bpifrance relayée par les-aides.fr, vérifiée le 18/12/2026. Voir l\'onglet Bourse French Tech de l\'appli.' } }
];
function corriger(a) {
  const c = CORRECTIFS.find(x => x.re.test(a.nom));
  return c ? { ...a, ...c.fiche, verifiee: true } : { ...a, verifiee: false };
}

// Vérifie que chaque page officielle répond encore (gratuit, sans IA).
async function verifierLien(u) {
  for (const methode of ['HEAD', 'GET']) {
    try {
      const r = await fetch(u, { method: methode, redirect: 'follow', signal: AbortSignal.timeout(20000),
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; gentia-veille/1.1; +https://github.com/mickaelperrot/gentia-veille)', 'Accept-Language': 'fr-FR,fr;q=0.9' } });
      if (r.status < 400) return 'ok';
      if (r.status === 404 || r.status === 410) { if (methode === 'GET') return 'introuvable'; continue; }
      if (methode === 'GET') return 'non vérifiable';
    } catch { if (methode === 'GET') return 'non vérifiable'; }
  }
  return 'non vérifiable';
}
async function verifierLiens(aides) {
  const file = [...aides];
  const travail = async () => { while (file.length) { const a = file.shift(); a.lien_statut = await verifierLien(a.lien); a.lien_verifie_le = today; } };
  await Promise.all(Array.from({ length: 4 }, travail));
}

const PROMPT = `Tu fais une veille des aides publiques pour une micro-entreprise française.
Profil : entrepreneur individuel au régime micro BNC (franchise de TVA), création le 01/01/2027, siège en Bourgogne-Franche-Comté (Franche-Comté), activité : estimation et valorisation forestière, logiciels d'intelligence artificielle pour la filière forêt-bois, formation, conseil numérique. Axe de développement : numérique, IA, innovation. Date du jour : ${today}.

Recherche sur le web les aides, subventions, prêts d'honneur, concours et appels à projets OUVERTS ou À VENIR (12 prochains mois) pertinents pour ce profil : Bpifrance (Bourse French Tech, aides innovation), Région Bourgogne-Franche-Comté et AER BFC, EUIPO SME Fund, INPI, France 2030, ADEME, filière forêt-bois, réseaux Initiative / Réseau Entreprendre, French Tech.

Règles strictes :
- N'utilise et ne cite QUE des sources officielles (sites des organismes publics ou financeurs). Ignore blogs et comparateurs commerciaux.
- Ne devine rien : si une information manque, mets null. Si l'éligibilité d'une entreprise individuelle en micro n'est pas explicite, mets "à confirmer".
- Ne retiens pas une aide dont la date limite est passée.

Réponds UNIQUEMENT par un tableau JSON (sans texte autour, sans balises), 15 éléments maximum, chaque élément :
{"nom":"","organisme":"","type":"subvention|prêt|concours|appel à projets|accompagnement|exonération","axe":"numérique|IA|innovation|forêt-bois|création|propriété intellectuelle|autre","montant":"texte court ou null","deadline":"AAAA-MM-JJ ou null","eligibilite_ei_micro":"oui|non|à confirmer","resume":"2 phrases max","conditions":"principales conditions, 1-2 phrases","depenses_avant_depot_interdites":true|false|null,"lien":"URL officielle de la page de l'aide"}`;

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
export const officiel = u => { const h = host(u); return !!h && OFFICIELS.some(d => h === d || h.endsWith('.' + d)); };

export function extraireJSON(txt) {
  const t = String(txt || '').replace(/```json|```/g, '');
  const a = t.indexOf('['), b = t.lastIndexOf(']');
  if (a < 0 || b <= a) throw new Error('Réponse sans tableau JSON');
  const arr = JSON.parse(t.slice(a, b + 1));
  if (!Array.isArray(arr)) throw new Error('JSON inattendu');
  return arr;
}

async function appelGemini(model, recherche = true) {
  const url = `${API}/models/${model}:generateContent`;
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: PROMPT }] }], ...(recherche ? { tools: [{ google_search: {} }] } : {}), generationConfig: { temperature: 0.2 } }),
    signal: AbortSignal.timeout(180000)
  });
  if (!r.ok) { const e = new Error(`HTTP ${r.status} (${model})`); e.status = r.status; e.body = (await r.text()).slice(0, 300); throw e; }
  const j = await r.json();
  const cand = j.candidates?.[0];
  const texte = (cand?.content?.parts || []).map(p => p.text || '').join('');
  const sources = (cand?.groundingMetadata?.groundingChunks || []).map(c => ({ titre: c.web?.title || '', uri: c.web?.uri || '' }));
  return { texte, sources };
}

export function nettoyer(items, precedent) {
  const vus = new Map((precedent?.aides || []).map(a => [norm(a.nom) + '|' + norm(a.organisme), a]));
  const out = [], rejet = [];
  for (const x of items) {
    if (!x || !x.nom) continue;
    const lien = String(x.lien || '');
    if (!officiel(lien)) { rejet.push(x.nom); continue; }
    if (x.deadline && /^\d{4}-\d{2}-\d{2}$/.test(x.deadline) && x.deadline < today) continue;
    const cle = norm(x.nom) + '|' + norm(x.organisme);
    if (out.some(o => o._cle === cle)) continue;
    const avant = vus.get(cle);
    out.push({
      _cle: cle, nom: String(x.nom).slice(0, 140), organisme: String(x.organisme || '').slice(0, 80), type: x.type || null, axe: x.axe || null,
      montant: x.montant ? String(x.montant).slice(0, 80) : null, deadline: /^\d{4}-\d{2}-\d{2}$/.test(x.deadline || '') ? x.deadline : null,
      eligibilite_ei_micro: ['oui', 'non', 'à confirmer'].includes(x.eligibilite_ei_micro) ? x.eligibilite_ei_micro : 'à confirmer',
      resume: String(x.resume || '').slice(0, 400), conditions: String(x.conditions || '').slice(0, 400),
      depenses_avant_depot_interdites: typeof x.depenses_avant_depot_interdites === 'boolean' ? x.depenses_avant_depot_interdites : null,
      lien, source: host(lien), premiere_detection: avant?.premiere_detection || today, nouveau: !avant
    });
  }
  // On garde aussi les aides encore valides vues les semaines précédentes mais absentes cette fois
  for (const [cle, a] of vus) if (!out.some(o => o._cle === cle) && (!a.deadline || a.deadline >= today)) out.push({ ...a, _cle: cle, nouveau: false });
  out.forEach(o => delete o._cle);
  for (let i = 0; i < out.length; i++) out[i] = corriger(out[i]);
  out.sort((a, b) => (b.nouveau - a.nouveau) || (a.deadline || '9999').localeCompare(b.deadline || '9999'));
  return { aides: out, rejet };
}

async function main() {
  let precedent = null;
  try { precedent = JSON.parse(await readFile(OUT, 'utf8')); } catch {}
  const erreurs = [];
  let res = null, modele = null;
  if (MOCK) { res = { texte: await readFile(new URL('../scripts/mock.txt', import.meta.url), 'utf8'), sources: [] }; modele = 'mock'; }
  else {
    if (!KEY) throw new Error('GEMINI_API_KEY absente : ajoute le secret dans GitHub (Settings > Secrets and variables > Actions).');
    const MODELS = await modelesDisponibles();
    console.log('Modèles candidats :', MODELS.join(', '));
    // 1er passage : avec recherche web Google (résultats frais). 2e passage : sans recherche (si la recherche n'est pas incluse dans le gratuit).
    for (const recherche of [true, false]) {
      for (const m of MODELS) {
        try { res = await appelGemini(m, recherche); modele = m + (recherche ? '' : ' (sans recherche web)'); break; }
        catch (e) {
          erreurs.push(`${e.message}${recherche ? '' : ' sans recherche'}${e.body ? ' — ' + e.body.replace(/\s+/g, ' ').slice(0, 140) : ''}`);
          if (e.status === 429) await new Promise(r => setTimeout(r, 15000));
        }
      }
      if (res) break;
    }
    if (res) erreurs.length = 0; // succès : on n'affiche pas les tentatives intermédiaires
  }
  let aides = precedent?.aides || [], rejet = [];
  if (res) {
    try { const n = nettoyer(extraireJSON(res.texte), precedent); aides = n.aides; rejet = n.rejet; }
    catch (e) { erreurs.push('Analyse : ' + e.message); }
  } else erreurs.push('Aucun modèle Gemini disponible (quota ou indisponibilité) : liste de la semaine précédente conservée.');
  if (!MOCK || process.env.CHECK_LINKS === '1') await verifierLiens(aides);
  else aides.forEach(a => { a.lien_statut = a.lien_statut || 'non vérifié (test)'; });
  const sortie = { maj: new Date().toISOString(), modele, recherche_web: !!(modele && !/sans recherche/.test(modele)), nb_nouveautes: aides.filter(a => a.nouveau).length,
    liens_introuvables: aides.filter(a => a.lien_statut === 'introuvable').length, aides,
    sources_consultees: (res?.sources || []).filter(s => s.uri).slice(0, 30), ecartees_non_officielles: rejet, erreurs };
  await writeFile(OUT, JSON.stringify(sortie, null, 2) + '\n');
  console.log(`Veille OK — ${aides.length} aide(s), ${sortie.nb_nouveautes} nouveauté(s), modèle ${modele || 'aucun'}${erreurs.length ? ' — avertissements : ' + erreurs.join(' | ') : ''}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(e => { console.error('Échec veille :', e.message); process.exit(1); });
