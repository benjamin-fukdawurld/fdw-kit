# Cahier des charges : `@fdw-kit/pipeline`

Statut : v1, à valider. L'implémentation est écrite par Ben, puis soumise à audit.

Organisation des packages (décision du 2026-12-13) :

- `@fdw-kit/*` : briques génériques, sans notion de jeu (`pipeline`, `events`…).
- `@fdw-tgk/*` : couche jeu au tour par tour, interface de plus haut niveau au-dessus des briques.
- `@fdw-dnd5/*`, `@fdw-warhammer/*` : jeux de règles.
- Sens des dépendances : jeux de règles → `tgk` → `kit`. `kit` n'importe rien des deux autres scopes.

## 1. Objectif

Fournir un moteur de composition de middlewares **asynchrone**, **générique** (aucune notion de D&D) et **transactionnel**, sur lequel les règles et les effets (sorts, objets, conditions) viennent s'accrocher.

Un pipeline correspond à _une_ action du jeu (attaque, jet de sauvegarde, soin…). Les effets actifs y sont enregistrés comme middlewares, ordonnés par une valeur numérique.

**Hors périmètre** : dés, règles D&D, bus d'événements (`@fdw-kit/events`), interface joueur, persistance.

## 2. Concepts

- **Contexte (`C`)** : l'objet qui traverse le pipeline (attaquant, cible, jet, dégâts…). Il est fourni par l'appelant.
- **Middleware** : fonction `(ctx, next) => Promise<void>`. Elle lit le contexte, le modifie via `ctx.update`, puis appelle `next()` pour passer la main, ou non pour interrompre la suite.
- **Enregistrement** : `order` (numérique, façon z-index), `source` (ce qui a posé le middleware), `label` optionnel.
- **Brouillon et journal** : les modifications se font sur un brouillon ; chaque `update` ajoute une entrée au journal (patches, label, source, order).
- **Résultat** : le pipeline ne modifie jamais le contexte d'entrée. Il renvoie le nouveau contexte et le journal ; l'appelant décide de l'adopter.

## 3. API publique (à affiner par l'implémentation)

```ts
type Next = () => Promise<void>;
type Middleware<C> = (ctx: PipelineCtx<C>, next: Next) => Promise<void>;

interface Registration {
  order: number; // plus petit = exécuté en premier
  source?: unknown; // identité de l'effet qui a posé le middleware
  label?: string; // lisible humain, pour le journal et les erreurs
}

interface PipelineCtx<C> {
  readonly value: Readonly<C>; // état courant (lecture seule)
  update(label: string, fn: (draft: C) => void): void;
}

interface RunResult<C> {
  value: C; // nouveau contexte validé
  journal: readonly JournalEntry[];
}

interface Pipeline<C> {
  use(mw: Middleware<C>, reg: Registration): () => void; // renvoie la désinscription
  removeBySource(source: unknown): number; // renvoie le nombre retiré
  run(
    initial: C,
    opts?: { invariants?: Invariant<C>[] },
  ): Promise<RunResult<C>>;
}
```

## 4. Exigences fonctionnelles

**Ordre et exécution**

- F1. Les middlewares s'exécutent par `order` croissant.
- F2. À `order` égal, l'ordre d'enregistrement fait foi (tri stable, déterministe).
- F3. Un middleware qui n'appelle pas `next()` interrompt la suite ; les middlewares restants ne s'exécutent pas.
- F4. Appeler `next()` deux fois dans le même middleware est une erreur de programmation (exception typée).
- F5. `run` ne se résout qu'une fois toute la chaîne terminée. Une promesse `next()` non attendue ne doit jamais produire de rejet silencieux.
- F6. La liste des middlewares est figée au début de `run` (snapshot). Un `use` ou une désinscription pendant l'exécution n'affecte que les `run` suivants.
- F7. `removeBySource` retire tous les middlewares posés par une source ; la désinscription individuelle est idempotente.
- F8. Un `run` peut être appelé depuis un middleware (pipeline imbriqué, voir question Q1).

**Contexte et journal**

- F9. Le contexte d'entrée n'est jamais muté. Le résultat est un nouvel objet.
- F10. Toute modification passe par `ctx.update(label, fn)`, qui opère sur un brouillon.
- F11. Chaque `update` produit une entrée de journal : patches, label, source et order du middleware appelant.
- F12. Le journal permet de rejouer les modifications sur le contexte d'entrée et d'obtenir le même résultat.
- F13. Le brouillon n'est validé qu'au succès complet du pipeline (transaction).

