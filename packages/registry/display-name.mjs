// Display-only: a pack name that ends with a pre-release version ("... 素材包 1.2.0-candidate.4") is shown without it. The version is shown on its own where it matters; the manifest, the package files and every hash are untouched
// (the display name inside some sales packs carries a candidate number that does not even match the package version).
const TRAILING=/\s+\d+\.\d+\.\d+-(?:candidate|rc|alpha|beta|preview|stage)[A-Za-z0-9.]*$/i;
export const publicDisplayName=name=>typeof name==='string'?(name.replace(TRAILING,'').trim()||name):name;
