/* Built-in hand-drawn artwork used by the sample envelope and offered in the editor. */
import { useId } from "react";
import { useImage } from "./assets";

export function Wobble({ id, scale = 1.6 }: { id: string; scale?: number }) {
  return (
    <filter id={id} x="-5%" y="-5%" width="110%" height="110%">
      <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="3" />
      <feDisplacementMap in="SourceGraphic" scale={scale} />
    </filter>
  );
}

export function Sketch() {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      viewBox="0 0 240 200"
      role="img"
      aria-label="Набросок: домик травницы среди холмов под луной"
    >
      <defs>
        <Wobble id={`w${id}`} />
        <filter id={`wash${id}`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="3" seed="8" />
          <feDisplacementMap in="SourceGraphic" scale="9" />
          <feGaussianBlur stdDeviation="0.6" />
        </filter>
      </defs>
      <g filter={`url(#wash${id})`} opacity="0.85">
        <circle cx="182" cy="40" r="20" fill="#f3e2b8" />
        <path d="M-5 132Q50 78 112 122Q170 70 245 112V205H-5Z" fill="#b9c4a6" />
        <path d="M-5 160Q70 112 138 150Q196 122 245 150V205H-5Z" fill="#8ea486" />
        <path d="M70 136V98L106 72 140 98V136Z" fill="#ead7b5" />
        <path d="M60 100L106 62 150 100Z" fill="#b5644f" opacity="0.8" />
        <ellipse cx="120" cy="178" rx="30" ry="9" fill="#d8ccb0" />
      </g>
      <g
        filter={`url(#w${id})`}
        stroke="#3d4a40"
        strokeWidth="1.6"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M174 30Q190 32 196 46Q186 40 176 44Q172 36 174 30" />
        <path d="M70 136V98L106 70 140 98V136Z" />
        <path d="M58 101L106 60 152 101" />
        <circle cx="88" cy="110" r="7" />
        <path d="M81 110H95M88 103V117" strokeWidth="1" />
        <path d="M100 136V114Q108 106 116 114V136" />
        <path d="M124 82V64H133V90" />
        <path d="M128 56Q122 48 130 42Q138 36 132 26Q128 20 134 14" strokeWidth="1.1" />
        <path d="M-2 132Q50 80 112 122M138 104Q176 76 242 110" />
        <path d="M-2 160Q70 114 138 150Q196 122 242 150" />
        <path d="M172 146V108M160 128L172 104 184 128M156 140L172 116 188 140" />
        <path d="M30 152V122M20 140L30 120 40 140" />
        <path d="M108 138Q122 150 112 165Q104 180 124 196" strokeWidth="1.2" />
        <path
          d="M40 175l6-4M52 182l7-5M150 172l6-4M190 180l7-4M204 168l6-4M18 188l6-4"
          strokeWidth="1"
          opacity="0.7"
        />
        <path
          d="M60 30l2 4M64 32l-4 0M210 20l1 3M211 22l-3 0M30 52l1 3M31 54l-3 0"
          strokeWidth="1"
        />
      </g>
    </svg>
  );
}

