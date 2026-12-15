import { en, type MessageKey } from './en';
import { firefox } from './firefox';

/** A UI string in the browser's language (falls back to English), with $1..$9 filled in. */
export function t(key: MessageKey, ...subs: (string | number)[]): string {
  let message = '';
  // Firefox build: its own wording where the English names Chrome (English only for now).
  const ff = import.meta.env.FIREFOX ? firefox[key] : undefined;
  if (!ff) {
    try {
      message = chrome.i18n.getMessage(key, subs.map(String));
    } catch {
      /* not in an extension context (tests) */
    }
  }
  if (!message) {
    message = ff ?? en[key];
    subs.forEach((s, i) => {
      message = message.split(`$${i + 1}`).join(String(s));
    });
  }
  return message;
}
