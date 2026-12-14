import { CROP_CLASSES } from '../config.js';

// Pasture/forages (hay): counted as cultivated, but reported on its own line
export const PASTURE_CODE = 12;

const sum = (counts) => Object.values(counts).reduce((s, n) => s + n, 0);
const cropSum = (counts) =>
  Object.entries(counts).reduce((s, [code, n]) => (code in CROP_CLASSES ? s + n : s), 0);

/*
 * Areas from crop *shares*, not pixel areas.
 *
 * The crop inventory counts every 30 m pixel a polygon touches, so pixel count × pixel area
 * over-counts on narrow or irregular shapes (a flooded strip can come out larger than itself).
 * The histogram is used only for the mix of classes; areas come from the exact polygon areas:
 *   cultivated = lot area     × crop pixels / all pixels in the lot
 *   exposed    = flooded area × crop pixels / all pixels in the flooded part
 *   per crop   = lot area     × that crop's pixels / all pixels in the lot
 * Safety caps: cultivated ≤ lot area; exposed ≤ min(flooded area, cultivated).
 *
 * lotCounts / floodCounts: { classCode: pixelCount } (remapped 0–74 scheme).
 * floodCounts null = no flooded part (exposed = 0).
 */
export function summariseCrops({ lotHa, lotCounts, floodedHa = 0, floodCounts = null }) {
  const lotPixels = sum(lotCounts);
  const lotShare = lotPixels > 0 ? cropSum(lotCounts) / lotPixels : 0;
  const cultivatedHa = Math.min(lotHa * lotShare, lotHa);

  let floodShare = 0;
  let exposedHa = 0;
  if (floodCounts && floodedHa > 0) {
    const floodPixels = sum(floodCounts);
    floodShare = floodPixels > 0 ? cropSum(floodCounts) / floodPixels : 0;
    exposedHa = Math.min(floodedHa * floodShare, floodedHa, cultivatedHa);
  }

  const classHa = (code) => (lotPixels > 0 ? (lotHa * (lotCounts[code] || 0)) / lotPixels : 0);
  const topCrops = Object.entries(lotCounts)
    .filter(([code, n]) => code in CROP_CLASSES && Number(code) !== PASTURE_CODE && n > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([code]) => ({ code: Number(code), name: CROP_CLASSES[code], ha: classHa(code) }));

  return {
    cultivatedHa,
    cropShareOfLot: lotShare,
    exposedHa,
    cropShareOfFlooded: floodShare,
    pastureHa: classHa(PASTURE_CODE),
    topCrops,
    lotPixels,
  };
}
