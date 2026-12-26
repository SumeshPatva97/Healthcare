import { Fragment } from "react";
import { TextLink } from "./text-link";

const PARTS = /\*\*([^*\n]+)\*\*|\[([^\]\n]+)\]\(([^)\s]+)\)/g;
/** Pages on this website, https addresses, email and phone links. Anything else stays plain text. */
const SAFE_LINK = /^(?:\/(?![/\\])|#|https:\/\/|mailto:|tel:)/;

/** Shows **bold** and [words](/page). Everything else is plain text, so page content can never add HTML or scripts. */
export function FormattedText({ text }: { text: string }) {
  const parts = [];
  let end = 0;
  for (const match of text.matchAll(PARTS)) {
    const [whole, bold, words, address = ""] = match;
    parts.push(text.slice(end, match.index));
    parts.push(bold ? <strong>{bold}</strong> : SAFE_LINK.test(address) ? <TextLink href={address}>{words}</TextLink> : words);
    end = match.index + whole.length;
  }
  parts.push(text.slice(end));
  return parts.map((part, index) => <Fragment key={index}>{part}</Fragment>);
}
