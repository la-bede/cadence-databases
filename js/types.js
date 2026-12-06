// cadence-databases — AGPL-3.0-or-later
// Default tune types (R:) with their default M: and L: headers.
// Type names are never translated.

export const OTHER_TYPE = 'Autre';

export const DEFAULT_TYPES = [
  ['Arin arin', '2/4', '1/8'],
  ['Banako', '6/8', '1/8'],
  ['Biribilketa', '6/8', '1/8'],
  ['Boléro', '3/4', '1/8'],
  ['Bourrée 2 temps', '2/4', '1/8'],
  ['Bourrée 3 temps', '3/4', '1/8'],
  ['Branle', '2/4', '1/8'],
  ['Cercle circassien', '6/8', '1/8'],
  ['Fandango', '3/4', '1/8'],
  ['Gavotte', '2/4', '1/8'],
  ['Jota', '3/4', '1/8'],
  ["Kost ar c'hoat", '2/4', '1/8'],
  ['Marche', '2/4', '1/8'],
  ['Mazurka', '3/4', '1/8'],
  ['Polka', '2/4', '1/8'],
  ['Rigodon', '2/4', '1/8'],
  ['Rondeau', '2/4', '1/8'],
  ['Saut', '2/4', '1/8'],
  ['Sautière', '2/4', '1/8'],
  ['Scottish', '2/4', '1/8'],
  ['Valse', '3/4', '1/8'],
].map(([name, meter, unit]) => ({ name, meter, unit, builtin: true }));

/** "Autre": no default M:/L: — the user enters them manually. */
export const OTHER = { name: OTHER_TYPE, meter: '', unit: '', builtin: true };
