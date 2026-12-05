/**
 * A JSON object in a DocC render node: a section, block, inline, or reference.
 *
 * @see docs/adr/0004-markdown-from-docc-json.md
 */
type DocNode = Record<string, unknown>;

/**
 * The values that rendering needs: the page references, the page language, and the inline position.
 *
 * @see {@link renderInlines}
 */
interface Context {
  refs: DocNode;
  lang: string;
  inLink?: boolean;
  inTable?: boolean;
  marks?: string;
}

/**
 * A rendered block with the DocC type that it came from.
 *
 * @see {@link renderBlocks}
 */
interface Block {
  type: string;
  text: string;
}

/**
 * An inline piece: final Markdown, code, or a span whose delimiters fall away where a parser cannot read them.
 *
 * @see {@link joinPieces}
 */
type Piece = string | { code: string } | { mark: string; inlines: DocNode[]; ctx: Context };

const WORD = /[\p{L}\p{N}]/u;

const PUNCTUATION = /[\p{P}\p{S}]/u;

const THEMATIC_BREAK = /^([-*_])[ \t]*(?:\1[ \t]*){2,}$/;

const SEGMENTER = new Intl.Segmenter();

/**
 * Returns the value if it is a string, else an empty string.
 *
 * @param value - Any JSON value.
 * @returns The string, or `""`.
 */
const str = (value: unknown): string => (typeof value === "string" ? value : "");

/**
 * Returns the value if it is a JSON object, else an empty object.
 *
 * @param value - Any JSON value.
 * @returns The object, or `{}`.
 */
const obj = (value: unknown): DocNode =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as DocNode) : {};

/**
 * Returns the non-empty JSON objects in the value if it is an array, else an empty array.
 *
 * @param value - Any JSON value.
 * @returns The objects of the array, or `[]`.
 */
const list = (value: unknown): DocNode[] =>
  Array.isArray(value) ? value.filter((item) => Object.keys(obj(item)).length > 0).map(obj) : [];

/**
 * Returns the items of the value as strings if it is an array, else an empty array.
 *
 * @param value - Any JSON value.
 * @returns Each item as a string, with `""` for an item that is not a string.
 */
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.map(str) : []);

/**
 * Escapes text so that a CommonMark parser reads it back as the same text in the middle of a line.
 *
 * @param raw - Plain text.
 * @returns The text with backslash escapes where a character could start Markdown syntax.
 * @see {@link escapeLineStart} for the start of a line.
 */
const escapeText = (raw: string): string =>
  raw.replace(/[\\`*~[\]|]|_|<(?=[a-z/!?]|$)|&(?=#?\w+;|$)|!$/gi, (char: string, offset: number) =>
    char === "_" && WORD.test(raw.charAt(offset - 1)) && WORD.test(raw.charAt(offset + 1))
      ? char
      : `\\${char}`
  );

/**
 * Escapes the start of a line of inline text so that it cannot open a block.
 *
 * @param line - A line of escaped inline text, with no indentation.
 * @returns The line, with a backslash before a heading, quote, list, rule, setext or table marker.
 * @see {@link escapeText}
 */
const escapeLineStart = (line: string): string =>
  line
    .replace(/^(?:#{1,6}(?=\s|$)|>|[-+](?=\s|$)|-+(?=\s*$)|=+(?=\s*$))/, "\\$&")
    .replace(THEMATIC_BREAK, "\\$&")
    .replace(/^(?=[-:\s]*-[-:|\s]*$)[-:]/, "\\$&")
    .replace(/^(\d{1,9})([.)])(?=\s|$)/, "$1\\$2");

/**
 * Turns rendered inline content into the lines of a paragraph.
 *
 * @param inline - Rendered inline Markdown, with soft breaks as line breaks.
 * @returns The lines without indentation, empty lines, or block markers.
 * @see {@link renderInlines}
 */
const paragraphText = (inline: string): string =>
  inline
    .split("\n")
    .map((line) => escapeLineStart(line.replace(/^[ \t]+|[ \t]+$/g, "")))
    .filter(Boolean)
    .join("\n");

/**
 * Returns the length of the longest run of backticks in a string.
 *
 * @param text - Any text.
 * @returns The run length, or 0 when the text has no backtick.
 */
const longestBacktickRun = (text: string): number =>
  (text.match(/`+/g) ?? []).reduce((longest, run) => Math.max(longest, run.length), 0);

/**
 * Returns a code span that reads back as the given code.
 *
 * @param code - The code, which can contain backticks and line breaks.
 * @returns The code span, or `""` for empty code.
 */
