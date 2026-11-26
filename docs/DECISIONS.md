# Décisions du projet

Ce fichier garde la trace des choix faits avant et pendant la réalisation : ceux tranchés avec
l'auteur lors de la séance de questions (« grill-me »), et ceux pris seul quand le brief était muet
ou incohérent. Les valeurs de paramètres et leurs sources sont dans `src/sim/config.ts`.

## Décisions validées avec l'auteur

| # | Question | Décision |
|---|---|---|
| Q1 | Notation, rendu, équipe | Démo et analyse quantitative comptent autant ; les quatre phases dans l'ordre ; CSV et graphiques dans l'application, pas de chaîne de figures séparée. |
| Q3 | Géométrie | Anneau continu autour d'un terrain de football, tribunes séparées par des allées d'un siège que la vague peut franchir. Distances en « unités siège » (1 rangée = 1 siège). P(N) calculée sur la tribune de 80 rangées du papier et sur notre stade. |
| Q4 | Performance | Pas une contrainte forte : on installe ce qui est utile. Toute valeur de performance annoncée est mesurée (ici : conteneur sans GPU). |
| Q5 | Tempo des applaudissements | Les scripts gardent les valeurs du papier (λ = 1) ; la démo multiplie ω, D et K par un même facteur λ (Kuramoto est invariant par ce changement d'unité de temps). |
| Q6 | Rapport des dispersions | 2,5 (mesure du papier) dans la démo ; `exp:applause` compare 2 (simulation du papier) et 2,5. |
| Q7 | Basculement émergent | Hypothèse H1 (bascule individuelle aléatoire) testée telle quelle ; H2 (imitation de la synchronie perçue) seulement si H1 ne produit pas d'alternances, les deux rapportées. |
| Q8 | Forces sociales | Coursive : Helbing et Molnár 1995 ; vomitoire : Helbing, Farkas et Vicsek 2000. Chacune validée contre son papier. |
| Q9 | Soirée | Arrivée : illustration (remplissage), pas un modèle. Sortie : passage vers la scène du vomitoire, sous-population annoncée comme telle. |
| Q10 | Git et Vercel | Commit et push à chaque phase sur la branche de travail, pull request à la fin ; import du dépôt dans Vercel par l'auteur. |
| Q11 | Choix techniques | Next 16, React 19, three 0.187, React Three Fiber 9, uPlot, Vitest, tsx ; TypeScript 5.9 ; son synthétisé ; identifiants en anglais, commentaires et documentation en français. |
| Q12 | Unité de R | Le papier écrit « R=3 » sans unité. Les deux lectures (3 sièges, ou 3 m = 5 sièges) sont mesurées ; la valeur par défaut est celle qui reproduit vitesse et largeur. Voir plus bas. |
| Q13 | Applaudissements dans un stade | Deux régimes : champ moyen (« salle de concert », papier) par défaut, et couplage local avec délai du son (« stade réel »). |
| Q14 | Vague déclenchée | Succès si le front actif atteint 100 sièges du groupe. Grille N = 1 à 60, c = 0,25 à 0,30, 128 essais par point. Seuls les voisins des actifs sont recalculés. |
| Q15 | Soirée en soutenance | Pilotée au clavier (→, Page suivante) avec un bouton « Commencer » qui débloque le son ; graine fixe ; mode automatique en option. |
| Q16 | Son | Granulaire : plusieurs claquements courts par pas, décalés au hasard ; pas un seul échantillon par pas. |
| Q17 | Export | Next en export statique (`output: "export"`), lançable hors ligne avec `npx serve out`. |
| Q18 | Rendu | Stade d'environ 50 000 places, silhouettes qui lèvent les bras, léger halo (postprocessing). |
| Q19 | Sortie | Géométries des papiers (couloir de 10 m, salle de 15 × 15 m, porte de 1 m), présentées comme « la coursive » et « le vomitoire ». |

## Décisions prises seul (à relire)

1. **Le prototype n'était pas à la racine du dépôt** mais joint au message : copié dans `reference/ola_stade.json`.
2. **Lecture de R retenue : 5 sièges (3 m).** Mesures de `exp:ola` (régime établi, stade, départ dans un seul sens) :
   R = 5 sièges donne 3,14 sièges/pas et une largeur de 14,8 sièges (cible 15) ; R = 3 sièges donne
   environ 2 sièges/pas et 9 sièges de large, et ne peut pas atteindre 15 sièges avec 5 états actifs.
   Sur la tribune du papier, R = 3 sièges rend aussi le départ dans un seul sens instable (la vague
   s'enroule autour des initiateurs et se fragmente).
3. **Pas de temps calibré : dt = 0,157 s**, mesuré sur le stade (et non 0,15 s, point de départ du brief).
4. **Coordonnée le long des rangées uniforme en longueur d'arc** : avec l'angle paramétrique de
   l'ellipse, la vitesse mesurée oscillait de ±17 % entre les virages et les côtés (artefact de mesure).
5. **Masse critique, initiateurs** : les N sièges les plus proches du centre (distance en unités siège,
   égalités départagées par l'indice). Le groupe du papier n'est pas décrit.
6. **Silhouettes** : la hauteur levée suit les 5 états actifs (0,55 ; 0,9 ; 1 ; 0,9 ; 0,55). Rendu seulement.
7. **Polices auto-hébergées** (`@fontsource`) pour que la démo fonctionne hors ligne.
8. **Pas d'ESLint** : TypeScript strict et les tests couvrent l'essentiel ; une dépendance de moins.
9. **Applaudissements, unité de temps** : la simulation tourne toujours dans l'unité du papier ; la démo
   la rejoue λ = 2,2 fois plus vite. λ est lu sur la fig. 2e de Néda et al. (période ≈ 0,45 s avant la
   synchronisation). Lors de la séance de questions, j'avais annoncé 0,3 s : la lecture de la figure donne 0,45 s.
10. **Pas d'intégration des applaudissements** : dt = 0,02 s (Heun), validé par l'écart de q avec dt/2 (< 0,005).
11. **Règles émergentes** : H1 (le brief) ne synchronise pas le stade. La variante retenue, H2, ajoute
    trois ingrédients (imitation du mode des voisins, patience de 14 s, retour au rythme lent quand le bruit
    suffit) ; chacun est justifié par l'étude d'ablation (`docs/RESULTATS.md`). Les valeurs de H2 sont des
    choix du projet, pas des valeurs du papier.
12. **Bascule en mode lent** : seuls les agents en mode rapide peuvent basculer ; un agent lent qui a
    réaccéléré jusqu'au tempo du mode I redevient rapide.
13. **Bruit perçu** : intensité constante par claquement (la formule « I0 = ω/ω » du PDF est illisible),
    claquements par seconde et par spectateur, moyenne glissante de 3 s (temps du papier).
14. **q affiché** : paramètre d'ordre des spectateurs seuls ; l'utilisateur (barre espace) et le meneur
    agissent sur le couplage mais ne comptent pas dans q.
15. **Meneur de tribune (Soirée)** : sur le stade entier, la première synchronie n'a pas le temps de se former
    (fluctuations en 1/√N). Dans la Soirée, un meneur frappe le rythme lent à partir de 6 s avec le poids de
    10 % de la foule, annoncé à l'écran et désactivable (« Sans meneur »). C'est un forçage extérieur, pas une
    émergence.
16. **Coursive** : Δt = 0,5 s (enjambée) au lieu des 2 s du papier, voir `docs/RESULTATS.md`.
17. **Coursive, bords** : comme dans le papier, on entre aux deux bouts à une position latérale tirée au hasard.
    Être repoussé en arrière au-delà d'un bout n'est pas compté comme une sortie.
18. **Indicateur de files** : part des piétons de la même bande latérale (± 0,4 m) qui vont dans le même sens.
    La part des voisins proches suggérée par le brief ne distinguait pas les files à faible densité.
19. **Comptage des files** : profil sur 10 s, bandes de 0,5 m lissées sur 1,5 m, files d'au moins 1 m.
    Ce comptage n'est pas discriminant (il retrouve la loi du papier même sans files) ; il est affiché, mais
    la conclusion repose sur l'indicateur.
20. **Vomitoire** : intégration d'Euler semi-implicite, dt = 0,002 s ; une personne est retirée 1,5 m après
    la porte ; débit mesuré entre la 10e et la (n − 10)e sortie. La salle se vide puis se remplit à nouveau dans
    la démo.
21. **Soirée** : durées en mode automatique 9 s, 34 s, 60 s, 45 s ; graine fixe ; la vague part de la tribune
    d'en face 1,2 s après le début de l'étape, avec 30 initiateurs dans un seul sens ; la sortie montre le
    vomitoire avec 200 personnes pressées (2 m/s). L'arrivée est une animation de remplissage, sans modèle.
22. **Écran d'ouverture** : l'application s'ouvre sur la Soirée, stade vide, caméra qui tourne lentement.
