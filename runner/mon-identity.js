// Personalidad e id de entrenador original de un Pokémon del equipo (struct Pokemon en la RAM).
// Igual en pokefirered y en pokeemerald-expansion 8fb02c6: struct BoxPokemon empieza con
// u32 personality, u32 otId; los 48 bytes cifrados van en el offset 32 (XOR con otId y
// personality), la suma de control en el offset 28, y el orden de las subestructuras sale de
// personality % 24. La especie son los 11 bits bajos del primer u16 de la subestructura G
// (en pokefirered es el u16 entero; las especies caben en 11 bits).
//
// Solo se fía de la lectura si la suma de control cuadra: un Pokémon a medio escribir o una
// dirección equivocada da null, nunca números inventados.

const ORDERS = [
  'GAEM', 'GAME', 'GEAM', 'GEMA', 'GMAE', 'GMEA', 'AGEM', 'AGME', 'AEGM', 'AEMG', 'AMGE', 'AMEG',
  'EGAM', 'EGMA', 'EAGM', 'EAMG', 'EMGA', 'EMAG', 'MGAE', 'MGEA', 'MAGE', 'MAEG', 'MEGA', 'MEAG',
];
export const MON_BYTES = 100;
const SECURE_OFFSET = 32;
const SECURE_BYTES = 48;
const SPECIES_MASK = 0x7ff;

/**
 * { species, personality, otId } de un struct Pokemon (≥ 80 bytes), o null si está vacío
 * o la suma de control no cuadra.
 */
export function boxMonIdentity(bytes) {
  if (!bytes || bytes.length < SECURE_OFFSET + SECURE_BYTES) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const personality = view.getUint32(0, true);
  const otId = view.getUint32(4, true);
  if (personality === 0 && otId === 0) return null;
  const key = (personality ^ otId) >>> 0;
  let sum = 0;
  const words = new Uint32Array(SECURE_BYTES / 4);
  for (let i = 0; i < words.length; i++) {
    const w = (view.getUint32(SECURE_OFFSET + i * 4, true) ^ key) >>> 0;
    words[i] = w;
    sum = (sum + (w & 0xffff) + (w >>> 16)) & 0xffff;
  }
  if (sum !== view.getUint16(28, true)) return null;
  const g = ORDERS[personality % 24].indexOf('G');
  const species = words[g * 3] & SPECIES_MASK;
  if (!species) return null;
  return { species, personality, otId };
}

/** Identidades de los `count` huecos de gPlayerParty (null en los que no se pueden fiar). */
export function partyIdentities(bytes, count) {
  return Array.from({ length: count }, (_, i) => boxMonIdentity(bytes.subarray(i * MON_BYTES, (i + 1) * MON_BYTES)));
}
