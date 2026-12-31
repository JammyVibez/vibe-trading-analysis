import type { ReactNode } from "react";

/**
 * Renders the markdown subset used by Academy lesson bodies.
 * Deliberately dependency-free and element-based (no innerHTML) so lesson content
 * written by staff can never inject markup into the page.
 */

const INLINE = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\((?:https?:\/\/)[^)\s]+\))/g;

function safeHref(href: string): string | undefined {
  return /^https?:\/\//i.test(href) ? href : undefined;
}

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const parts = text.split(INLINE).filter((part) => part !== "");

  parts.forEach((part, index) => {
    const key = `${index}-${part.slice(0, 12)}`;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      nodes.push(
        <strong key={key} className="font-semibold text-[#0D1016] dark:text-white">
          {renderInline(part.slice(2, -2))}
        </strong>
      );
      return;
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      nodes.push(
        <em key={key} className="italic">
          {renderInline(part.slice(1, -1))}
        </em>
      );
      return;
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      nodes.push(
        <code
          key={key}
          className="rounded bg-[#EEF1F6] px-1.5 py-0.5 font-mono text-[0.85em] text-[#0D1016] dark:bg-[#20242C] dark:text-[#F5F5F5]"
        >
          {part.slice(1, -1)}
        </code>
      );
      return;
    }
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
    if (link) {
      const href = safeHref(link[2]);
      nodes.push(
        href ? (
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[#0F766E] underline decoration-[#0F766E]/40 underline-offset-2 hover:decoration-[#0F766E] dark:text-[#5EEAD4] dark:decoration-[#5EEAD4]/40"
          >
            {link[1]}
          </a>
        ) : (
          <span key={key}>{link[1]}</span>
        )
      );
      return;
    }
    nodes.push(part);
  });

  return nodes;
}

const HEADING_CLASS: Record<number, string> = {
  1: "mt-5 mb-2 text-lg font-semibold text-[#0D1016] dark:text-white",
  2: "mt-5 mb-2 text-base font-semibold text-[#0D1016] dark:text-white",
  3: "mt-4 mb-1.5 text-sm font-semibold uppercase tracking-wide text-[#5C6472] dark:text-[#8B93A1]",
};

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

const isTableSeparator = (line: string): boolean => /^\|?[\s:-]*-[\s:|-]*\|?$/.test(line.trim()) && line.includes("-");

function renderBlocks(markdown: string): ReactNode[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (heading) {
      const level = Math.min(heading[1].length, 3);
      const key = `h-${i}`;
      const content = renderInline(heading[2]);
      blocks.push(
        level === 1 ? (
          <h3 key={key} className={HEADING_CLASS[1]}>
            {content}
          </h3>
        ) : level === 2 ? (
          <h4 key={key} className={HEADING_CLASS[2]}>
            {content}
          </h4>
        ) : (
          <h5 key={key} className={HEADING_CLASS[3]}>
            {content}
          </h5>
        )
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const header = splitRow(trimmed);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(splitRow(lines[i]));
        i += 1;
      }
      blocks.push(
        <div key={`t-${i}`} className="my-3 overflow-x-auto rounded-lg border border-[#E3E7EE] dark:border-[#20242C]">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead className="bg-[#F5F7FA] dark:bg-[#171A20]">
              <tr>
                {header.map((cell, index) => (
                  <th key={index} className="px-3 py-2 font-semibold text-[#0D1016] dark:text-white">
                    {renderInline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex} className="border-t border-[#E3E7EE] dark:border-[#20242C]">
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex} className="px-3 py-2 align-top text-[#5C6472] dark:text-[#B4BAC6]">
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-2 list-disc space-y-1.5 pl-5">
          {items.map((item, index) => (
            <li key={index}>{renderInline(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="my-2 list-decimal space-y-1.5 pl-5">
          {items.map((item, index) => (
            <li key={index}>{renderInline(item)}</li>
          ))}
        </ol>
      );
      continue;
    }

    if (trimmed.startsWith(">")) {
      const quoted: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoted.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`q-${i}`}
          className="my-3 rounded-r-lg border-l-2 border-[#0F766E] bg-[#F5F7FA] px-3 py-2 text-[13px] text-[#5C6472] dark:border-[#5EEAD4] dark:bg-[#171A20] dark:text-[#B4BAC6]"
        >
          {quoted.map((quote, index) => (
            <p key={index} className={index > 0 ? "mt-1" : undefined}>
              {renderInline(quote)}
            </p>
          ))}
        </blockquote>
      );
      continue;
    }

    const paragraph: string[] = [];
    while (i < lines.length) {
      const next = lines[i].trim();
      if (
        !next ||
        /^#{1,6}\s/.test(next) ||
        /^[-*]\s+/.test(next) ||
        /^\d+\.\s+/.test(next) ||
        next.startsWith(">") ||
        next.startsWith("|")
      ) {
        break;
      }
      paragraph.push(next);
      i += 1;
    }
    blocks.push(
      <p key={`p-${i}`} className="my-2">
        {renderInline(paragraph.join(" "))}
      </p>
    );
  }

  return blocks;
}

export function LessonMarkdown({ markdown }: { markdown: string }) {
  return <div className="space-y-0.5">{renderBlocks(markdown)}</div>;
}
