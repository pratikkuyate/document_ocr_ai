import { EXTENSION_LABELS, type FileKind } from '../fileKind';

/** A small page with the type of the file. The filename says the same, so it is hidden. */
export function FileBadge({ kind }: { kind: FileKind }) {
  return (
    <span className={`file-badge ${kind}`} aria-hidden="true">
      {EXTENSION_LABELS[kind]}
    </span>
  );
}

const LINES = [
  { y: 34, left: 62, right: 62 },
  { y: 50, left: 84, right: 84 },
  { y: 66, left: 70, right: 70 },
  { y: 82, left: 78, right: 54 },
  { y: 98, left: 88, right: 88 },
  { y: 114, left: 58, right: 58 },
];
/** The one line that is not the same on both pages. */
const DIFFERENT = 3;

/** Two pages with one different line, marked on both and joined. Only decoration. */
export function ComparePages() {
  const mark = LINES[DIFFERENT];
  if (!mark) return null;
  return (
    <svg className="compare-pages" viewBox="0 0 320 150" aria-hidden="true" focusable="false">
      {(['left', 'right'] as const).map((side) => {
        const x = side === 'left' ? 8 : 200;
        return (
          <g key={side} className={`sheet ${side}`}>
            <path d={`M${x} 12a4 4 0 0 1 4-4h84l16 16v110a4 4 0 0 1-4 4h-96a4 4 0 0 1-4-4z`} />
            <path className="fold" d={`M${x + 88} 8v12a4 4 0 0 0 4 4h12z`} />
            <rect className="marker" x={x + 4} y={mark.y - 5} width={mark[side] + 12} height="14" rx="2" />
            {LINES.map((line, index) => (
              <rect
                key={line.y}
                className={index === DIFFERENT ? 'line strong' : 'line'}
                x={x + 10}
                y={line.y}
                width={line[side]}
                height="4"
                rx="2"
                style={{ animationDelay: `${300 + index * 70}ms` }}
              />
            ))}
          </g>
        );
      })}
      <path
        className="thread"
        pathLength={1}
        d={`M${8 + 4 + mark.left + 12} ${mark.y + 2}C145 ${mark.y + 2} 165 ${mark.y + 2} 204 ${mark.y + 2}`}
      />
    </svg>
  );
}

/** One page for each document, with a light moving over it while the server works. */
export function ReadingPages({ kinds }: { kinds: FileKind[] }) {
  return (
    <div className="reading-pages" aria-hidden="true">
      {kinds.map((kind, index) => (
        <span key={index} className="reading-page" style={{ animationDelay: `${index * 80}ms` }}>
          <span className="reading-label">{EXTENSION_LABELS[kind]}</span>
          <span className="reading-light" style={{ animationDelay: `${index * 260}ms` }} />
        </span>
      ))}
    </div>
  );
}
