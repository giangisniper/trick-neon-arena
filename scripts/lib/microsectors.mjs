/**
 * Microsector classification: stand (plan) x vertical level.
 *   M1 T1 seating | M2 T1-T2 transition | M3 T2 seating | M4 T2-T3 transition | M5 T3 seating | M6 T3-T4 transition | M7 T4 seating + upper exit
 * A microsector is identified by (stand type, M#). Pure functions, no I/O (also served to the browser by the 3D map).
 * Input is in the SECTOR-LOCAL frame: u radial, t tangential, y up.
 */
export const MICRO = [
  { id: 1, key: "M1", name: "T1 seating", color: "#4aa3ff" },
  { id: 2, key: "M2", name: "T1–T2 transition", color: "#ffd24a" },
  { id: 3, key: "M3", name: "T2 seating", color: "#3ddc97" },
  { id: 4, key: "M4", name: "T2–T3 transition", color: "#ff9a3d" },
  { id: 5, key: "M5", name: "T3 seating", color: "#b06cff" },
  { id: 6, key: "M6", name: "T3–T4 transition", color: "#ff5c8a" },
  { id: 7, key: "M7", name: "T4 seating + upper exit", color: "#31e0e0" },
];
/** Structural nodes -> microsector. Anything not listed (floor, columns, pit rail, tunnel, royal, screens...) is context (0). */
const BY_NAME = {
  T1_Gradoni: 1, T1_Scale: 1, T1_Neon_Fronte_pink: 1, T1_Neon_Scale_cyan: 1, Ringhiere_T1: 1,
  T1T2_Raccordo: 2, T2_Neon_Fronte_pink: 2,
  T2_Gradoni: 3, T2_Scale: 3, T2_Pilastri: 3, T2_Pilastri_FrontCut: 3, T2_Neon_Scale_cyan: 3, T2_Neon_Pilastro_pink: 3, T2_Neon_Pilastro_FrontCut: 3, Vetro_T2: 3, Vetro_T2_Telaio: 3,
  T2_ParetiFondo: 4, T3_Sbalzo: 4, T3_Neon_Fronte_cyan: 4,
  T3_Gradoni: 5, T3_Scale: 5, T3_Pilastri: 5, T3_Neon_Scale_cyan: 5, T3_Neon_Pilastro_cyan: 5, Vetro_T3: 5, Vetro_T3_Telaio: 5,
  T3_ParetiFondo: 6, T4_Sbalzo: 6, T4_Neon_Fronte_cyan: 6,
  T4_Gradoni: 7, T4_Scale: 7, T4_Pilastri: 7, T4_Neon_Scale_cyan: 7, T4_Neon_Pilastro_cyan: 7, T4_Neon_Tettoia_cyan: 7, T4_Tettoia: 7, T4_ParetiFondo: 7, Vetro_T4: 7, Vetro_T4_Telaio: 7,
  Camminamento_Finale: 7, Parete_Esterna: 7,
};
export const SEAT_TIER = { T1: 1, T2: 3, T3: 5, T4: 7 };
/** Prototype (Access*) geometry is split by where it sits: a flight belongs to the transition it climbs. */
export function classify(name, u, t, y) {
  if (/^AccessStairs_/.test(name)) {
    if (Math.abs(t) > 0.5 && u < 12.1 && y < 2.8) return 3; // T2 landing wings (floor of the T2 aisle area)
    return u < 11.3 ? 2 : u < 15.65 ? 4 : u < 18.1 ? 6 : 7;
  }
  if (/^AccessRail_Front/.test(name)) return u < 12.5 ? 3 : u < 16 ? 5 : 7;
  if (/^(AccessDoor|AccessGate|AccessLanding|AccessStair_T4|SpectatorCorridor)/.test(name)) return 7;
  return BY_NAME[name] ?? 0;
}
export const isPrototype = (name) => /^(Access|SpectatorCorridor)/.test(name);
export const STANDS = {
  corner45: { label: "Corner A · 45°", angle: 45 },
  side0: { label: "Side A · 0°", angle: 0 },
};
