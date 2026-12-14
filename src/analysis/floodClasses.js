/*
 * Legacy (BDZI) flood-zone classes, grouped by recurrence.
 *
 * From the BDZI data dictionary (V3.0): a "- Pont" polygon is "Section de pont découpée
 * dans la zone …" – the part of the same zone that lies under a bridge, cut out as its own
 * polygon. Same hazard, so it is grouped with its base class.
 *
 *   Zone de grand courant (01, 03 Pont)     → 0-20 yr  (flooded by a 20-year flood)
 *   Zone de crue 0-20 ans (06, 09 Pont)     → 0-20 yr
 *   Zone de faible courant (02, 04 Pont)    → 20-100 yr (beyond the 0-20 limit, up to 100-year)
 *   Zone de crue 0-100 ans (07, 10 Pont)    → 0-100 yr
 *   Zone de crue 0-2 ans (05, 08 Pont)      → 0-2 yr   (defined, but none in the data)
 *   Grand courant influencée par un barrage (13), Autre zone inondable (14), unknown → other
 */
export const FLOOD_CLASSES = [
  { id: '0-2', label: '0-2 yr' },
  { id: '0-20', label: '0-20 yr (grand courant)' },
  { id: '20-100', label: '20-100 yr (faible courant)' },
  { id: '0-100', label: '0-100 yr' },
  { id: 'other', label: 'Other flood zone' },
];

const BY_DESCRIPTION = {
  'zone de grand courant': '0-20',
  'zone de crue 0-20 ans': '0-20',
  'zone de faible courant': '20-100',
  'zone de crue 0-100 ans': '0-100',
  'zone de crue 0-2 ans': '0-2',
};

/** BDZI Description → class id. "- Pont" / "– Pont" is stripped first. */
export function legacyFloodClass(description) {
  const base = String(description || '')
    .replace(/\s*[-–]\s*pont\s*$/i, '')
    .trim()
    .toLowerCase();
  return BY_DESCRIPTION[base] ?? 'other';
}

export const floodClassLabel = (id) => FLOOD_CLASSES.find((c) => c.id === id)?.label ?? id;
export const floodClassOrder = (label) => {
  const i = FLOOD_CLASSES.findIndex((c) => c.label === label);
  return i === -1 ? FLOOD_CLASSES.length : i;
};
