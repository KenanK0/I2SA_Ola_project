/**
 * Tous les paramètres des modèles, chacun avec sa source.
 *
 * Convention des commentaires :
 *   // source: <papier>, <endroit précis>      valeur lue dans le papier
 *   // choix du projet, à calibrer               valeur décidée ici, à justifier ou mesurer
 *   // reconstruction                            formule absente du papier, reconstruite
 *
 * Les PDF ont été lus le 2026-11-26 sur arXiv :
 *   Farkas, Helbing, Vicsek 2002 : cond-mat/0210073
 *   Néda et al. 2000 (Phys. Rev. E) : cond-mat/0006423 ; Nature : cond-mat/0003001
 *   Helbing, Farkas, Vicsek 2000 : cond-mat/0009448
 *   Helbing, Molnár 1995 : cond-mat/9805244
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
  dt: 0.157, // choix du projet, calibré par exp:ola sur le stade en régime établi (lecture B : 3,14 sièges/pas ÷ 20 sièges/s, Farkas 2002)
  /** Nombre d'initiateurs proposé par défaut au clic. */
  triggerN: 30, // choix du projet : environ 3 fois la masse critique mesurée sur le stade par exp:ola (N50 ≈ 10)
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
// Les applaudissements : modèle de Kuramoto (Néda, Ravasz, Vicsek, Brechet, Barabási 2000)
// ---------------------------------------------------------------------------
export const APPLAUSE = {
  /** Taille de la population dans la simulation du papier (pour les comparaisons). */
  paperN: 70, // source: Néda et al. 2000 PRE, section V et légende fig. 6 : « N = 70 rotators »
  /** Pulsation propre moyenne en mode I (rad/s). */
  omegaMean: 2 * Math.PI, // source: Néda et al. 2000 PRE, légende fig. 6 : « ω = 2πs−1 »
  /** Dispersion (écart-type) des pulsations propres en mode I (rad/s). */
  dispersion: (2 * Math.PI) / 6.9, // source: Néda et al. 2000 PRE, légende fig. 6 : « D = 2π/6.9s−1 » (≈ 0,91)
  /** Couplage K (s⁻¹). */
  K: 0.8, // source: Néda et al. 2000 PRE, légende fig. 6 : « K = 0.8s−1 »
  /** Rapport des périodes mode II / mode I. */
  periodRatio: 2, // source: Néda et al. 2000 PRE, section IV.B (« approximatively two times ») et fig. 4 (pic vers 2)
  /** Rapport des dispersions D_I / D_II utilisé dans la démo (décision Q6). */
  dispersionRatio: 2.5, // source: Néda et al. 2000 PRE, éq. (6) : « D_I / D_II ≈ 2.5 » (mesure sur 73 élèves)
  /** Rapport des dispersions dans la simulation du papier : doubler chaque période divise D par 2. */
  dispersionRatioPaperSim: 2, // source: Néda et al. 2000 PRE, section V : « we double the natural oscillation period of each oscillators »
  /** Protocole imposé du papier. */
  protocol: {
    doubleAt: 21, // source: Néda et al. 2000 PRE, section V : « at t1 = 21s time moment we double the natural oscillation period »
    rampFrom: 35, // source: Néda et al. 2000 PRE, section V : « Beginning with t2 = 35s we begin to linearly increase »
    rampTo: 65, // choix du projet : fin de l'axe de la fig. 6 (65 s), la durée de la rampe n'est pas donnée
    duration: 70, // choix du projet : couvre l'axe de la fig. 6 (15 à 65 s)
  },
  /** Fenêtre de la moyenne glissante du bruit perçu (s). */
  noiseWindow: 3, // source: Néda et al. 2000 PRE, section IV.A.1 : « averaging the signal on a time interval of approximately 3s »
  /** Durée d'un claquement dans le signal de bruit (s). */
  clapDuration: 0.01, // source: Néda et al. 2000 PRE, légende fig. 6 : « τ = 0.01s duration »
  /** Intensité d'un claquement (la formule « I0 = ω/ω » du PDF est illisible). */
  clapIntensity: 1, // choix du projet : intensité constante par claquement (formule du papier illisible)
  /** Pas d'intégration (s), dans l'unité de temps du papier. */
  dt: 0.02, // choix du projet, validé : q(t) identique à 0,005 près avec 0,01 et 0,005 (tests/applause.test.ts, exp:applause)
  /**
   * Facteur d'échelle de temps de la démo (décision Q5). La simulation tourne toujours dans l'unité de
   * temps du papier ; la démo la rejoue λ fois plus vite (multiplier ω, D, K et diviser tous les temps
   * par λ ne change pas la dynamique). λ ramène la période du mode I à celle mesurée dans une salle
   * (fig. 2e : période ≈ 0,45 s avant la synchronisation, contre 1 s dans la simulation du papier).
   */
  timeScale: 2.2, // choix du projet, lu sur Néda et al. 2000 PRE fig. 2e (période ≈ 0,45 s), approximatif
  /** Poids de l'utilisateur (barre espace), en fraction de la population. */
  userWeight: 0.1, // choix du projet, réglable
  /**
   * Règles émergentes (décision Q7), hypothèses du projet, temps dans l'unité du papier.
   * `emergent` : hypothèse H1 telle que décrite dans le brief. `emergentH2` : variante retenue pour
   * la démo, après l'étude d'ablation de exp:applause (docs/RESULTATS.md).
   */
  emergent: {
    /** H1 : probabilité par seconde qu'un agent passe en mode lent. */
    switchRate: 0.05, // choix du projet, à calibrer (hypothèse H1)
    /** H2 (secours) : surcroît de probabilité par seconde, proportionnel au signal imité. */
    imitationGain: 0, // choix du projet : 0 = H1 seule ; > 0 = H2 (voir docs/RESULTATS.md)
    /** Signal imité par H2 : synchronie perçue q (H2a) ou part des voisins en mode lent (H2b). */
    imitationOf: "mode" as "synchronie" | "mode", // choix du projet (voir docs/RESULTATS.md)
    /** H2 : un agent lent satisfait revient vers son rythme lent (sinon il garde son tempo). */
    relaxWhenSatisfied: false, // choix du projet (H1 : false)
    /** H2 : temps passé en mode lent avant de réagir au bruit (s). */
    patience: 0, // choix du projet (H1 : 0) ; H2 : 14 s, durée du plateau du protocole (Néda 2000, 21 à 35 s)
    /** Temps pour revenir du mode lent au mode rapide en accélérant (s). */
    accelTime: 30, // choix du projet, inspiré de la rampe de la fig. 6 (35 à 65 s)
    /** Envie initiale, en fraction du bruit du mode I : tirée uniformément dans [lo, hi]. */
    desireLo: 0.9, // choix du projet, à calibrer
    desireHi: 1.1, // choix du projet, à calibrer
    /** Temps caractéristique de décroissance de l'envie (s). */
    desireDecay: 90, // choix du projet, à calibrer
    /** En dessous de cette envie (fraction du bruit du mode I), l'agent arrête d'applaudir. */
    stopBelow: 0.35, // choix du projet, à calibrer
  },
  emergentH2: {
    switchRate: 0.02, // choix du projet, à calibrer (exp:applause, étude d'ablation)
    imitationGain: 2, // choix du projet, à calibrer (exp:applause, étude d'ablation)
    imitationOf: "mode" as "synchronie" | "mode", // choix du projet : la synchronie perçue ne déclenche pas de cascade (exp:applause)
    relaxWhenSatisfied: true, // choix du projet (exp:applause, étude d'ablation)
    patience: 14, // choix du projet : durée du plateau du protocole, Néda et al. 2000 PRE section V (35 s − 21 s)
    accelTime: 30, // choix du projet, inspiré de la rampe de la fig. 6 (35 à 65 s)
    desireLo: 0.9, // choix du projet, à calibrer
    desireHi: 1.1, // choix du projet, à calibrer
    desireDecay: 120, // choix du projet, à calibrer
    stopBelow: 0.35, // choix du projet, à calibrer
  },
  /** Régime local avec délai du son (décision Q13). */
  local: {
    sectors: 64, // choix du projet
    soundSpeed: 343, // source: vitesse du son dans l'air à 20 °C (valeur physique usuelle)
    /** Atténuation avec la distance : poids 1 / (1 + (d / d0)²). */
    attenuationDistance: 15, // choix du projet, à calibrer
  },
} as const;

