// Additive, explicit consent. Legacy clients still see blocked/unknown, never allow.
export const uninstallPolicy='managed-files-only-v1';
export const riskAcknowledgement='project-resources-may-be-missing';
export function removalPermitted(info,request={}){
 if(info.disposition==='hard_block')return false;
 if(info.decision==='allow')return true;
 return info.disposition==='risk_confirmation'&&request.uninstallPolicy===uninstallPolicy&&request.riskAcknowledgement===riskAcknowledgement;
}
