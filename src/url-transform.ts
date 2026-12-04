const DATA_PATH_PREFIX = "/tutorials/data/";

const DIRECT_MARKDOWN_PREFIX = "/documentation/";

const REWRITE_PREFIXES = ["/documentation/", "/tutorials/", "/design/"];

/** Returns whether a pathname is already an alternate, under `/tutorials/data` or a `/documentation` Markdown file. */
const isAlternate = (pathname: string): boolean =>
  pathname.startsWith(DATA_PATH_PREFIX) ||
  (pathname.startsWith(DIRECT_MARKDOWN_PREFIX) && pathname.endsWith(".md"));

/** Removes one trailing slash from a pathname, except from the root path `/`. */
const stripTrailingSlash = (pathname: string): string =>
  pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;

/** Builds the `/tutorials/data` alternate path for a pathname. */
const toDataPath = (pathname: string, extension: "md" | "json"): string =>
  `/tutorials/data${pathname}.${extension}`;

/** Returns whether a pathname is in a section that has Markdown and JSON alternates. */
const isSupportedSection = (pathname: string): boolean =>
  REWRITE_PREFIXES.some((prefix) => pathname.startsWith(prefix));

/**
 * Returns the path of the Markdown alternate of an Apple Developer page.
 *
 * @param rawPathname - `location.pathname` of the page, with or without a trailing slash.
 * @returns The Markdown alternate path, or `null` if the page has none.
 */
export function getMarkdownUrl(rawPathname: string): string | null {
  const pathname = stripTrailingSlash(rawPathname);
  if (isAlternate(pathname)) {
    return null;
  }

  if (pathname.startsWith(DIRECT_MARKDOWN_PREFIX)) {
    return `${pathname}.md`;
  }

  if (isSupportedSection(pathname)) {
    return toDataPath(pathname, "md");
  }
  return null;
}

/**
 * Returns the path of the JSON alternate of an Apple Developer page.
 *
 * @param rawPathname - `location.pathname` of the page, with or without a trailing slash.
 * @returns The JSON alternate path, or `null` if the page has none.
 */
export function getJsonUrl(rawPathname: string): string | null {
  const pathname = stripTrailingSlash(rawPathname);
  if (isAlternate(pathname)) {
    return null;
  }

  if (!isSupportedSection(pathname)) {
    return null;
  }
  return toDataPath(pathname, "json");
}
