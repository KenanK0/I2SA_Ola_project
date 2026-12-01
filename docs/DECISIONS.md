# Décisions du projet

Ce fichier garde la trace des choix faits avant et pendant la réalisation : ceux tranchés avec
l'auteur, et ceux pris seul quand le brief était muet. Les valeurs de paramètres et leurs sources
sont dans `src/sim/config.ts`, les mesures dans `docs/RESULTATS.md`.

## Décisions validées avec l'auteur

### Deuxième version (ola seule)

| Question | Décision |
|---|---|
| Périmètre | On ne garde que la ola. Les applaudissements, la sortie et le mode Soirée sont retirés du code et de la documentation (ils restent dans l'historique git). |
| Réalisme | Un seul mode. Le rendu visuel réaliste compte d'abord, en gardant des agents individuels dont la vague émerge. |
| Départ en arc | Corrigé par deux ajouts au modèle, tous deux mesurés : le lancement par un bloc de tribune sur toute sa hauteur, et la perception tournée vers la vague qui arrive (voisinage allongé en travers des rangées). |
| Perception du papier | Gardée en interrupteur (« Ce que chacun regarde : ses voisins proches »), pour comparer les deux départs. |
| Style | Stylisé amélioré, pas photoréaliste : silhouettes géométriques, mais mouvement continu, tenues variées, projecteurs. |
| Caméras | Deux vues : la vue d'ensemble actuelle (par défaut) et une vue « dans la tribune », à hauteur d'yeux. |

### Première version (toujours valables pour la ola)

| # | Question | Décision |
|---|---|---|
| Q1 | Notation | Démo et analyse quantitative comptent autant ; mesures et graphiques dans l'application. |
| Q3 | Géométrie | Anneau continu autour d'un terrain de football, tribunes séparées par des allées d'un siège que la vague peut franchir. Distances en « unités siège ». P(N) calculée sur la tribune de 80 rangées du papier et sur notre stade. |
| Q4 | Performance | Pas une contrainte forte. Toute valeur de performance annoncée est mesurée. |
| Q11 | Choix techniques | Next 16, React 19, three 0.187, React Three Fiber 9, uPlot, Vitest, tsx ; TypeScript 5.9 ; identifiants en anglais, commentaires et documentation en français. |
| Q12 | Unité de R | Le papier écrit « R=3 » sans unité. Les deux lectures sont mesurées ; 3 m = 5 sièges reproduit vitesse et largeur. |
| Q14 | Vague déclenchée | Succès si le front actif atteint 100 sièges du groupe. Grille N = 1 à 60, c = 0,25 à 0,30, 128 essais par point. |
| Q17 | Export | Next en export statique (`output: "export"`), lançable hors ligne avec `npx serve out`. |
| Q18 | Rendu | Stade d'environ 50 000 places, silhouettes qui se lèvent et lèvent les bras. |

## Décisions prises seul (à relire)

### Modèle

1. **Lecture de R retenue : 5 sièges (3 m).** R = 3 sièges ne peut pas donner 15 sièges de large avec
   5 états actifs (voir `docs/RESULTATS.md`).
2. **Coordonnée le long des rangées uniforme en longueur d'arc** : avec l'angle paramétrique de l'ellipse,
   la vitesse mesurée oscillait de ±17 % entre les virages et les côtés (artefact de mesure).
3. **Perception tournée vers la vague : κ = 2.** Le voisinage devient une ellipse de demi-axes R le long des
   rangées et 2R en travers. Mesures exploratoires (une graine) : avec κ = 3, un groupe de 30 personnes ne
   lance plus la vague et le voisinage compte 10 millions de liens (7 millions avec κ = 2) ; κ = 1,5 redresse
   moins le front dans les virages. Le poids garde la forme du papier (décroissance
   exponentielle, anisotropie w0).
4. **Lancement en bloc** : 6 sièges de large sur toute la hauteur de la tribune, précédé d'un compte à rebours
   de 3 s. Les initiateurs se lèvent avec un retard individuel de 0 à 2 pas. Les sièges juste derrière le bloc
   (sur la profondeur R) sont mis en réfractaire : la vague part dans un seul sens, comme quand un meneur
   l'annonce.
5. **Participation : 95 %.** Les 5 % restants ne se lèvent jamais mais comptent dans le dénominateur de S_i de
   leurs voisins (on les voit assis). Aucune donnée dans le papier : valeur à relire.
6. **Fatigue** : chaque passage ajoute f_i au seuil, avec f_i uniforme dans [0,03 ; 0,09] (moyenne 0,06) ;
   ce surplus s'efface en 5 minutes (décroissance exponentielle). Calibrée pour que la vague meure après quelques
   tours (mesure : 3 tours pour 8 graines sur 8). Avec une récupération plus rapide (2 minutes), la vague ne meurt pas : elle ralentit et
   s'amincit jusqu'à un équilibre où chacun récupère entre deux passages.
7. **Pas de temps de la version réaliste : dt = 0,138 s**, calibré pour 20 sièges/s au premier tour. La
   perception du papier garde dt = 0,157 s.
8. **Masse critique, initiateurs** : les N sièges les plus proches du centre. Le groupe du papier n'est pas
   décrit.

### Rendu et interface

9. **Pose continue** : le modèle avance par pas de 0,14 s, mais chaque spectateur garde l'instant de son
   activation, décalé d'un temps de réaction tiré une fois (moins d'un pas). Sa pose est une fonction douce du
   temps écoulé : se lever en 0,28 s, bras en l'air, se rasseoir à la fin de la phase active. Un quart des
   spectateurs ne se lève qu'à moitié. Tout cela est du rendu : le modèle n'en dépend pas.
10. **Tenues** : couleurs sobres sur les côtés, deux virages de supporters aux couleurs de leur équipe. La vague
    se lit au mouvement, avec une teinte ambrée légère ; l'interrupteur « Les états du modèle » redonne les
    couleurs repos, debout, réfractaire.
11. **Vue dans la tribune** : place par défaut un quart de tour après le lancement, rangée 18 ; on regarde le
    terrain, tête tournée vers l'amont. La caméra monte quand le spectateur se lève.
12. **Polices auto-hébergées** (`@fontsource`) pour que la démo fonctionne hors ligne.
13. **Pas d'ESLint** : TypeScript strict et les tests couvrent l'essentiel.
14. **Calcul des voisinages au chargement** (environ 7 millions de liens avec κ = 2) : il bloque le navigateur
    quelques secondes. Un écran « Placement des 49 331 spectateurs » l'annonce, au chargement et quand on
    change de perception.
