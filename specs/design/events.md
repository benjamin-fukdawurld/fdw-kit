# `@fdw-kit/events`

Statut : à implémenter. Repris de `objective.md` (fdw-dnd5) le 29 décembre 2026.

Les événements servent à chaîner des pipelines **indépendants** (chacun avec son contexte et son commit) et à notifier l'extérieur (interface, game over).

- Un événement ne part qu'après le commit du pipeline qui l'émet.
- Les listeners sont attendus un par un, dans l'ordre d'abonnement, pour que tout soit traité avant le tour suivant.
- Une exception dans un listener fait planter la chaîne, sans annuler ce qui est déjà validé.
- La table d'événements est typée par jeu. Les noms sont préfixés par domaine, sans préfixe de jeu.
- Les données sont des objets simples.
- Les boucles sont bloquées par une profondeur maximale par bus (50 par défaut).
- La profondeur est suivie par un jeton explicite passé au listener, car le kernel doit tourner sous Node et dans le navigateur.

## À trancher

- La forme exacte du jeton de profondeur, à l'implémentation.