export function Mushroom() {
  return (
    <svg viewBox="0 0 112 124" role="img" aria-label="Стикер: улыбающийся мухомор">
      <g strokeLinejoin="round" strokeLinecap="round">
        <path
          d="M10 62Q8 18 56 12Q104 18 102 62Q100 72 80 72L76 104Q76 114 56 114Q36 114 36 104L32 72Q12 72 10 62Z"
          fill="#fff"
          stroke="#fff"
          strokeWidth="14"
        />
        <ellipse cx="56" cy="112" rx="34" ry="6" fill="#7da068" />
        <path
          d="M34 72Q30 104 38 108Q56 116 74 108Q82 104 78 72Z"
          fill="#f6ead4"
          stroke="#3a2f28"
          strokeWidth="2.4"
        />
        <path
          d="M10 62Q8 18 56 12Q104 18 102 62Q100 72 56 72Q12 72 10 62Z"
          fill="#d2483b"
          stroke="#3a2f28"
          strokeWidth="2.6"
        />
        <path d="M18 52Q24 26 52 20" stroke="#ef7a68" strokeWidth="5" fill="none" opacity="0.7" />
        <g fill="#fff8ec" stroke="#3a2f28" strokeWidth="1.6">
          <ellipse cx="36" cy="42" rx="8" ry="6" />
          <ellipse cx="64" cy="30" rx="6" ry="5" />
          <ellipse cx="82" cy="50" rx="7" ry="5.5" />
          <ellipse cx="56" cy="56" rx="5" ry="4" />
          <ellipse cx="22" cy="60" rx="4" ry="3" />
        </g>
        <g fill="#3a2f28">
          <ellipse cx="48" cy="86" rx="2.6" ry="3.4" />
          <ellipse cx="64" cy="86" rx="2.6" ry="3.4" />
        </g>
        <path d="M52 93Q56 97 60 93" stroke="#3a2f28" strokeWidth="2" fill="none" />
        <g fill="#f19a8c" opacity="0.8">
          <ellipse cx="41" cy="93" rx="4" ry="2.4" />
          <ellipse cx="71" cy="93" rx="4" ry="2.4" />
        </g>
        <path d="M30 112q2-8 6-10M86 110q-2-7-6-9" stroke="#4f7543" strokeWidth="2.2" fill="none" />
      </g>
    </svg>
  );
}

export function SavePoint() {
  const id = useId().replace(/:/g, "");
  const px = [
    "..XX...XX..",
    ".XXXX.XXXX.",
    "XXOXXXXXXXX",
    "XOXXXXXXXXX",
    "XXXXXXXXXXX",
    ".XXXXXXXXX.",
    "..XXXXXXX..",
    "...XXXXX...",
    "....XXX....",
    ".....X.....",
  ];
  return (
    <svg
      viewBox="0 0 122 122"
      role="img"
      aria-label="Стикер: пиксельное сердце с надписью «точка сохранения»"
    >
      <defs>
        <path id={`arc${id}`} d="M61 61m-40 0a40 40 0 1 1 80 0a40 40 0 1 1 -80 0" />
      </defs>
      <circle cx="61" cy="61" r="58" fill="#fff" />
      <circle cx="61" cy="61" r="52" fill="#e4ecef" stroke="#2f3b4a" strokeWidth="2.4" />
      <circle
        cx="61"
        cy="61"
        r="33"
        fill="#f7f2e6"
        stroke="#2f3b4a"
        strokeWidth="1.6"
        strokeDasharray="2 3"
      />
      <text fontFamily="'PT Mono', monospace" fontSize="9.2" letterSpacing="1.4" fill="#2f3b4a">
        <textPath href={`#arc${id}`}>ТОЧКА СОХРАНЕНИЯ · ТОЧКА СОХРАНЕНИЯ ·</textPath>
      </text>
      <g transform="translate(39 41)">
        {px.flatMap((row, y) =>
          [...row].map((c, x) =>
            c === "." ? null : (
              <rect
                key={`${x}-${y}`}
                x={x * 4}
                y={y * 4}
                width="4.2"
                height="4.2"
                fill={c === "O" ? "#ffd1c8" : "#d94f45"}
              />
            ),
          ),
        )}
      </g>
      <path d="M44 88h34" stroke="#2f3b4a" strokeWidth="1.4" strokeDasharray="1 2" />
    </svg>
  );
}

export function Leaf() {
  return (
    <svg viewBox="0 0 120 160" role="img" aria-label="Засушенный листок">
      <path d="M60 150Q58 90 60 12" stroke="#7a6a43" strokeWidth="2.4" fill="none" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <g key={i} fill="#9aa86d" stroke="#6f7c48" strokeWidth="1" opacity={0.9 - i * 0.06}>
          <path
            d={`M60 ${130 - i * 20}Q28 ${120 - i * 20} 22 ${96 - i * 19}Q44 ${104 - i * 20} 60 ${124 - i * 20}`}
          />
          <path
            d={`M60 ${124 - i * 20}Q92 ${114 - i * 20} 98 ${90 - i * 19}Q76 ${98 - i * 20} 60 ${118 - i * 20}`}
          />
        </g>
      ))}
      <path d="M60 18Q50 4 60 0Q70 4 60 18" fill="#9aa86d" stroke="#6f7c48" />
    </svg>
  );
}

