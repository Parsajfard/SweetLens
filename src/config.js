// Every external URL used by the app lives here.

// Esri World Imagery (satellite basemap)
export const ESRI_WORLD_IMAGERY_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

// Esri place-name / boundary labels drawn on top of the imagery
export const ESRI_LABELS_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';

export const ESRI_ATTRIBUTION =
  'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community';

// Adresses Québec geocoder (ESRI GeocodeServer).
// Note: the path ".../AdressesQuebec_Geocodage/GeocodeServer" returns 404;
// the service is published as "Territoire/Adresse_Geocodage".
export const ADDRESS_GEOCODER_URL =
  'https://servicescarto.mern.gouv.qc.ca/pes/rest/services/Territoire/Adresse_Geocodage/GeocodeServer';

// Québec cadastre: "Lots du cadastre rénové" (fields: NO_LOT, OBJECTID)
export const CADASTRE_LOTS_LAYER_URL =
  'https://geo.environnement.gouv.qc.ca/donnees/rest/services/Reference/Cadastre_allege/MapServer/0';

// Agriculture Canada Annual Crop Inventory (ImageServer), in order of preference.
// If the first year fails, the next one is tried.
export const CROP_INVENTORY_SERVICES = [
  {
    year: 2025,
    url: 'https://www.agr.gc.ca/imagery-images/rest/services/annual_crop_inventory/2025/ImageServer',
  },
  {
    year: 2024,
    url: 'https://www.agr.gc.ca/imagery-images/rest/services/annual_crop_inventory/2024/ImageServer',
  },
];

// Raster function that remaps raw pixels to the class codes below
// (from the service's rasterAttributeTable; identical for 2024 and 2025).
export const CROP_INVENTORY_RASTER_FUNCTION = 'annual_crop_inventory';

// Cropland = agricultural classes only (codes 10–70).
// Excluded: 0 Cloud, 1 Water, 2 Exposed land/barren, 3 Urban/developed,
// 4 Greenhouses, 5 Shrubland, 6 Forest fire/burnt area, 7 Wetland,
// 8 Peatland, 9 Grassland, 71 Forest (undifferentiated), 72 Coniferous,
// 73 Broadleaf, 74 Mixedwood.
export const CROP_CLASSES = {
  10: 'Agriculture (undifferentiated)',
  11: 'Cropland',
  12: 'Pasture/forages',
  13: 'Too wet to be seeded',
  14: 'Fallow',
  15: 'Cereals',
  16: 'Barley',
  17: 'Other grains',
  18: 'Millet',
  19: 'Oats',
  20: 'Rye',
  21: 'Spelt',
  22: 'Triticale',
  23: 'Wheat',
  24: 'Switchgrass',
  25: 'Sorghum',
  26: 'Quinoa',
  27: 'Winter wheat',
  28: 'Spring wheat',
  29: 'Corn for grain',
  30: 'Tobacco',
  31: 'Ginseng',
  32: 'Oilseeds',
  33: 'Borage',
  34: 'Camelina',
  35: 'Canola/rapeseed',
  36: 'Flaxseed',
  37: 'Mustard',
  38: 'Safflower',
  39: 'Sunflower',
  40: 'Soybeans',
  41: 'Other oilseeds',
  42: 'Pulses',
  43: 'Other pulses',
  44: 'Peas',
  45: 'Chickpeas',
  46: 'Beans',
  47: 'Fababeans',
  48: 'Lentils',
  49: 'Vegetables',
  50: 'Tomatoes',
  51: 'Potatoes',
  52: 'Sugarbeets',
  53: 'Other vegetables',
  54: 'Fruits',
  55: 'Berries',
  56: 'Blueberry',
  57: 'Cranberry',
  58: 'Other berries',
  59: 'Orchards',
  60: 'Other fruits',
  61: 'Vineyards',
  62: 'Hops',
  63: 'Sod',
  64: 'Herbs',
  65: 'Nursery',
  66: 'Buckwheat',
  67: 'Canaryseed',
  68: 'Hemp',
  69: 'Vetch',
  70: 'Other crops',
};

export const CROP_OVERLAY_OPACITY = 0.6;

