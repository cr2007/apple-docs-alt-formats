const DATA_PATH_PREFIX = "/tutorials/data/";

const DIRECT_MARKDOWN_PREFIXES = ["/documentation/", "/design/"];

const SUPPORTED_SECTIONS = ["/documentation/", "/tutorials/", "/design/"];

/**
 * Returns whether Apple serves the Markdown of a pathname at the same path with `.md` appended.
 *
 * @param pathname - A page path without a trailing slash.
 * @returns `true` for `/documentation/` and `/design/` paths.
 */
const hasDirectMarkdown = (pathname: string): boolean =>
  DIRECT_MARKDOWN_PREFIXES.some((prefix) => pathname.startsWith(prefix));

/**
 * Returns whether a pathname is already an alternate: under `/tutorials/data`, or a direct Markdown file.
 *
 * @param pathname - A page path without a trailing slash.
 * @returns `true` if the path has no alternate of its own.
 * @see {@link hasDirectMarkdown}
 */
const isAlternate = (pathname: string): boolean =>
  pathname.startsWith(DATA_PATH_PREFIX) || (hasDirectMarkdown(pathname) && pathname.endsWith(".md"));

/**
 * Removes one trailing slash from a pathname, except from the root path `/`.
 *
 * @param pathname - A page path.
 * @returns The path without its trailing slash.
 */
const stripTrailingSlash = (pathname: string): string =>
  pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;

/**
 * Returns whether a pathname is in a section that has Markdown and JSON alternates.
 *
 * @param pathname - A page path.
 * @returns `true` for `/documentation/`, `/tutorials/` and `/design/` paths.
 */
const isSupportedSection = (pathname: string): boolean =>
  SUPPORTED_SECTIONS.some((prefix) => pathname.startsWith(prefix));

/**
 * Returns the path of the Markdown alternate of an Apple Developer page.
 *
 * @param rawPathname - `location.pathname` of the page, with or without a trailing slash.
 * @returns The Markdown alternate path, or `null` if the page has none.
 * @see {@link getJsonUrl}
 */
export function getMarkdownUrl(rawPathname: string): string | null {
  const pathname = stripTrailingSlash(rawPathname);
  if (isAlternate(pathname)) {
    return null;
  }

  if (hasDirectMarkdown(pathname)) {
    return `${pathname}.md`;
  }

  if (isSupportedSection(pathname)) {
    return `/tutorials/data${pathname}.md`;
  }
  return null;
}

/**
 * Returns the path of the JSON alternate of an Apple Developer page.
 *
 * @param rawPathname - `location.pathname` of the page, with or without a trailing slash.
 * @returns The JSON alternate path, or `null` if the page has none.
 * @see {@link getMarkdownUrl}
 */
export function getJsonUrl(rawPathname: string): string | null {
  const pathname = stripTrailingSlash(rawPathname);
  if (isAlternate(pathname)) {
    return null;
  }

  if (!isSupportedSection(pathname)) {
    return null;
  }
  return `/tutorials/data${pathname}.json`;
}