const codeSpan = (code: string): string => {
  const text = code.replace(/\r\n?|\n/g, " ");
  if (!text) {
    return "";
  }
  const ticks = "`".repeat(longestBacktickRun(text) + 1);
  const pad = /^`|`$/.test(text) || /^ .*[^ ].* $/s.test(text) ? " " : "";
  return `${ticks}${pad}${text}${pad}${ticks}`;
};

/**
 * Returns whether the parentheses in a string are balanced.
 *
 * @param text - Any text.
 * @returns `true` when each `)` closes an earlier `(` and none stays open.
 */
const balancedParentheses = (text: string): boolean => {
  let depth = 0;
  for (const char of text) {
    depth += char === "(" ? 1 : char === ")" ? -1 : 0;
    if (depth < 0) {
      return false;
    }
  }
  return depth === 0;
};

/**
 * Returns a link destination that reads back as the given URL.
 *
 * @param url - The URL or path.
 * @returns The destination, with whitespace encoded and syntax characters escaped.
 */
const destination = (url: string): string => {
  const safe = url.replace(/[\s\p{Cc}]/gu, encodeURIComponent).replace(/[\\<>|]|&(?=#?\w+;)/g, "\\$&");
  return balancedParentheses(safe) ? safe : safe.replace(/[()]/g, "\\$&");
};

/**
 * Returns a fenced code block that reads back as the given code.
 *
 * @param code - The code lines, joined with line breaks.
 * @param syntax - The language name, or `""` for none.
 * @returns The code block, with a fence longer than any backtick run in the code.
 */
const fence = (code: string, syntax: string): string => {
  const ticks = "`".repeat(Math.max(3, longestBacktickRun(code) + 1));
  return `${ticks}${syntax.replace(/[\s`]/g, "")}\n${code}\n${ticks}`;
};

/**
 * Returns an ATX heading, with the level kept between 1 and 6.
 *
 * @param level - The DocC heading level; a value that is not a number gives level 2.
 * @param text - The plain heading text.
 * @returns The heading line.
 */
const heading = (level: unknown, text: string): string => {
  const depth = typeof level === "number" && level >= 1 ? Math.min(Math.trunc(level), 6) : 2;
  const content = escapeText(text.replace(/\s+/g, " ").trim()).replace(/(^|\s)(#+)$/, "$1\\$2");
  return `${"#".repeat(depth)}${content ? ` ${content}` : ""}`;
};

/**
 * Returns the site path of a `doc://` identifier, for example `/documentation/SwiftUI/View`.
 *
 * @param identifier - A DocC identifier.
 * @returns The path with its fragment, or `undefined` when the identifier is not a `doc://` URL.
 */
const docPath = (identifier: string): string | undefined => /^doc:\/\/[^/]*(\/.*)$/.exec(identifier)?.[1];

/**
 * Ranks a variant of an image or video: light before dark, then the lowest scale first.
 *
 * @param variant - A variant of an image or video reference.
 * @returns A lower number for a better variant.
 * @see {@link assetPath}
 */
const variantRank = (variant: DocNode): number => {
  const traits = strings(variant.traits);
  const scale = Number.parseInt(traits.find((trait) => /^\dx$/.test(trait)) ?? "1", 10);
  return (traits.includes("dark") ? 10 : 0) + scale;
};

/**
 * Returns the path of the best variant of an image or video reference, as Apple's files write it.
 *
 * @param ref - An image or video reference.
 * @returns A path such as `images/com.apple.SwiftUI/name.png`, or `""` when the reference has no variant.
 * @see {@link variantRank}
 */
const assetPath = (ref: DocNode): string => {
  const best = list(ref.variants).reduce<DocNode | undefined>(
    (found, variant) => (found && variantRank(found) <= variantRank(variant) ? found : variant),
    undefined
  );
  const url = str(best?.url);
  return url.startsWith("/") ? url.slice(1) : url;
};

/**
 * Renders an image or video reference as a Markdown image, in the format of Apple's files.
 *
 * @param identifier - The reference identifier.
 * @param ctx - The render context.
 * @returns The image, or `""` when the reference is missing.
 * @see {@link assetPath}
 */
const media = (identifier: unknown, ctx: Context): string => {
  const ref = obj(ctx.refs[str(identifier)]);
  const path = assetPath(ref);
  if (!path) {
    return "";
  }
  return `![${escapeText(str(ref.alt).replace(/[ \t]*(?:\r\n?|\n)[ \t]*/g, " "))}](${destination(path)})`;
};

/**
 * Returns the plain text of any node: its text, code, titles and the titles of its references.
 *
 * @param value - Any JSON value, usually a node of an unknown type.
 * @param ctx - The render context, for reference titles.
 * @returns The text, not escaped, with a space between the parts.
 */