export const ART = {
  sketch: Sketch,
  mushroom: Mushroom,
  savepoint: SavePoint,
  leaf: Leaf,
} as const;

/** Irregular wax seal with an embossed mark. */
export function WaxSeal({ color, mark }: { color: string; mark: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id={`g${id}`} cx="38%" cy="32%" r="75%">
          <stop offset="0" stopColor="#fff" stopOpacity="0.45" />
          <stop offset="0.35" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.38" />
        </radialGradient>
        <filter id={`e${id}`}>
          <feGaussianBlur in="SourceAlpha" stdDeviation="1.2" />
          <feOffset dx="1" dy="1.4" />
          <feComposite in2="SourceAlpha" operator="arithmetic" k2="-1" k3="1" result="shadow" />
          <feFlood floodColor="#000" floodOpacity="0.45" />
          <feComposite in2="shadow" operator="in" />
          <feComposite in2="SourceGraphic" operator="over" />
        </filter>
      </defs>
      <path
        d="M50 3C62 2 70 9 80 12C92 18 97 30 96 42C99 54 95 66 88 76C80 88 68 95 54 97C40 99 28 94 18 86C8 78 3 66 4 52C2 38 6 24 16 16C26 7 38 4 50 3Z"
        fill={color}
      />
      <path
        d="M50 3C62 2 70 9 80 12C92 18 97 30 96 42C99 54 95 66 88 76C80 88 68 95 54 97C40 99 28 94 18 86C8 78 3 66 4 52C2 38 6 24 16 16C26 7 38 4 50 3Z"
        fill={`url(#g${id})`}
      />
      <g filter={`url(#e${id})`}>
        <circle cx="50" cy="50" r="31" fill={color} />
        <circle cx="50" cy="50" r="27" fill="none" stroke={color} strokeWidth="1.5" />
        <path
          d="M30 64q-6-10-2-22M70 64q6-10 2-22M34 70q6 4 12 4M66 70q-6 4-12 4"
          stroke="#000"
          strokeOpacity="0.25"
          strokeWidth="1.6"
          fill="none"
        />
        {[
          { dx: -0.9, dy: -0.9, fill: "#fff", op: 0.35 },
          { dx: 1.1, dy: 1.2, fill: "#000", op: 0.5 },
          { dx: 0, dy: 0, fill: color, op: 1 },
        ].map((t, i) => (
          <text
            key={i}
            x={50 + t.dx}
            y={61 + t.dy}
            textAnchor="middle"
            fontFamily="'Cormorant Garamond', Georgia, serif"
            fontSize="34"
            fontStyle="italic"
            fontWeight="600"
            fill={t.fill}
            fillOpacity={t.op}
          >
            {mark}
          </text>
        ))}
      </g>
      <ellipse
        cx="36"
        cy="26"
        rx="9"
        ry="4"
        fill="#fff"
        opacity="0.25"
        transform="rotate(-30 36 26)"
      />
    </svg>
  );
}

