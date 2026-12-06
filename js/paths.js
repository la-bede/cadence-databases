// cadence-databases — AGPL-3.0-or-later
// Base path of the site ("/cadence-databases/"), taken from <base href>.
export const BASE_PATH = new URL(document.baseURI).pathname;
export const url = (path) => BASE_PATH + String(path).replace(/^\//, '');
