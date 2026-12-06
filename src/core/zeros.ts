/* The heights of the first zeros of the Riemann zeta function (the points ½ + i·height where it is
   0): all 29 that are under 99, the largest number a list row takes, each to the 2 decimals a row
   shows. They are the frequencies of "Riemann's harmonics": waves with these numbers, all starting
   together, line up again where e^t is a prime (presets-zeros.test.ts proves it for the scenes that
   use them). */
export const ZETA_ZEROS: readonly number[] = [
  14.13, 21.02, 25.01, 30.42, 32.94, 37.59, 40.92, 43.33, 48.01, 49.77,
  52.97, 56.45, 59.35, 60.83, 65.11, 67.08, 69.55, 72.07, 75.7, 77.14,
  79.34, 82.91, 84.74, 87.43, 88.81, 92.49, 94.65, 95.87, 98.83,
];
