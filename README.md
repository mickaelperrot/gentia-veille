# gentia-veille — Veille hebdomadaire des aides GENTIA SYLVA

Chaque lundi, GitHub lance `scripts/veille.mjs` : Gemini (gratuit) cherche les aides publiques pertinentes
(numérique, IA, innovation, forêt-bois, Bourgogne-Franche-Comté), on ne garde que les liens vers des sites officiels,
et le résultat est publié dans `public/veille.json` (lu directement sur GitHub, sans Netlify). L'appli GENTIA SYLVA Compta (locale) lit ce fichier.

**Aucune donnée comptable, client ou personnelle ne transite ici.** Seule une question générique est envoyée à Gemini.
**La clé Gemini est uniquement dans les secrets GitHub** — jamais dans le code, jamais partagée. Les secrets restent invisibles même si le dépôt est public.

## Mise en place (≈ 10 min)

### 1. Clé Gemini gratuite
1. Va sur https://aistudio.google.com (compte Google perso).
2. « Get API key » → « Create API key » → copie-la (ne la colle nulle part ailleurs qu'à l'étape 3).

### 2. Dépôt GitHub
1. Sur https://github.com/new : nom `gentia-veille`, **Public** (nécessaire pour que l'appli lise le fichier gratuitement ; le dépôt ne contient aucune donnée personnelle ni la clé), sans README → Create.
2. « uploading an existing file » → glisse le contenu de ce dossier (`public`, `scripts`, `netlify.toml`,
   `package.json`, `README.md`) → Commit.
3. Planification : dans le dépôt, **Add file → Create new file**, nom exact `.github/workflows/veille.yml`,
   colle tout le contenu du fichier `A_COLLER_DANS_GITHUB_veille.yml` → Commit.

### 3. Secret GitHub
Dépôt → **Settings → Secrets and variables → Actions → New repository secret**
- Name : `GEMINI_API_KEY` — Secret : ta clé → Add secret.
- (Facultatif) onglet *Variables* : `GEMINI_MODEL` si Google change de nom de modèle.

### 4. Premier lancement
Dépôt → **Actions** → « Veille aides hebdomadaire » → **Run workflow**. Attendre la coche verte (1-2 min).
Si GitHub demande d'activer les Actions, accepte.

### 5. Brancher l'appli
GENTIA SYLVA Compta → **Veille aides → ⚙️ Réglage** → l'adresse est pré-remplie :
`https://raw.githubusercontent.com/mickaelperrot/gentia-veille/main/public/veille.json` → OK → Actualiser.
(Netlify est facultatif : si tu le réactives un jour, il publie aussi une jolie page lisible sur téléphone.)

## Fonctionnement
- Automatique chaque lundi (~6-7h). Relance manuelle : Actions → Run workflow.
- Quota gratuit Gemini : une exécution par semaine reste très en dessous des limites ; en cas de quota dépassé
  ou de modèle indisponible, la liste de la semaine précédente est conservée et l'erreur est affichée dans l'appli.
- L'IA résume et classe ; **elle ne décide jamais de l'éligibilité** : la page officielle fait foi.
- Test hors ligne : `MOCK=1 node scripts/veille.mjs` (utilise `scripts/mock.txt`).
