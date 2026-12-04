// Moyens de secours du plan HSE en mètres dans le repère du plan.
export const EXTINGUISHERS = [[0.7, 3.0], [4, 29.4], [12, 1], [12, 29], [24, 1], [24, 29], [28.4, 19.5], [38, 19.5], [43.2, 29.2], [44.5, 1], [49, 29], [39.9, 24.5], [46, 7], [33.5, 4.5]];
export const RIA = [[8.2, 0.6], [27, 29.4], [45.5, 21.0], [19.5, 29.4]];
export const EXITS = [[12, 0], [25, 0], [16, 30], [40.5, 30], [47, 30]];
export const ASSEMBLY_POINTS = [[54.0, 3.0], [44.0, 32.5]];
// Aire de point fixe du moteur : 10 × 10 m à l'extérieur, à l'est du hall (x 50,4 à 60,4 ; y 20 à 30)
export const POINT_FIXE = { x: 50.4, y: 20, L: 10, l: 10 };
// Grandes portes : porte 1 (ouest) de y 9 à 21, porte 2 (est) de y 8 à 20 (alignée sur la baie Z6/Z7)
export const DOORS = { west: 9, east: 8, width: 12 };