**Erreurs (« crash on fail »)**

- F14. Toute exception d'un middleware interrompt le pipeline et rejette `run` avec une `PipelineError` typée. Elle contient : cause d'origine, label, source et order du middleware fautif, et le journal partiel.
- F15. Après une erreur, aucune modification n'est visible : le brouillon est jeté et le contexte d'entrée est intact.
- F16. Aucune récupération implicite. Un helper explicite `recover(fn, handler)` est fourni, à utiliser volontairement dans un middleware.
- F17. Les invariants (`(value: C) => string | null`, renvoyant un message en cas de violation) sont vérifiés **au moment du commit**. Une violation lève une `InvariantViolationError` et rien n'est validé.

## 4 bis. Usages hors jeu (indicatif)

Le package ne contient aucune notion de jeu : sa valeur est un calcul **explicable et atomique** (un résultat, un journal qui dit pourquoi, rien d'appliqué en cas d'échec). Usages envisagés, sans impact sur la v1 :

- Édition CAD : une feature qui s'applique est une transaction ; annuler/rétablir vient du journal.
- Assistant IA ou agent : une action proposée est jouée sur un brouillon, le journal est validé avant adoption.
- Configurateur de produit : effets d'options posés par `source`, retirés par `removeBySource`.
- Calculs métier ordonnés (prix, taxes, remises), évaluation de permissions, migrations de données tout-ou-rien.

Limite : une chaîne linéaire ne remplace pas un graphe de dépendances (régénération CAD) ni un graphe de signaux.

## 5. Exigences non fonctionnelles

- N1. TypeScript strict, aucun `any` dans l'API publique.
- N2. Aucune dépendance externe dans l'API ; Immer (ou équivalent) reste un détail interne remplaçable.
- N3. Aucun état global : plusieurs pipelines indépendants coexistent.
- N4. Aucune dépendance vers un autre package `@fdw-*`, sauf `core` si nécessaire. En particulier, rien d'importé de `@fdw-tgk`, `@fdw-dnd5` ou `@fdw-warhammer`.
- N5. Ni date ni aléatoire interne : comportement 100 % déterministe.
- N6. Couverture de tests élevée sur les chemins d'erreur, pas seulement sur le cas nominal.

## 6. Tests d'acceptation (minimum)

1. Ordre : trois middlewares, `order` mélangés, exécutés dans le bon ordre ; égalité résolue par l'ordre d'enregistrement.
2. Interruption : un middleware sans `next()` empêche la suite.
3. `next()` appelé deux fois : exception typée.
4. Atomicité : un middleware tardif lève une exception ; le contexte d'entrée est inchangé et la `PipelineError` identifie le bon middleware.
5. Journal : rejouer les patches sur l'entrée redonne exactement la sortie.
6. Snapshot : un `use` effectué pendant un `run` n'affecte pas ce `run`.
7. `removeBySource` : retire plusieurs middlewares, ne touche pas les autres.
8. Invariant violé au commit : rien n'est validé.
9. Asynchronisme : un middleware qui attend une promesse retardée est bien attendu.
10. Propriété (fast-check) : pour des listes aléatoires de middlewares, l'exécution suit toujours l'ordre trié stable.

## 7. Questions ouvertes (à trancher avant ou pendant l'implémentation)

- **Q1. Pipelines imbriqués** : un `run` interne dans un middleware (ex. un jet de sauvegarde au milieu d'une attaque) doit-il partager le brouillon du parent, avec ses patches fusionnés dans le journal parent (atomique), ou être indépendant ? Recommandation : partagé et atomique.
- **Q2. Annulation** : faut-il un `AbortSignal` (ex. le joueur ferme la partie pendant qu'une réaction est attendue, ou, hors jeu, un nouveau changement pendant une régénération CAD) ? Recommandation : oui, simple signal transmis dans le contexte du pipeline.
- **Q3. Constantes d'ordre** : fournir un helper `defineOrders({...})` dans le package, ou laisser chaque pipeline définir ses constantes ? Recommandation : un helper très fin, juste pour le typage.
- **Q4. Immer** : le contexte peut contenir des instances de classes ; Immer les ignore par défaut. Imposer des contextes en objets simples ? Recommandation : oui, cohérent aussi avec les usages hors jeu où seuls des identifiants circulent entre threads.

## 8. Livrables attendus pour l'audit

Code source du package, tests, un README d'une page (concepts, exemple minimal avec Shield), et la liste des décisions prises sur Q1 à Q4.
