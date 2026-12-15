// The email link that "Send to Artisan" opens, and whether a request fits in one.
// Plain text in and out, so it runs (and is tested) without a browser.

export const MAILTO_MAX = 1900; // about the longest email link Outlook and Windows pass on whole
// Apple's and Android's mail apps take far longer links. This one still fits Gmail's compose page
// (8,192 characters) after it has escaped the whole link a second time, whatever the text is.
export const MAILTO_MAX_LONG = 4000;

// The limit for the device the page runs on, told from its user agent text. Only a device known
// to take long links gets the long limit; a Windows PC and anything unrecognised get the short one.
export function mailtoMax(agent = "") {
  return /Macintosh|iPhone|iPad|iPod|Android/.test(agent) && !/Windows/.test(agent) ? MAILTO_MAX_LONG : MAILTO_MAX;
}

// One value of the link. A browser escapes each ' once more when it opens the link, so that is
// done here already: the length that is counted is then the length that is sent.
const value = (text) => encodeURIComponent(text).replace(/'/g, "%27");

export function mailtoLink({ to, cc, subject, body }) {
  return `mailto:${to}?cc=${value(cc)}&subject=${value(subject)}&body=${value(body)}`;
}

// The link for the first of `bodies` that fits (the fullest text goes first), or null when even
// the last is too long. A link that is too long is never opened: the email app may cut it
// anywhere, in the middle of a design link too, and the customer would not know.
export function fitMailto(mail, bodies, max = MAILTO_MAX) {
  for (const body of bodies) {
    const link = mailtoLink({ ...mail, body });
    if (link.length <= max) return link;
  }
  return null;
}
