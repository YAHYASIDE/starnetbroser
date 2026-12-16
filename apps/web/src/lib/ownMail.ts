/**
 * 📮 STAR NET's own mail domain in a customer's message (his Dec 16 2026 decision): an address on it is a mailbox of his
 * forwarding domain - its password is NEVER written in a message to the customer; in its place a line says that mail
 * can be forwarded to the customer's own address. Any other domain (gmail, outlook…) keeps its password line. Pure.
 */

export const OWN_MAIL_DOMAIN = "starnet-om.com";

/** Is this address on his own domain? */
export function isOwnMailAddress(email: string | undefined): boolean {
  return Boolean(email?.trim().toLowerCase().endsWith(`@${OWN_MAIL_DOMAIN}`));
}

/** The line printed instead of the mailbox password. */
export const OWN_MAIL_NOTE = "📧 هذا بريد على نطاق STAR NET الخاص. إن أردت أن تصلك رسائله، أرسل لنا بريدك الشخصي (Gmail أو غيره) ونحوّلها إليه.";