// Flood zones. Lookup order: live regulatory -> live legacy -> local demo file (see floodZones.js).
// Regulatory flood mapping, layer "Délimitation des zones inondables" (hazard field: ALEA)
export const FLOOD_REGULATORY_LAYER_URL =
  'https://geo.environnement.gouv.qc.ca/donnees/rest/services/Eau/Cadre_reg_MHyd_OPI/MapServer/1';
// Legacy flood-zone database, layer "Polygones de zones inondables" (hazard field: Description)
export const FLOOD_LEGACY_LAYER_URL =
  'https://www.servicesgeo.enviroweb.gouv.qc.ca/donnees/rest/services/Public/Themes_publics/MapServer/22';

// Timeout for each live flood-layer call
export const FLOOD_LIVE_TIMEOUT_MS = 5000;

// Local copy of the legacy database (BDZI, table ZOI_s), clipped to the demo region and
// simplified. Used only when the live legacy layer is unavailable.
// Rebuild with: node scripts/extract-flood-zones.mjs data-raw/zones-inondables.gpkg
// Official download: https://stqc380donopppdtce01.blob.core.windows.net/donnees-ouvertes/Base_donnees_zones_inondables/BDZI_GPK.zip
export const FLOOD_LOCAL_DEMO_URL = `${import.meta.env?.BASE_URL ?? '/'}data/flood-zones-demo.geojson`;
// Province-wide lookup layers used when a lot has no flood polygon:
// map sheets (with PDF links), high-water lines and flood-elevation points.
export const FLOOD_CONTEXT_URL = `${import.meta.env?.BASE_URL ?? '/'}data/flood-context.geojson`;
// How close a high-water line / flood-elevation point must be to count for a lot
export const FLOOD_LINE_NEAR_M = 100;
export const FLOOD_ELEVATION_NEAR_M = 1000;

// Area the local file covers [west, south, east, north]: Richelieu valley + Lac Saint-Pierre
export const FLOOD_LOCAL_DEMO_BBOX = [-73.45, 45.0, -72.5, 46.4];

// ALEA coded values, from the regulatory layer's field domain
export const FLOOD_ALEA_CLASSES = {
  0: 'Non réglementée',
  1: 'Faible',
  2: 'Modérée',
  3: 'Élevée',
  4: 'Très élevée',
  99: 'Ouvrage de protection contre les inondations',
};

// Teal from the wireframes' "Flood zones" legend
export const FLOOD_STYLE = {
  color: '#478a98',
  weight: 1,
  fillColor: '#478a98',
  fillOpacity: 0.45,
};

// Municipal boundaries (Système de découpage administratif), layer "Municipalité"
export const MUNICIPALITY_LAYER_URL =
  'https://servicescarto.mern.gouv.qc.ca/pes/rest/services/Territoire/SDA_WMS/MapServer/2';

// Initial map view: southern Québec
export const MAP_INITIAL_CENTER = [46.0, -72.5];
export const MAP_INITIAL_ZOOM = 8;

// Zoom level used when jumping to a searched address
export const MAP_SEARCH_ZOOM = 16;

// ---------- Demo safety net ----------
// Lots shown as one-click "Demo properties" on the Locate screen.
export const DEMO_LOTS = [
  { number: '6 440 843', place: 'Saint-Barthélemy' }, // large flooded cropland (0-20 + 20-100 yr)
  { number: '5 433 018', place: 'Baie-du-Febvre' }, // flooded cropland
  { number: '5 985 136', place: 'Saint-Valentin' }, // cropland outside flood-map coverage
];
// Backups: snapshotted too; swap one into DEMO_LOTS if a demo lot misbehaves.
export const DEMO_BACKUP_LOTS = [{ number: '4 825 986', place: 'Maskinongé' }];

// For demo lots, a live step slower than this (or failing) is replaced by the saved snapshot
export const DEMO_LIVE_TIMEOUT_MS = 8000;

// Saved snapshots written by `npm run snapshot`: public/demo/<lot digits>.json
export const demoSnapshotFile = (lotNumber) => `${String(lotNumber).replace(/\D/g, '')}.json`;
export const demoSnapshotUrl = (lotNumber) =>
  `${import.meta.env?.BASE_URL ?? '/'}demo/${demoSnapshotFile(lotNumber)}`;
