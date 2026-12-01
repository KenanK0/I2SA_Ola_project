/**
 * Tous les paramètres des modèles, chacun avec sa source.
 *
 * Convention des commentaires :
 *   // source: <papier>, <endroit précis>      valeur lue dans le papier
 *   // choix du projet, à calibrer               valeur décidée ici, à justifier ou mesurer
 *   // reconstruction                            formule absente du papier, reconstruite
 *
 * Le PDF a été lu le 2026-11-26 sur arXiv : Farkas, Helbing, Vicsek 2002, cond-mat/0210073.
 */

// ---------------------------------------------------------------------------
// Géométrie du stade
// ---------------------------------------------------------------------------
export const STADIUM = {
  /** Espacement des sièges le long d'une rangée (m). */
  seatSpacing: 0.6, // source: Farkas et al. 2002, texte p. 1 : 12 m/s pour 20 sièges/s, soit 0,6 m par siège
  /** Distance en plan entre deux rangées (m). */
  rowPitch: 0.8, // choix du projet, à calibrer (profondeur de marche usuelle d'une tribune)
  /** Hauteur gagnée à chaque rangée (m). */
  rowRise: 0.4, // choix du projet, à calibrer
  /** Demi-axes de l'ellipse intérieure (m) : terrain 105 x 68 m plus une bande de 10 m. */
  innerSemiAxisX: 105 / 2 + 10, // choix du projet : terrain FIFA 105 x 68 m, marge de 10 m
  innerSemiAxisY: 68 / 2 + 10, // choix du projet : terrain FIFA 105 x 68 m, marge de 10 m
  /** Nombre de rangées par défaut (réglable dans l'interface). */
  rows: 62, // choix du projet : environ 50 000 places, comme les stades filmés (Farkas 2002 : « above 50.000 people »)
  rowsMin: 6,
  rowsMax: 70,
  /** Nombre de tribunes (secteurs séparés par une allée). */
  sectors: 20, // choix du projet
  /** Largeur d'une allée, en sièges retirés à chaque frontière de tribune. */
  aisleSeats: 1, // choix du projet (Q3 : allées étroites que la vague peut franchir)
} as const;

// ---------------------------------------------------------------------------
// La ola : modèle à n états de Farkas, Helbing, Vicsek (2002)
// ---------------------------------------------------------------------------
export const OLA = {
  /** Nombre d'états actifs (debout), parcourus de façon déterministe. */
  nActive: 5, // source: Farkas et al. 2002, légende fig. 1 : « na=nr=5 »
  /** Nombre d'états réfractaires (assis, pas encore prêt). */
  nRefractory: 5, // source: Farkas et al. 2002, légende fig. 1 : « na=nr=5 »
  /** Seuil moyen d'activation c. */
  c: 0.25, // source: Farkas et al. 2002, légende fig. 1 : « c=0.25 »
  /** Demi-largeur de la distribution uniforme des seuils : c_i dans [c - Δc, c + Δc]. */
  deltaC: 0.05, // source: Farkas et al. 2002, légende fig. 1 : « ∆c=0.05 », « randomly chosen from [c-∆c, c+∆c] »
  /**
   * Rayon d'interaction R, en sièges.
   * Le papier écrit « R=3 » sans unité. Deux lectures sont testées par exp:ola (décision Q12) :
   *   lecture A : R = 3 sièges ; lecture B : R = 3 m = 5 sièges de 0,6 m.
   * Valeur retenue par défaut : voir `radiusReading` ci-dessous et docs/DECISIONS.md.
   */
  radiusSeatsA: 3, // source: Farkas et al. 2002, légende fig. 1 : « R=3 » lu en sièges
  radiusSeatsB: 5, // source: Farkas et al. 2002, légende fig. 1 : « R=3 » lu en mètres, divisé par 0,6 m
  radiusReading: "B" as "A" | "B", // choix du projet, tranché par la mesure (exp:ola, voir docs/RESULTATS.md)
  /** Rapport d'influence entre les deux côtés : les voisins de gauche pèsent w0 fois ceux de droite. */
  w0: 0.5, // source: Farkas et al. 2002, légende fig. 1 : « w0=0.5 », « people on the left ... w0 times as strong as those on the right »
  /**
   * Durée d'un pas de simulation (s). Le papier ne la donne pas.
   * Calibrée pour que la vitesse mesurée vaille 20 sièges/s (exp:ola, section calibrage).
   */
  dt: 0.157, // choix du projet, calibré par exp:ola sur le stade, perception du papier (lecture B : 3,14 sièges/pas ÷ 20 sièges/s, Farkas 2002)
  /** Nombre d'initiateurs proposé par défaut au clic. */
  triggerN: 30, // choix du projet : au-dessus de la masse critique mesurée sur le stade par exp:ola (N50 ≈ 23,5 avec la perception latérale, 9,7 avec celle du papier)
  /** Critère de succès d'une vague (Q14) : distance parcourue par le front, en sièges. */
  successDistance: 100, // choix du projet (Q14) : environ 60 m
  /** Nombre d'essais par point pour P(N, c). */
  trialsPerPoint: 128, // source: Farkas et al. 2002, légende fig. 1c : « each point represents the average of 128 simulations »
  /** Tribune rectangulaire de référence pour P(N, c). */
  paperTribuneRows: 80, // source: Farkas et al. 2002, légende fig. 1b : « a tribune with 80 rows of seats »
  paperTribuneLength: 400, // choix du projet : longueur périodique, bien plus grande que la distance de succès
} as const;

