import type { ReactNode } from 'react';

/**
 * The subset of Markdown the assistant writes: paragraphs, headings, lists, fenced code,
 * inline code, bold and links (shown as text with the URL). Builds React elements only, so
 * model output can never inject HTML.
 */
export function Markdown({ text }: { text: string }) {
  return <div className="md">{blocks(text)}</div>;
}

function blocks(text: string): ReactNode[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const out: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] as string;
    const fence = /^```\s*([\w+-]*)/.exec(line);
    if (fence) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i] as string)) body.push(lines[i++] as string);
      i++;
      out.push(
        <pre key={out.length} data-lang={fence[1] || undefined}>
          <code>{body.join('\n')}</code>
        </pre>,
      );
      continue;
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      out.push(
        <p key={out.length} className="md-heading">
          {inline(heading[2] as string)}
        </p>,
      );
      i++;
      continue;
    }
    if (/^\s*([-*]|\d+[.)])\s+/.test(line)) {
      const ordered = /^\s*\d/.test(line);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*]|\d+[.)])\s+/.test(lines[i] as string)) {
        items.push((lines[i++] as string).replace(/^\s*([-*]|\d+[.)])\s+/, ''));
      }
      const children = items.map((item, n) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: list items never move
        <li key={n}>{inline(item)}</li>
      ));
      out.push(
        ordered ? <ol key={out.length}>{children}</ol> : <ul key={out.length}>{children}</ul>,
      );
      continue;
    }
    if (line.trim() === '') {
      i++;
      continue;
    }
    const para: string[] = [];
    while (
      i < lines.length &&
      (lines[i] as string).trim() !== '' &&
      !/^(```|#{1,4}\s|\s*([-*]|\d+[.)])\s+)/.test(lines[i] as string)
    ) {
      para.push(lines[i++] as string);
    }
    out.push(<p key={out.length}>{inline(para.join(' '))}</p>);
  }
  return out;
}

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const pattern = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const at = match.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    if (match[1] !== undefined) out.push(<code key={at}>{match[1]}</code>);
    else if (match[2] !== undefined) out.push(<strong key={at}>{match[2]}</strong>);
    else
      out.push(
        <span key={at} title={match[4]}>
          {match[3]}
        </span>,
      );
    last = at + match[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
