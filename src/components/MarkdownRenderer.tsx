import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

function isSafeHref(url: string): boolean {
  const trimmed = url.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  // Matches [label](url), **bold**, *italic*
  const tokenRe = /\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    if (match[1] && match[2]) {
      const label = match[1];
      const href = match[2].trim();
      if (isSafeHref(href)) {
        if (href.startsWith('/')) {
          nodes.push(
            <Link
              key={`${keyPrefix}-lnk-${idx++}`}
              to={href}
              className="text-[#234232] font-medium underline underline-offset-4 hover:text-[#1A3326]"
            >
              {label}
            </Link>
          );
        } else {
          nodes.push(
            <a
              key={`${keyPrefix}-ext-${idx++}`}
              href={href}
              target="_blank"
              rel="noreferrer noopener"
              className="text-[#234232] font-medium underline underline-offset-4 hover:text-[#1A3326]"
            >
              {label}
            </a>
          );
        }
      } else {
        nodes.push(label);
      }
    } else if (match[3]) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${idx++}`} className="font-semibold text-[#1D231F]">
          {match[3]}
        </strong>
      );
    } else if (match[4]) {
      nodes.push(
        <em key={`${keyPrefix}-i-${idx++}`} className="italic">
          {match[4]}
        </em>
      );
    }

    lastIndex = tokenRe.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

export function MarkdownRenderer({ markdown }: { markdown: string }) {
  const lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
  const elements: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const line = raw.trim();

    if (!line) {
      i += 1;
      continue;
    }

    if (line.startsWith('### ')) {
      elements.push(
        <h3
          key={`h3-${i}`}
          className="font-serif-display text-xl sm:text-2xl font-semibold text-[#1D231F] mt-7 mb-2.5 leading-snug"
        >
          {renderInline(line.slice(4), `h3-${i}`)}
        </h3>
      );
      i += 1;
      continue;
    }

    if (line.startsWith('## ')) {
      elements.push(
        <h2
          key={`h2-${i}`}
          className="font-serif-display text-2xl sm:text-3xl font-semibold text-[#1D231F] mt-10 mb-3 leading-tight border-b border-[#E2DDD3]/70 pb-2"
        >
          {renderInline(line.slice(3), `h2-${i}`)}
        </h2>
      );
      i += 1;
      continue;
    }

    if (line.startsWith('# ')) {
      elements.push(
        <h2
          key={`h1-${i}`}
          className="font-serif-display text-3xl font-semibold text-[#1D231F] mt-8 mb-3 leading-tight"
        >
          {renderInline(line.slice(2), `h1-${i}`)}
        </h2>
      );
      i += 1;
      continue;
    }

    if (line.startsWith('> ')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('> ')) {
        quoteLines.push(lines[i].trim().slice(2));
        i += 1;
      }
      elements.push(
        <blockquote
          key={`bq-${i}`}
          className="my-6 pl-5 border-l-2 border-[#8C6D46] text-[#525B54] italic leading-relaxed"
        >
          {renderInline(quoteLines.join(' '), `bq-${i}`)}
        </blockquote>
      );
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i += 1;
      }
      elements.push(
        <ul key={`ul-${i}`} className="my-4 pl-6 list-disc space-y-2 text-[#1D231F]/90 leading-relaxed">
          {items.map((item, idx) => (
            <li key={`li-${i}-${idx}`}>{renderInline(item, `ul-${i}-${idx}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      elements.push(
        <ol key={`ol-${i}`} className="my-4 pl-6 list-decimal space-y-2 text-[#1D231F]/90 leading-relaxed">
          {items.map((item, idx) => (
            <li key={`oli-${i}-${idx}`}>{renderInline(item, `ol-${i}-${idx}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Standard paragraph (collect consecutive non-block lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('> ') &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    elements.push(
      <p key={`p-${i}`} className="my-4 text-[15px] sm:text-base text-[#1D231F]/90 leading-[1.8]">
        {renderInline(paraLines.join(' '), `p-${i}`)}
      </p>
    );
  }

  return <div className="space-y-1">{elements}</div>;
}
