// "You've got mail ①": the nav badge shows until this issue's envelope is opened.
// The issue name is baked in at build time from default-envelope.json, so the
// nav never loads the envelope itself.
declare const __NEWSLETTER_ISSUE__: string;

const KEY = "newsletter-read-issue";
export const NEWSLETTER_ISSUE = __NEWSLETTER_ISSUE__;

export function hasUnreadIssue(): boolean {
  try {
    return !!NEWSLETTER_ISSUE && localStorage.getItem(KEY) !== NEWSLETTER_ISSUE;
  } catch {
    return false;
  }
}

export function markIssueRead() {
  try {
    localStorage.setItem(KEY, NEWSLETTER_ISSUE);
  } catch {
    /* private mode */
  }
}
