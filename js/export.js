// cadence-databases — AGPL-3.0-or-later
// The recognition index for the Cadence app, and the identifier it is published under.

import * as model from './model.js';
import { recognitionBody } from './abc.js';

const SITE = 'https://la-bede.github.io/cadence-databases/';

/**
 * An identifier Cadence accepts for an index (docs/recognition-index-format.md of Cadence): letters, digits,
 * « . - _ », starting with a letter or a digit, 40 characters at most, none of those Cadence keeps.
 */
export function validIndexId(id) {
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/.test(id) && !['card', 'set', 'thesession'].includes(id);
}

/**
 * Recognition index for the Cadence app
 * (github.com/Batpapa/Cadence/blob/main/docs/recognition-index-format.md).
 * `id` and the tune and setting ids are stored by Cadence's analyses: they must never change.
 * `site`: where the tune links point (the widget on the home page passes the current address).
 */
export function cadenceIndex(site = SITE) {
  // id and name: those of the base (Préférences). Cadence stores the id in its analyses: it must not change once used.
  const out = { id: model.S.meta?.index_id || 'cadence-databases', name: model.S.meta?.base_name || 'cadence-databases', tuneUrl: `${site}tunes/{tune}`, settingUrl: `${site}tunes/{tune}#setting{setting}`, settings: {}, aliases: {} };
  for (const tu of model.activeTunes().sort((a, b) => a.tune_id - b.tune_id)) {
    out.aliases[tu.tune_id] = [tu.name, ...tu.aliases.map((a) => a.alias)];
    for (const s of model.settingsOf(tu.tune_id)) {
      out.settings[s.setting_id] = { tune_id: String(tu.tune_id), meter: s.meter, unit: s.unit, mode: s.mode, dance: tu.type, abc: recognitionBody(s.body) };
    }
  }
  return out;
}