const plainText = (value: unknown, ctx: Context): string => {
  if (Array.isArray(value)) {
    return value
      .map((item) => plainText(item, ctx))
      .filter(Boolean)
      .join(" ");
  }
  const node = obj(value);
  if (node.type === "reference") {
    const ref = obj(ctx.refs[str(node.identifier)]);
    return str(node.overridingTitle) || str(ref.title) || str(node.identifier);
  }
  return Object.entries(node)
    .map(([key, child]) =>
      typeof child === "string"
        ? ["text", "code", "title", "name"].includes(key)
          ? child
          : ""
        : key === "code"
          ? strings(child).join("\n")
          : plainText(child, ctx)
    )
    .filter(Boolean)
    .join(" ");
};

/**
 * Returns whether an emphasis delimiter next to this character can open or close, whatever the content is.
 *
 * @param char - The character next to the delimiter, or `""` at the edge.
 * @returns `true` for an edge, whitespace, or punctuation.
 * @see {@link joinPieces}
 */
const isFree = (char: string): boolean => !char || /\s/.test(char) || PUNCTUATION.test(char);

/**
 * Renders a reference inline as a link, or as its title when it has no target.
 *
 * @param inline - A `reference` inline, or an object with only an `identifier`.
 * @param ctx - The render context.
 * @param inLinkList - Whether a symbol title uses its declaration, as in Apple's Topics lists.
 * @returns The link, or the title as a piece.
 * @see {@link docPath}
 */
const reference = (inline: DocNode, ctx: Context, inLinkList = false): Piece => {
  const id = str(inline.identifier);
  const ref = obj(ctx.refs[id]);
  const linkCtx = { ...ctx, inLink: true };
  const custom = list(inline.overridingTitleInlineContent);
  const titleContent = list(ref.titleInlineContent);
  const title = str(ref.title) || id;
  const fragments = list(ref.fragments)
    .map((fragment) => str(fragment.text))
    .join("")
    .trim();
  const label: Piece = custom.length
    ? { mark: "", inlines: custom, ctx: linkCtx }
    : str(inline.overridingTitle)
      ? escapeText(str(inline.overridingTitle))
      : titleContent.length
        ? { mark: "", inlines: titleContent, ctx: linkCtx }
        : ref.kind === "symbol"
          ? { code: inLinkList && fragments ? fragments : title }
          : escapeText(title);
  const url = ref.type ? (docPath(str(ref.identifier) || id) ?? str(ref.url)) : "";
  return ctx.inLink || inline.isActive === false || !url
    ? label
    : `[${joinPieces([label], "[", "]")}](${destination(url)})`;
};

/**
 * Joins inline pieces, and keeps emphasis delimiters only where a CommonMark parser reads them as delimiters.
 *
 * @param pieces - The pieces in order.
 * @param before - The Markdown just before the pieces, or `""`.
 * @param after - The Markdown just after the pieces, or `""`.
 * @returns The inline Markdown.
 * @see {@link renderInlines}
 */
const joinPieces = (pieces: Piece[], before: string, after: string): string => {
  let out = "";
  pieces.forEach((piece, index) => {
    /**
     * Returns the last character of the Markdown so far.
     *
     * @returns The character, or `""` at the start.
     */
    const prevChar = (): string => (out || before).slice(-1);
    if (typeof piece === "string") {
      out += piece;
      return;
    }
    if ("code" in piece) {
      out += prevChar() === "`" ? escapeText(piece.code) : codeSpan(piece.code);
      return;
    }
    const next = pieces[index + 1];
    const nextChar =
      next === undefined ? after.charAt(0) : typeof next === "string" ? next.charAt(0) : "code" in next ? "`" : "a";
    const inner = renderInlines(piece.inlines, piece.ctx, piece.mark, piece.mark);
    const core = inner.trim();
    const lead = inner.slice(0, inner.length - inner.trimStart().length);
    const trail = inner.slice(inner.trimEnd().length);
    const charBefore = (out + lead || before).slice(-1);
    const charAfter = trail ? " " : nextChar;
    const marker = piece.mark.charAt(0);
    const opens = !PUNCTUATION.test(core.charAt(0)) || isFree(charBefore);
    const closes = !PUNCTUATION.test(core.charAt(core.length - 1)) || isFree(charAfter);
    if (marker && core && opens && closes && charBefore !== marker && charAfter !== marker) {
      out += `${lead}${piece.mark}${core}${piece.mark}${trail}`;
    } else {
      out += renderInlines(piece.inlines, piece.ctx, prevChar(), nextChar);
    }
  });
  return out;
};