// ---------------------------------------------------------------------------
// La sortie : modèles de forces sociales
// ---------------------------------------------------------------------------
export const CROWD = {
  /** Vomitoire : Helbing, Farkas, Vicsek 2000 (cond-mat/0009448), éq. (1) à (3). */
  door: {
    mass: 80, // source: Helbing et al. 2000, p. 4 : « mi = 80 kg »
    tau: 0.5, // source: Helbing et al. 2000, p. 4 : « τi = 0.5 s »
    A: 2000, // source: Helbing et al. 2000, p. 4 : « Ai = 2·10^3 N »
    B: 0.08, // source: Helbing et al. 2000, p. 4 : « Bi = 0.08 m »
    k: 1.2e5, // source: Helbing et al. 2000, p. 4 : « k = 1.2·10^5 kg s−2 »
    kappa: 2.4e5, // source: Helbing et al. 2000, p. 4 : « κ = 2.4·10^5 kg m−1 s−1 »
    radiusMin: 0.25, // source: Helbing et al. 2000, p. 4 : diamètres 2ri uniformes dans [0.5 m, 0.7 m]
    radiusMax: 0.35, // source: idem
    roomSize: 15, // source: Helbing et al. 2000, légende fig. 1 : « room of size 15 m × 15 m »
    doorWidth: 1, // source: Helbing et al. 2000, légende fig. 1 : « 1 m wide exit »
    count: 200, // source: Helbing et al. 2000, fig. 1c : « Leaving Time for 200 People »
    desiredSpeed: 0.8, // source: Helbing et al. 2000, p. 4 : flux de 0,73 pers./s « under conditions with vi0 ≈ 0.8 m/s »
    referenceFlow: 0.73, // source: Helbing et al. 2000, p. 4 : « 0.73 persons per second for an effectively 1 meter wide door »
    cutoff: 1.0, // choix du projet : au-delà de 1 m de séparation, A·exp(-d/B) < 10⁻² N
    dt: 0.002, // choix du projet, à valider par le test de stabilité
    wallThickness: 0.3, // choix du projet (rendu et géométrie)
  },
  /** Coursive : Helbing, Molnár 1995 (cond-mat/9805244), éq. (2) à (6). */
  corridor: {
    v0Mean: 1.34, // source: Helbing & Molnár 1995, section IV, p. 7 : « mean ⟨v0⟩ = 1.34 m s−1 »
    v0Sd: 0.26, // source: Helbing & Molnár 1995, section IV, p. 7 : « standard deviation θ = 0.26 m s−1 »
    vMaxFactor: 1.3, // source: Helbing & Molnár 1995, section IV, p. 7 : « vαmax = 1.3 vα0 »
    tau: 0.5, // source: Helbing & Molnár 1995, section IV, p. 8 : « τα = 0.5s »
    V0: 2.1, // source: Helbing & Molnár 1995, section IV, p. 8 : « V0αβ = 2.1 m² s−2 »
    sigma: 0.3, // source: Helbing & Molnár 1995, section IV, p. 8 : « σ = 0.3m »
    U0: 10, // source: Helbing & Molnár 1995, section IV, p. 8 : « U0αB = 10 m² s−2 »
    R: 0.2, // source: Helbing & Molnár 1995, section IV, p. 8 : « R = 0.2m »
    /**
     * Δt de l'ellipse (portée du pas s_β = v_β Δt). Le papier écrit « ∆t = 2s » (p. 8) mais décrit
     * aussi s_β comme « of the order of the step width » (p. 5) : 2 s donnent 2,7 m, pas une enjambée.
     * Avec 2 s, aucune file ne se forme dans notre simulation (exp:crowd) ; avec 0,5 s (s ≈ 0,67 m,
     * une enjambée), les files apparaissent. Valeur retenue : 0,5 s, écart documenté.
     */
    stepTime: 0.5, // choix du projet : enjambée (Helbing & Molnár 1995, p. 5) ; le papier donne 2 s (p. 8), voir docs/RESULTATS.md
    stepTimePaper: 2, // source: Helbing & Molnár 1995, section IV, p. 8 : « For ∆t in formula (4) we took ∆t = 2s »
    sightAngle: 200, // source: Helbing & Molnár 1995, section IV, p. 8 : « 2ϕ = 200° »
    outOfSight: 0.5, // source: Helbing & Molnár 1995, section IV, p. 8 : « an influence of c = 0.5 »
    width: 10, // source: Helbing & Molnár 1995, légende fig. 2 : « walkway that is 10m wide »
    length: 50, // source: Helbing & Molnár 1995, légende fig. 2 : « and 50m long »
    density: 0.3, // source: Helbing & Molnár 1995, fig. 3 : « pedestrian density of 0.3m−2 »
    lanesSlope: 0.36, // source: Helbing & Molnár 1995, légende fig. 3 : « N(W) = 0.36m−1 W + 0.59 »
    lanesIntercept: 0.59, // source: idem
    cutoff: 4, // choix du projet : au-delà de 4 m, V0·exp(-b/σ) < 10⁻⁵ m²/s²
    dt: 0.02, // choix du projet, à valider par le test de stabilité
    laneBand: 0.4, // choix du projet : demi-largeur de la bande latérale de l'indicateur de files (m)
  },
} as const;
