// The authorization every applicant signs. The Step 3 page and the signed PDFs both use this
// text, so what the applicant sees is exactly what the PDF records.
import config from './site.config.json' with { type: 'json' };

export { config };

export const authorization = [
  `I certify that the information in this application and in any documents I provide is true, correct, and complete, and that I am authorized to sign for this business.`,
  `I authorize ${config.tradeName} (${config.legalName}) and its third-party funding partners to review my application, bank statements, and credit profile for business funding. Copies sent to funding partners may leave out my phone number, email, and monthly revenue.`,
  `I understand that ${config.tradeName} is a broker, not a direct funder, and that this application is not an offer or a commitment to provide funding.`,
  `I consent to sign this application electronically under the E-SIGN Act, and I agree that my electronic signature has the same legal effect as a handwritten one.`,
];