/**
 * Renders DocC inline content as Markdown inline text, with soft breaks as line breaks.
 *
 * @param inlines - The inline nodes.
 * @param ctx - The render context.
 * @param before - The Markdown just before the content, or `""`.
 * @param after - The Markdown just after the content, or `""`.
 * @returns The inline Markdown.
 * @see {@link joinPieces}
 */
const renderInlines = (inlines: DocNode[], ctx: Context, before = "", after = ""): string => {
  const pieces: Piece[] = [];
  let run = "";
  /**
   * Adds the pending text as one escaped piece.
   */
  const flush = (): void => {
    if (run) {
      pieces.push(escapeText(run));
      run = "";
    }
  };
  /**
   * Adds a piece after the pending text, and merges adjacent code.
   *
   * @param piece - The piece to add; an empty piece is skipped.
   */
  const push = (piece: Piece): void => {
    flush();
    const last = pieces[pieces.length - 1];
    if (typeof piece === "object" && "code" in piece && typeof last === "object" && "code" in last) {
      last.code += piece.code;
    } else if (typeof piece === "object" ? !("code" in piece) || piece.code : piece) {
      pieces.push(piece);
    }
  };
  /**
   * Adds a span with delimiters, or without them inside a span with the same delimiter character.
   *
   * @param mark - The delimiter, such as `*`, or `""` for none.
   * @param inline - The inline node with the span content.
   */
  const wrap = (mark: string, inline: DocNode): void => {
    const marks = ctx.marks ?? "";
    const nested = mark !== "" && marks.includes(mark.charAt(0));
    push({ mark: nested ? "" : mark, inlines: list(inline.inlineContent), ctx: { ...ctx, marks: marks + mark.charAt(0) } });
  };

  inlines.forEach((inline, index) => {
    switch (inline.type) {
      case "text":
        run +=
          inline.text === " " && (inlines[index - 1]?.type === "text" || inlines[index + 1]?.type === "text")
            ? "\n"
            : str(inline.text);
        break;
      case "codeVoice":
        if (ctx.inTable && str(inline.code).includes("|")) {
          run += str(inline.code);
        } else {
          push({ code: str(inline.code) });
        }
        break;
      case "emphasis":
      case "italic":
      case "newTerm":
        wrap("*", inline);
        break;
      case "strong":
      case "inlineHead":
        wrap("**", inline);
        break;
      case "strikethrough":
        wrap("~~", inline);
        break;
      case "superscript":
      case "subscript":
        wrap("", inline);
        break;
      case "reference":
        push(reference(inline, ctx));
        break;
      case "image":
        push(media(inline.identifier, ctx));
        break;
      case "link": {
        const text = escapeText(str(inline.title) || str(inline.destination));
        push(ctx.inLink ? text : `[${text}](${destination(str(inline.destination))})`);
        break;
      }
      default:
        run += plainText(inline, ctx);
    }
  });
  flush();
  return joinPieces(pieces, before, after);
};

/**
 * Renders one inline piece on its own.
 *
 * @param piece - The piece.
 * @returns The inline Markdown.
 * @see {@link joinPieces}
 */
const renderPiece = (piece: Piece): string => joinPieces([piece], "", "");

/**
 * Renders inline content as a paragraph.
 *
 * @param inlines - The inline nodes, or any other JSON value for none.
 * @param ctx - The render context.
 * @returns The paragraph, or `""` when it has no text.
 * @see {@link paragraphText}
 */
const paragraph = (inlines: unknown, ctx: Context): string => paragraphText(renderInlines(list(inlines), ctx));

/**
 * Indents a rendered block under a list marker.
 *
 * @param marker - The marker with its space, such as `- ` or `1. `.
 * @param body - The rendered blocks of the list item.
 * @returns The list item.
 */
const listItem = (marker: string, body: string): string => {
  const lines = body.split("\n");
  if (THEMATIC_BREAK.test(`${marker}${lines[0]}`)) {
    lines.unshift("");
  }
  const indent = " ".repeat(marker.length);
  return lines
    .map((line, index) => (index === 0 ? (line ? `${marker}${line}` : marker.trimEnd()) : line ? `${indent}${line}` : ""))
    .join("\n");
};

/**
 * Prefixes the first block with a label, in the style of Apple's `Note: text` asides.
 *
 * @param label - The label, already escaped.
 * @param blocks - The rendered blocks.
 * @param breakAfterLabel - Whether the paragraph text starts on the next line.
 * @returns The blocks, with the label in the first paragraph or in a paragraph of its own.
 */