/**
 * Poids d'influence d'un voisin (reconstruction, la formule n'est pas dans le papier).
 * Farkas 2002, légende fig. 1 : « Weights decrease exponentially with distance and change linearly
 * with the cosine of the direction so that people on the left of a person have an influence w0
 * times as strong as those on the right. »
 *
 *   w(d, θ) = exp(-d / R) * ((1 + w0) / 2 + (1 - w0) / 2 * cos θ)
 *
 * θ : angle entre la direction du voisin et le côté amont (d'où vient la vague).
 * cos θ = 1 en amont (poids 1), cos θ = -1 en aval (poids w0).
 * Pour un spectateur face au terrain, la droite est en amont d'une vague qui tourne dans le sens
 * horaire vu de dessus : la reconstruction est cohérente avec le sens horaire observé.
 */
export function olaWeight(d: number, cosTheta: number, R: number, w0: number): number {
  // reconstruction (voir commentaire ci-dessus)
  return Math.exp(-d / R) * ((1 + w0) / 2 + ((1 - w0) / 2) * cosTheta);
}

// ---------------------------------------------------------------------------
// La ola « comme en vrai » : ajouts du projet au modèle du papier
// ---------------------------------------------------------------------------
/**
 * Le papier décrit le départ ainsi : « generated by the simultaneous standing up of not more than a
 * few dozens of people and subsequently expands over the entire tribune acquiring its stable, close
 * to linear shape ». Dans le modèle du papier, un petit groupe donne d'abord un demi-cercle qui
 * grandit (l'« arc » des premières secondes). Les ajouts ci-dessous rendent le départ et la vie de
 * la vague plus proches d'un vrai stade. Chacun est un choix du projet, mesuré par exp:ola
 * (docs/RESULTATS.md) et désactivable dans l'interface.
 */
export const REAL = {
  /**
   * Allongement du voisinage en travers des rangées (perception tournée vers le côté) : on regarde
   * la vague arriver de côté, on voit toute la colonne voisine, pas seulement ses voisins de rangée.
   * Voisinage elliptique de demi-axes R (le long) et kappa·R (en travers).
   */
  perceptionKappa: 2, // choix du projet, à calibrer : exp:ola (front ramené de 45° à environ 20° d'inclinaison après 15 s)
  /** Part des spectateurs qui participent : les autres restent assis (trous dans la vague). */
  participation: 0.95, // choix du projet, à calibrer
  /** Fatigue moyenne ajoutée au seuil à chaque passage (sensibilité individuelle uniforme dans [0,5 ; 1,5]). */
  fatigue: 0.06, // choix du projet, à calibrer : exp:ola, la vague meurt après 3 tours (8 graines sur 8)
  /** Temps de récupération de la fatigue (s). */
  recoverySeconds: 300, // choix du projet, à calibrer
  /** Largeur du bloc de lancement (sièges), sur toute la hauteur de la tribune. */
  blockWidth: 6, // choix du projet : un bloc de tribune entraîné par un meneur
  /** Retard maximal d'un initiateur après le « partez » (pas de simulation). */
  launchStaggerSteps: 2, // choix du projet : tout le bloc ne se lève pas au même instant
  /** Durée du compte à rebours avant le lancement (s, temps réel). */
  countdownSeconds: 3, // choix du projet : « 3, 2, 1 »
  /** Pas de temps pour cette version (s), calibré pour 20 sièges/s au premier tour. */
  dt: 0.138, // choix du projet, calibré par exp:ola (perception kappa = 2, participation 0,95, premier tour : 2,76 sièges/pas ÷ 20 sièges/s, Farkas 2002)
  /** Durée de la montée (s) et instant où l'on commence à se rasseoir, en part de la phase active : rendu seulement. */
  riseSeconds: 0.28, // choix du projet (rendu)
} as const;