/** A modern round label sticker: flat colour, white die-cut edge, ring text, a picture in the middle. */
export function StickerSeal({
  color,
  mark,
  image,
}: {
  color: string;
  mark: string;
  image?: string;
}) {
  const id = useId().replace(/:/g, "");
  const url = useImage(image);
  // a picture sticker is plain HTML: an SVG <image> can blank out for a moment
  // in Safari whenever the sticker is moved or animated
  if (image)
    return (
      <span className="sticker-photo" aria-hidden="true">
        {url && <img src={url} alt="" draggable={false} />}
        <span className="sticker-gloss" />
      </span>
    );
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <path id={`ring${id}`} d="M50 50m-37.5 0a37.5 37.5 0 1 1 75 0a37.5 37.5 0 1 1 -75 0" />
        <clipPath id={`face${id}`}>
          <circle cx="50" cy="50" r="44.5" />
        </clipPath>
        <linearGradient id={`gl${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.5" />
          <stop offset="0.4" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.06" />
        </linearGradient>
      </defs>
      <circle cx="50" cy="50" r="48" fill="#fff" />
      {!image && <circle cx="50" cy="50" r="44.5" fill={color} />}
      {image ? (
        url && (
          <image
            href={url}
            x="5.5"
            y="5.5"
            width="89"
            height="89"
            preserveAspectRatio="xMidYMid slice"
            clipPath={`url(#face${id})`}
          />
        )
      ) : (
        <text
          x="50"
          y="59"
          textAnchor="middle"
          fontFamily="Inter, system-ui, sans-serif"
          fontSize="26"
          fontWeight="700"
          letterSpacing="-1"
          fill="#1f1f1f"
        >
          {mark}
        </text>
      )}
      <circle cx="50" cy="50" r="44.5" fill={`url(#gl${id})`} />
    </svg>
  );
}

export function SealArt({
  kind,
  color,
  mark,
  image,
}: {
  kind: string;
  color: string;
  mark: string;
  image?: string;
}) {
  return kind === "wax" ? (
    <WaxSeal color={color} mark={mark} />
  ) : (
    <StickerSeal color={color} mark={mark} image={image} />
  );
}

export function PostageStamp({ text = "ПОЧТА · 1" }: { text?: string }) {
  return (
    <svg viewBox="0 0 80 96" aria-hidden="true" className="stamp-svg">
      <defs>
        <mask id="perf">
          <rect width="80" height="96" fill="#fff" />
          {Array.from({ length: 11 }, (_, i) => (
            <g key={i} fill="#000">
              <circle cx={4 + i * 7.2} cy="0" r="2.6" />
              <circle cx={4 + i * 7.2} cy="96" r="2.6" />
            </g>
          ))}
          {Array.from({ length: 14 }, (_, i) => (
            <g key={i} fill="#000">
              <circle cx="0" cy={3 + i * 7} r="2.6" />
              <circle cx="80" cy={3 + i * 7} r="2.6" />
            </g>
          ))}
        </mask>
      </defs>
      <g mask="url(#perf)">
        <rect width="80" height="96" fill="#fbf6ea" />
        <rect x="7" y="7" width="66" height="70" fill="#9fb7b0" />
        <circle cx="54" cy="26" r="9" fill="#f3d27a" />
        <path d="M7 62L26 38 38 52 50 36 73 62V77H7Z" fill="#46695f" />
        <path d="M7 70Q30 60 73 70V77H7Z" fill="#e9e2cf" />
        <text
          x="40"
          y="89"
          textAnchor="middle"
          fontFamily="'PT Mono', monospace"
          fontSize="8"
          fill="#46695f"
        >
          {text}
        </text>
      </g>
    </svg>
  );
}

export function Postmark({
  ring = "СТУДИЯ · ДЕКАБРЬ · 2026",
  no = "№1",
}: {
  ring?: string;
  no?: string;
}) {
  return (
    <svg viewBox="0 0 160 70" aria-hidden="true" className="postmark-svg">
      <defs>
        <path id="pm-arc" d="M35 35m-24 0a24 24 0 1 1 48 0a24 24 0 1 1 -48 0" />
      </defs>
      <g fill="none" stroke="#3d4b6b" strokeWidth="1.6" opacity="0.62">
        <circle cx="35" cy="35" r="31" />
        <circle cx="35" cy="35" r="18" />
        <path d="M70 18q11-6 22 0t22 0t22 0t22 0M70 30q11-6 22 0t22 0t22 0t22 0M70 42q11-6 22 0t22 0t22 0t22 0M70 54q11-6 22 0t22 0t22 0t22 0" />
      </g>
      <text
        fill="#3d4b6b"
        opacity="0.7"
        fontFamily="'PT Mono', monospace"
        fontSize="7.4"
        letterSpacing="1"
      >
        <textPath href="#pm-arc">{ring ? `${ring} ·` : ""}</textPath>
      </text>
      <text
        x="35"
        y="38.5"
        textAnchor="middle"
        fill="#3d4b6b"
        opacity="0.7"
        fontFamily="'PT Mono', monospace"
        fontSize="9"
      >
        {no}
      </text>
    </svg>
  );
}