const labelled = (label: string, blocks: Block[], breakAfterLabel = false): Block[] => {
  const [first, ...rest] = blocks;
  if (first?.type === "paragraph") {
    return [{ type: "paragraph", text: `${label}${breakAfterLabel ? "\n" : " "}${first.text}` }, ...rest];
  }
  return [{ type: "paragraph", text: label }, ...blocks];
};

/**
 * Joins rendered blocks with blank lines.
 *
 * @param blocks - The rendered blocks.
 * @returns The Markdown.
 */
const join = (blocks: Block[]): string => blocks.map((block) => block.text).join("\n\n");

/**
 * Renders the text of a table cell on one line.
 *
 * @param cell - The blocks of the cell.
 * @param ctx - The render context.
 * @returns The cell text; a block that is not a paragraph gives its plain text.
 */
const tableCell = (cell: unknown, ctx: Context): string =>
  list(cell)
    .map((block) =>
      block.type === "paragraph"
        ? renderInlines(list(block.inlineContent), { ...ctx, inTable: true })
        : escapeText(plainText(block, ctx))
    )
    .join(" ")
    .replace(/[ \t]*\n[ \t]*/g, " ")
    .trim()
    .replace(/\\$/, "\\ ");

/**
 * Returns the width of text in user-perceived characters, as Swift counts them for Apple's tables.
 *
 * @param text - Any text.
 * @returns The number of grapheme clusters.
 */
const displayWidth = (text: string): number => [...SEGMENTER.segment(text)].length;

/**
 * Renders a row of a table, with each cell padded to its column width.
 *
 * @param row - The cell texts.
 * @param widths - The width of each column.
 * @returns The row line.
 * @see {@link table}
 */
const tableRow = (row: string[], widths: number[]): string =>
  `|${widths.map((size, column) => `${row[column] ?? ""}${" ".repeat(size - displayWidth(row[column] ?? ""))}`).join("|")}|`;

/**
 * Renders a table in the GFM format of Apple's files, with an empty header row when the table has none.
 *
 * @param node - A `table` block.
 * @param ctx - The render context.
 * @returns The table, or `""` when it has no row.
 * @see {@link tableCell}
 */
const table = (node: DocNode, ctx: Context): string => {
  const rows = (Array.isArray(node.rows) ? node.rows : []).map((row) =>
    (Array.isArray(row) ? row : []).map((cell) => tableCell(cell, ctx))
  );
  if (rows.length === 0) {
    return "";
  }
  const hasHeader = node.header === "row" || node.header === "both";
  const columns = rows.reduce((most, row) => Math.max(most, row.length), 1);
  const header = hasHeader ? rows[0]! : [];
  const body = hasHeader ? rows.slice(1) : rows;
  const alignments = strings(node.alignments);
  const widths = Array.from({ length: columns }, (_, column) =>
    [header, ...body].reduce((most, row) => Math.max(most, displayWidth(row[column] ?? "")), 3)
  );
  const rule = widths.map((size, column) => {
    const align = alignments[column];
    const left = align === "left" || align === "center" ? ":" : "-";
    const right = align === "right" || align === "center" ? ":" : "-";
    return `${left}${"-".repeat(size - 2)}${right}`;
  });
  return [tableRow(header, widths), `|${rule.join("|")}|`, ...body.map((row) => tableRow(row, widths))].join("\n");
};

/**
 * Renders references in the link list style of Apple's Topics sections: each link, then its abstract.
 *
 * @param identifiers - The reference identifiers.
 * @param ctx - The render context.
 * @returns A paragraph for each link and for each abstract.
 * @see {@link reference}
 */
const linkList = (identifiers: string[], ctx: Context): Block[] =>
  identifiers.flatMap((id) => {
    const abstract = paragraph(obj(ctx.refs[id]).abstract, ctx);
    return [...paragraphBlock(paragraphText(renderPiece(reference({ identifier: id }, ctx, true)))), ...paragraphBlock(abstract)];
  });

/**
 * Renders the code of a REST or dictionary code example.
 *
 * @param example - A code example object, or any other JSON value for none.
 * @returns A code block for each part.
 * @see {@link fence}
 */
const codeExample = (example: unknown): string[] => {
  const node = obj(example);
  return list(node.content).map((part) => fence(strings(part.code).join("\n"), str(node.syntax)));
};

/**
 * Renders one DocC block that is not a layout container; an unknown block gives its plain text.
 *
 * @param node - The block.
 * @param ctx - The render context.
 * @param alternate - Whether a list uses its second marker, `*` or `)`.
 * @returns The Markdown block, or `""` when it has no content.
 * @see {@link renderBlocks}
 */
