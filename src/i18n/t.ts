import { en, type MessageKey } from './en';

/** A UI string in Chrome's language (falls back to English), with $1..$9 filled in. */
export function t(key: MessageKey, ...subs: (string | number)[]): string {
  let message = '';
  try {
    message = chrome.i18n.getMessage(key, subs.map(String));
  } catch {
    /* not in an extension context (tests) */
  }
  if (!message) {
    message = en[key];
    subs.forEach((s, i) => {
      message = message.split(`$${i + 1}`).join(String(s));
    });
  }
  return message;
}