export function Pencil() {
  return (
    <svg viewBox="0 0 300 26" aria-hidden="true">
      <path d="M40 4H262V22H40Z" fill="#e3b04b" />
      <path d="M40 4H262V9H40Z" fill="#f1c867" />
      <path d="M40 17H262V22H40Z" fill="#c8922f" />
      <path d="M262 4H286Q296 4 296 13Q296 22 286 22H262Z" fill="#d98a8a" />
      <path d="M256 3H266V23H256Z" fill="#b8b8ae" />
      <path d="M40 4L8 13 40 22Z" fill="#ecd2aa" />
      <path d="M8 13L18 10.2V15.8Z" fill="#3a3530" />
      <text x="120" y="17" fontFamily="'PT Mono', monospace" fontSize="9" fill="#7a5a1d">
        HB · СТУДИЯ
      </text>
    </svg>
  );
}

export function Sprig() {
  return (
    <svg viewBox="0 0 140 220" aria-hidden="true">
      <path d="M70 215Q66 140 74 20" stroke="#8a7a58" strokeWidth="2" fill="none" />
      {Array.from({ length: 9 }, (_, i) => (
        <g key={i}>
          <ellipse
            cx={i % 2 ? 82 : 62}
            cy={40 + i * 15}
            rx="7"
            ry="4"
            fill="#a493b8"
            transform={`rotate(${i % 2 ? 35 : -35} ${i % 2 ? 82 : 62} ${40 + i * 15})`}
          />
          <ellipse
            cx={i % 2 ? 66 : 80}
            cy={46 + i * 15}
            rx="5"
            ry="3"
            fill="#8d7aa6"
            transform={`rotate(${i % 2 ? -30 : 30} ${i % 2 ? 66 : 80} ${46 + i * 15})`}
          />
        </g>
      ))}
      <path
        d="M72 170q-24-10-34-30M72 150q22-6 34-26"
        stroke="#8a9a6a"
        strokeWidth="2"
        fill="none"
      />
    </svg>
  );
}

export function LinerPattern({ kind, color, id }: { kind: string; color: string; id: string }) {
  if (kind === "stripes")
    return (
      <pattern
        id={id}
        width="14"
        height="14"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(35)"
      >
        <rect width="14" height="14" fill={color} />
        <rect width="6" height="14" fill="#fff" opacity="0.22" />
      </pattern>
    );
  if (kind === "dots")
    return (
      <pattern id={id} width="16" height="16" patternUnits="userSpaceOnUse">
        <rect width="16" height="16" fill={color} />
        <circle cx="4" cy="4" r="2" fill="#fff" opacity="0.35" />
        <circle cx="12" cy="12" r="2" fill="#fff" opacity="0.35" />
      </pattern>
    );
  if (kind === "botanical")
    return (
      <pattern id={id} width="48" height="48" patternUnits="userSpaceOnUse">
        <rect width="48" height="48" fill={color} />
        <g
          fill="none"
          stroke="#f4ead4"
          strokeOpacity="0.45"
          strokeWidth="1.1"
          strokeLinecap="round"
        >
          <path d="M8 40Q14 26 24 18M14 30q-6-2-8-8q6 0 8 8M19 23q-2-7 2-11q3 5-2 11M18 26q6 0 10-5q-6-2-10 5" />
          <path d="M34 14q4 6 0 12M34 20q4-2 8 0M34 22q-4-2-8 0" />
          <circle cx="40" cy="38" r="1.5" fill="#f4ead4" fillOpacity="0.45" />
          <circle cx="6" cy="8" r="1.2" fill="#f4ead4" fillOpacity="0.45" />
        </g>
      </pattern>
    );
  return (
    <pattern id={id} width="10" height="10" patternUnits="userSpaceOnUse">
      <rect width="10" height="10" fill={color} />
    </pattern>
  );
}