const renderBlock = (node: DocNode, ctx: Context, alternate: boolean): string => {
  switch (node.type ?? node.kind) {
    case "paragraph":
    case "small":
      return paragraph(node.inlineContent, ctx);
    case "heading":
      return heading(node.level, str(node.text));
    case "codeListing":
      return fence(strings(node.code).join("\n"), str(node.syntax));
    case "unorderedList":
      return list(node.items)
        .map((item) => listItem(alternate ? "* " : "- ", join(renderBlocks(item.content, ctx))))
        .join("\n");
    case "orderedList": {
      const first = typeof node.start === "number" && node.start >= 0 && node.start < 1e8 ? Math.trunc(node.start) : 1;
      return list(node.items)
        .map((item, index) => listItem(`${first + index}${alternate ? ")" : "."} `, join(renderBlocks(item.content, ctx))))
        .join("\n");
    }
    case "termList":
      return list(node.items)
        .map((item) => {
          const term = paragraphText(renderInlines(list(obj(item.term).inlineContent), ctx)).replace(/\n/g, " ");
          return listItem(alternate ? "* " : "- ", join(labelled(`${term}:`, renderBlocks(obj(item.definition).content, ctx))));
        })
        .join("\n");
    case "aside": {
      const content = list(node.content);
      const style = str(node.style);
      const name = str(node.name).trim() || (style ? `${style.charAt(0).toUpperCase()}${style.slice(1)}` : "Note");
      const first = content[0];
      const breakAfterLabel = first?.type === "paragraph" && /^[ \t]*\n/.test(renderInlines(list(first.inlineContent), ctx));
      const label = `${paragraphText(escapeText(name.replace(/\s+/g, " ")))}:`;
      return join(labelled(label, renderBlocks(content, ctx), breakAfterLabel))
        .split("\n")
        .map((line) => (line ? `> ${line}` : ">"))
        .join("\n");
    }
    case "table":
      return table(node, ctx);
    case "thematicBreak":
      return "-----";
    case "links":
      return join(linkList(strings(node.items), ctx));
    case "video":
      return [media(node.identifier, ctx), paragraph(obj(node.metadata).abstract, ctx)].filter(Boolean).join("\n\n");
    default:
      return paragraphText(escapeText(plainText(node, ctx)));
  }
};

/**
 * Renders DocC blocks in one flow: layout containers add their children, and two adjacent lists get different markers.
 *
 * @param nodes - The blocks, or any other JSON value for none.
 * @param ctx - The render context.
 * @returns The rendered blocks, without empty ones.
 * @see {@link renderBlock}
 */
const renderBlocks = (nodes: unknown, ctx: Context): Block[] => {
  const blocks: Block[] = [];
  let previous = "";
  let alternate = false;
  /**
   * Adds a rendered block, and records it for the list marker choice.
   *
   * @param type - The DocC type of the block.
   * @param text - The Markdown; an empty block is skipped.
   * @param alternateMarker - Whether a list used its second marker.
   */
  const add = (type: string, text: string, alternateMarker = false): void => {
    if (text) {
      blocks.push({ type, text });
      previous = type === "termList" ? "unorderedList" : type;
      alternate = alternateMarker;
    }
  };
  /**
   * Adds one block, or the children of a layout container in order.
   *
   * @param node - The block.
   */
  const emit = (node: DocNode): void => {
    const type = str(node.type ?? node.kind);
    switch (type) {
      case "row":
        list(node.columns).forEach((column) => list(column.content).forEach(emit));
        return;
      case "fullWidth":
      case "columns":
        list(node.content).forEach(emit);
        return;
      case "contentAndMedia":
        list(node.content).forEach(emit);
        add("paragraph", media(node.media, ctx));
        return;
      case "step":
        [...list(node.content), ...list(node.caption)].forEach(emit);
        add("paragraph", media(node.media, ctx));
        return;
      case "endpointExample":
      case "dictionaryExample":
        list(node.summary).forEach(emit);
        [node.request, node.response, node.example].flatMap(codeExample).forEach((code) => add("codeListing", code));
        return;
      case "tabNavigator": {
        const tabs = list(node.tabs);
        const match = tabs.find((tab) => str(tab.title).toLowerCase() === ctx.lang);
        (match ? [match] : tabs).forEach((tab) => {
          if (!match) {
            add("paragraph", paragraph([{ type: "strong", inlineContent: [{ type: "text", text: `${str(tab.title)}:` }] }], ctx));
          }
          list(tab.content).forEach(emit);
        });
        return;
      }
      default: {
        const alternateMarker = (type === "termList" ? "unorderedList" : type) === previous && !alternate;
        add(type, renderBlock(node, ctx, alternateMarker), alternateMarker);
      }
    }
  };
  list(nodes).forEach(emit);
  return blocks;
};

