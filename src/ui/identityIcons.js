/**
 * Cosmetic identity symbols for the selected-unit DOM inspector.
 *
 * These symbols are presentation-only and are never drawn on the battlefield.
 *
 * @module ui/identityIcons
 */

const ARCHETYPE_ICONS = Object.freeze({
  Infantry: '⚔️',
  Heavy: '🛡️',
  Skirmisher: '⚡',
});

/**
 * Return the cosmetic symbol for a known archetype.
 * @param {string} archetypeName
 * @returns {string}
 */
export function getArchetypeIcon(archetypeName) {
  return ARCHETYPE_ICONS[archetypeName] ?? '◇';
}
