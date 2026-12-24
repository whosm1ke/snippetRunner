// PathText.tsx — a path on one line. When it doesn't fit, its beginning gives
// way: the end is what says which file or folder it is.
export function PathText({ path, className = '' }: { path: string; className?: string }) {
  return <span className={`path-text ${className}`} data-tip-cut=""><bdi>{path}</bdi></span>;
}