/**
 * Renders a file reference of a tutorial step as Apple's files do: the file name in emphasis, then the code.
 *
 * @param file - A `file` reference.
 * @returns The file name paragraph and the code block.
 */
const fileCode = (file: DocNode): Block[] => [
  { type: "paragraph", text: `*${escapeText(str(file.fileName))}*` },
  { type: "codeListing", text: fence(strings(file.content).join("\n"), "") },
];

/**
 * Renders the steps of a tutorial section in the format of Apple's tutorial files.
 *
 * @param nodes - The step blocks and the blocks between them.
 * @param ctx - The render context.
 * @returns A `Step N` heading and content for each step, with each file's code after the last step that shows it.
 * @see {@link fileCode}
 */
const steps = (nodes: unknown, ctx: Context): Block[] => {
  const blocks: Block[] = [];
  let count = 0;
  let lastCode: DocNode | undefined;
  let between: DocNode[] = [];
  for (const node of list(nodes)) {
    if (node.type !== "step") {
      between.push(node);
      continue;
    }
    blocks.push(...renderBlocks(between, ctx));
    between = [];
    const code = obj(ctx.refs[str(node.code)]);
    const hasCode = code.type === "file";
    if (lastCode && (!hasCode || code.fileName !== lastCode.fileName)) {
      blocks.push(...fileCode(lastCode));
    }
    lastCode = hasCode ? code : undefined;
    count += 1;
    blocks.push({ type: "heading", text: `### Step ${count}` }, ...renderBlocks([node], ctx));
  }
  blocks.push(...renderBlocks(between, ctx));
  return lastCode ? [...blocks, ...fileCode(lastCode)] : blocks;
};

/**
 * Wraps Markdown as a paragraph block.
 *
 * @param text - The Markdown.
 * @returns One block, or none when the text is empty.
 */
const paragraphBlock = (text: string): Block[] => (text ? [{ type: "paragraph", text }] : []);

/**
 * Wraps plain text as a heading block.
 *
 * @param level - The heading level.
 * @param text - The plain heading text, or any other JSON value for an empty heading.
 * @returns One heading block.
 * @see {@link heading}
 */
const headingBlock = (level: number, text: unknown): Block[] => [{ type: "heading", text: heading(level, str(text)) }];

/**
 * Renders the choices of a tutorial assessment as a list, with each choice marked correct or incorrect.
 *
 * @param choices - The choices, or any other JSON value for none.
 * @param ctx - The render context.
 * @returns The list, or `""` when there is no choice.
 */
const assessmentChoices = (choices: unknown, ctx: Context): string =>
  list(choices)
    .map((choice) => {
      const verdict = choice.isCorrect === true ? "Correct." : "Incorrect.";
      return listItem("- ", join([...renderBlocks(choice.content, ctx), ...labelled(verdict, renderBlocks(choice.justification, ctx))]));
    })
    .join("\n\n");

/**
 * Renders a section of a tutorial page or a primary content section of a documentation page.
 *
 * @param section - The section; an unknown kind gives its plain text.
 * @param ctx - The render context.
 * @returns The rendered blocks of the section.
 * @see docs/adr/0004-markdown-from-docc-json.md
 */
const renderSection = (section: DocNode, ctx: Context): Block[] => {
  const action = section.action ? paragraphText(renderPiece(reference(obj(section.action), ctx))) : "";
  switch (section.kind) {
    case "hero":
    case "intro":
      return [
        ...headingBlock(1, section.title),
        ...renderBlocks(section.content, ctx),
        ...paragraphBlock(media(section.image, ctx)),
        ...paragraphBlock(media(section.video, ctx)),
        ...paragraphBlock(action),
      ];
    case "tasks":
      return list(section.tasks).flatMap((task, index) => [
        ...headingBlock(2, `Section ${index + 1}: ${str(task.title)}`),
        ...renderBlocks(task.contentSection, ctx),
        ...steps(task.stepsSection, ctx),
      ]);
    case "assessments":
      return [
        ...headingBlock(2, str(section.anchor).replace(/-/g, " ") || "Check Your Understanding"),
        ...list(section.assessments).flatMap((assessment, index) => [
          ...headingBlock(3, `Question ${index + 1}`),
          ...renderBlocks(assessment.title, ctx),
          ...renderBlocks(assessment.content, ctx),
          ...paragraphBlock(assessmentChoices(assessment.choices, ctx)),
        ]),
      ];
    case "callToAction":
      return [...headingBlock(2, section.title), ...paragraphBlock(paragraph(section.abstract, ctx)), ...paragraphBlock(action)];
    case "volume": {
      const level = str(section.name) ? 3 : 2;
      return [
        ...(str(section.name) ? headingBlock(2, section.name) : []),
        ...renderBlocks(section.content, ctx),
        ...paragraphBlock(media(section.image, ctx)),
        ...list(section.chapters).flatMap((chapter) => [
          ...headingBlock(level, chapter.name),
          ...renderBlocks(chapter.content, ctx),
          ...paragraphBlock(media(chapter.image, ctx)),
          ...linkList(strings(chapter.tutorials), ctx),
        ]),
      ];
    }
    case "resources":
      return [
        ...headingBlock(2, "Resources"),
        ...renderBlocks(section.content, ctx),
        ...list(section.tiles).flatMap((tile) => [
          ...headingBlock(3, tile.title),
          ...renderBlocks(tile.content, ctx),
          ...paragraphBlock(paragraph([tile.action], ctx)),
        ]),
      ];
    case "content":
    case "articleBody":
      return renderBlocks(section.content, ctx);
    default:
      return paragraphBlock(paragraphText(escapeText(plainText(section, ctx))));
  }
};

