/**
 * A server's answer that the file itself will not be taken: too large, of a type it does not
 * allow, or uploads are off. The same file sent again gets the same answer, so the tray offers
 * no Retry for it.
 */
export class UploadRefused extends Error {}
