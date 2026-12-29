# `@fdw-kit/events`

Statut : v1, implémentée ; décisions ci-dessous à valider. Repris de `objective.md` (fdw-dnd5) le 29 décembre 2026.

Les événements servent à chaîner des pipelines **indépendants** (chacun avec son contexte et son commit) et à notifier l'extérieur (interface, game over).

- Un événement ne part qu'après le commit du pipeline qui l'émet.
- Les listeners sont attendus un par un, dans l'ordre d'abonnement, pour que tout soit traité avant le tour suivant.
- Une exception dans un listener fait planter la chaîne, sans annuler ce qui est déjà validé.
- La table d'événements est typée par jeu. Les noms sont préfixés par domaine, sans préfixe de jeu.
- Les données sont des objets simples.
- Les boucles sont bloquées par une profondeur maximale par bus (50 par défaut).
- La profondeur est suivie par un jeton explicite passé au listener, car le kernel doit tourner sous Node et dans le navigateur.

## L'API

La référence est générée depuis [types.ts](../../packages/events/src/lib/types.ts). En résumé :

```ts
class EventBus<M> implements Emitter<M> {
  constructor(options?: { maxDepth?: number });
  on(name, listener): () => void; // renvoie la désinscription
  emit(name, data): Promise<void>;
  emitAll(events: readonly EventOf<M>[]): Promise<void>;
}

type Listener = (data, token: EventToken<M>) => void | Promise<void>;

interface EventToken<M> extends Emitter<M> {
  readonly chain: readonly string[];
}
```

## Décisions (29 décembre 2026)

- **Le jeton** est lui-même un émetteur : un listener émet avec `token.emit`, et la profondeur est la longueur de `token.chain`, les noms des événements qui ont mené là. Une fonction qui reçoit un `Emitter` s'appelle donc depuis le bus comme depuis un listener.
- **Limite du jeton** : `bus.emit` appelé dans un listener ouvre une nouvelle chaîne, à la profondeur zéro. Rien ne le distingue d'une émission extérieure ; une boucle écrite ainsi n'est pas bloquée.
- **Après le commit** : `events` ne connaît pas `pipeline`. Un middleware enregistre ses événements dans la valeur (`EventOf<M>[]`), et l'appelant les émet par `emitAll` une fois le résultat adopté. Un refus, une erreur ou un `recover` les annule donc avec le reste.
- **Une émission à la fois** par jeton : une seconde, avant la fin de la première, est une erreur. Les mettre en file pourrait bloquer pour toujours un listener qui attend sa propre émission.
- **Émission non attendue** : la chaîne l'attend quand même avant le listener suivant. Un jeton utilisé après la fin de son listener est refusé.
- **Erreurs** : `emit` rejette avec une `EventError` (`chain`, `cause`), ou une `EventDepthError` pour la profondeur. La première erreur l'emporte ; l'attraper dans un listener ne récupère rien.
- **Données** : copiées et gelées à l'émission, objets simples et tableaux seulement. La copie est réécrite ici, plus courte, plutôt que de dépendre de `pipeline` et d'Immer.
- **Abonnements** : la liste des listeners est figée au début de chaque événement.