/**
 * Renders task groups, such as Topics and See Also, as Apple's files do: a heading, then a link list per group.
 *
 * @param groups - The task groups.
 * @param name - The level 2 heading text.
 * @param ctx - The render context.
 * @returns The blocks, or none when there is no group.
 * @see {@link linkList}
 */
const taskGroups = (groups: DocNode[], name: string, ctx: Context): Block[] =>
  groups.length === 0
    ? []
    : [
        ...headingBlock(2, name),
        ...groups.flatMap((group) => [
          ...(str(group.title) ? headingBlock(3, group.title) : []),
          ...linkList(strings(group.identifiers), ctx),
        ]),
      ];

/**
 * Renders the legal notices as the footer of Apple's files.
 *
 * @param notices - The `legalNotices` object of the render node.
 * @returns The footer with its rule, or `""` when there is no notice.
 */
const footer = (notices: DocNode): string => {
  const terms = str(notices.termsOfUse);
  const privacy = str(notices.privacyPolicy);
  const parts = [
    str(notices.copyright),
    terms && `[Terms of Use](${destination(terms)})`,
    privacy && `[Privacy Policy](${destination(privacy)})`,
  ].filter(Boolean);
  return parts.length ? `---\n\n${parts.join(" | ")}` : "";
};

/**
 * Renders the body of a render node: title, abstract, sections, task groups, and footer.
 *
 * @param node - The render node.
 * @returns The Markdown body, or `""` when the node has no content.
 * @throws RangeError when the node nests deeper than the call stack.
 * @see {@link renderNodeToMarkdown}
 */
const renderBody = (node: DocNode): string => {
  const ctx: Context = { refs: obj(node.references), lang: str(obj(node.identifier).interfaceLanguage) };
  const sections = list(node.sections);
  const hasIntro = sections.some((section) => section.kind === "hero" || section.kind === "intro");
  const title = obj(node.metadata).title;
  const blocks: Block[] = [
    ...(hasIntro || typeof title !== "string" ? [] : headingBlock(1, title)),
    ...paragraphBlock(paragraph(node.abstract, ctx)),
    ...list(node.primaryContentSections).flatMap((section) => renderSection(section, ctx)),
    ...sections.flatMap((section) => renderSection(section, ctx)),
    ...taskGroups(list(node.topicSections), "Topics", ctx),
    ...taskGroups(list(node.seeAlsoSections).filter((group) => group.generated !== true), "See Also", ctx),
    ...paragraphBlock(footer(obj(node.legalNotices))),
  ];
  return join(blocks);
};

/**
 * Converts a DocC render node to Markdown in the format of Apple's `.md` files.
 *
 * @param node - The parsed JSON that Apple serves at `/tutorials/data/<path>.json`.
 * @param jsonUrl - The absolute URL of that JSON, for the header comment.
 * @returns The Markdown, which starts with a comment that names its source.
 * @throws RangeError when the content nests deeper than the call stack. Unknown types never throw.
 * @see docs/adr/0004-markdown-from-docc-json.md
 */
export const renderNodeToMarkdown = (node: unknown, jsonUrl: string): string => {
  const header = `<!-- Generated by Apple DevDocs from ${String(jsonUrl).replace(/>/g, "%3E")}. Apple publishes no Markdown for this page. -->`;
  const body = renderBody(obj(node));
  return body ? `${header}\n\n${body}` : `${header}\n`;
};
