// The authorization every applicant signs. The Step 3 page and the signed PDFs both use this
// text, so what the applicant sees is exactly what the PDF records.
import config from './site.config.json' with { type: 'json' };

export { config };

// Paragraphs on the page, one block in the PDFs.
export const authorization = [
  `By signing below, the applicant and each undersigned owner certify that the information in this application and in any documents provided with it is true, correct, and complete, and that they are authorized to sign for this business.`,
  `The applicant and each undersigned owner authorize ${config.legalName} ("Basecamp"), its funding partners, and their respective agents and assigns to request and obtain business and personal credit reports and other records relating to the applicant and the undersigned, to verify the information provided, and to share this application and supporting documents with funding partners to evaluate this business funding request. Copies sent to funding partners may leave out phone numbers, email addresses, and monthly revenue.`,
  `The applicant and the undersigned release Basecamp, its funding partners, and any party supplying such records from liability for requesting, obtaining, or supplying them. Basecamp connects businesses with third-party funding providers and is not a direct funder, and this application is not an offer or a commitment to provide funding.`,
  `I consent to sign this application electronically under the E-SIGN Act and agree that my electronic signature has the same legal effect as a handwritten one.`,
];
