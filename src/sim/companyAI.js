/**
 * Compatibility exports for the former combined company AI module.
 *
 * Internal simulation code imports each responsibility from its owning
 * module: companyCommands, companyLeadership, or companyMovement.
 *
 * @module sim/companyAI
 */
export { updateCompanyCommands } from './companyCommands.js';
export {
  applyCompanyLeaderSteer,
  updateCompanyLeaderAnchors,
} from './companyLeadership.js';
export { applyCompanySteer } from './companyMovement.js';
