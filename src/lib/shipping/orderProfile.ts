/**
 * Parcel profile from order items (Phase 8E) — shared by the server
 * actions and the mock repository so both book the same box.
 *
 * Weight is the sum of every unit (products carry their own shipping
 * weight, migration 007); the box is the bounding rectangle of the items
 * with sensible floors for a small handicraft package.
 */

export interface ParcelItemLike {
  units: number;
  weightGrams: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
}

export interface PackageProfile {
  weightGrams: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
}

export function packageProfile(items: ParcelItemLike[]): PackageProfile {
  if (items.length === 0) {
    return { weightGrams: 300, lengthCm: 15, widthCm: 12, heightCm: 8 };
  }
  return {
    weightGrams: Math.max(
      1,
      items.reduce((sum, item) => sum + item.weightGrams * item.units, 0)
    ),
    lengthCm: Math.max(...items.map((item) => item.lengthCm), 15),
    widthCm: Math.max(...items.map((item) => item.widthCm), 12),
    heightCm: Math.max(...items.map((item) => item.heightCm), 8),
  };
}
