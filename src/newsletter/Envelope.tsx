import { forwardRef, useId } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { LinerPattern, Postmark, PostageStamp, SealArt } from "./art";
import type { Scene } from "./scene";
import { ENV_H, ENVELOPE_TEXT_DEFAULTS, ENV_W } from "./scene";

/* The envelope itself: a small CSS 3D object made of flat layers.
 *   address face (back of the object) · interior with liner · contents ·
 *   pocket · flap (two-sided) · wax seal                                    */

const FLAP_H = 188;
const FLAP = "M0 0H440L248 168Q220 190 192 168Z";
const POCKET = "M0 0L204 161Q220 174 236 161L440 0V290H0Z";

function PaperNoise({ id, opacity = 0.35 }: { id: string; opacity?: number }) {
  return (
    <filter id={id} x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" seed="11" result="n" />
      <feColorMatrix
        in="n"
        type="matrix"
        values={`0 0 0 0 0.35  0 0 0 0 0.27  0 0 0 0 0.18  0 0 0 ${opacity} 0`}
      />
      <feComposite in2="SourceGraphic" operator="in" />
    </filter>
  );
}

export type EnvelopeProps = {
  scene: Scene;
  u: number;
  phase: "sealed" | "opening" | "open";
  sealOn: boolean;
  children?: ReactNode;
  sealRef?: Ref<HTMLButtonElement>;
  flapRef?: Ref<HTMLDivElement>;
  onSealPointerDown?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onSealKey?: (e: React.KeyboardEvent<HTMLButtonElement>) => void;
  onSealHover?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  interactive?: boolean;
};

export const Envelope = forwardRef(function Envelope(
  {
    scene,
    u,
    phase,
    sealOn,
    children,
    sealRef,
    flapRef,
    onSealPointerDown,
    onSealKey,
    onSealHover,
    interactive = true,
  }: EnvelopeProps,
  ref: Ref<HTMLDivElement>,
) {
  const uid = useId().replace(/:/g, "");
  const env = scene.envelope;
  const style = {
    width: ENV_W * u,
    height: ENV_H * u,
    "--u": `${u}px`,
    "--env": env.color,
    "--env-ink": env.ink,
  } as CSSProperties;
  const liner = <LinerPattern kind={env.liner} color={env.linerColor} id={`lp${uid}`} />;

  return (
    <div className={`env phase-${phase}`} style={style} ref={ref}>
      {/* paper edges, so the envelope reads as one sheet when turned side-on */}
      {phase === "sealed" && (
        <>
          <span className="env-edge env-edge-l" aria-hidden="true" />
          <span className="env-edge env-edge-r" aria-hidden="true" />
        </>
      )}
      {/* address side: what you see when the envelope is turned over */}
      <div className="env-layer env-address" aria-hidden="true">
        <svg className="env-svg" viewBox="0 0 440 290" preserveAspectRatio="none">
          <defs>
            <PaperNoise id={`na${uid}`} />
          </defs>
          <rect width="440" height="290" fill={env.color} />
          <rect width="440" height="290" fill={env.color} filter={`url(#na${uid})`} />
          <g className="airmail">
            {Array.from({ length: 30 }, (_, i) => (
              <g key={i}>
                <path
                  d={`M${i * 30 - 6} 0l10 0l-12 9l-10 0Z`}
                  fill={i % 2 ? "#3d5a8a" : "#b8433a"}
                  opacity="0.8"
                />
                <path
                  d={`M${i * 30 - 6} 290l10 0l-12 -9l-10 0Z`}
                  fill={i % 2 ? "#3d5a8a" : "#b8433a"}
                  opacity="0.8"
                />
              </g>
            ))}
          </g>
        </svg>
        <div className="address-from">
          <small>от кого</small>
          {env.from}
        </div>
        <div className="address-to">
          <small>кому</small>
          <span>{env.to}</span>
        </div>
        <div className="address-stamp">
          <PostageStamp text={env.stampText ?? ENVELOPE_TEXT_DEFAULTS.stampText} />
        </div>
        <div className="address-postmark">
          <Postmark
            ring={env.postmark ?? ENVELOPE_TEXT_DEFAULTS.postmark}
            no={env.postmarkNo ?? ENVELOPE_TEXT_DEFAULTS.postmarkNo}
          />
        </div>
        {(env.rubber ?? ENVELOPE_TEXT_DEFAULTS.rubber) && (
          <div className="address-rubber">{env.rubber ?? ENVELOPE_TEXT_DEFAULTS.rubber}</div>
        )}
      </div>

      <div className="env-layer env-interior" aria-hidden="true">
        <svg className="env-svg" viewBox="0 0 440 290" preserveAspectRatio="none">
          <defs>
            {liner}
            <linearGradient id={`is${uid}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#000" stopOpacity="0.28" />
              <stop offset="0.5" stopColor="#000" stopOpacity="0.08" />
              <stop offset="1" stopColor="#000" stopOpacity="0.35" />
            </linearGradient>
          </defs>
          <rect width="440" height="290" fill={`url(#lp${uid})`} />
          <rect width="440" height="290" fill={`url(#is${uid})`} />
        </svg>
      </div>

      <div className="env-layer env-contents">{phase !== "sealed" && children}</div>

      <div className="env-layer env-pocket" aria-hidden="true">
        <svg className="env-svg" viewBox="0 0 440 290" preserveAspectRatio="none">
          <defs>
            <PaperNoise id={`np${uid}`} />
            <linearGradient id={`ps${uid}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#fff" stopOpacity="0.18" />
              <stop offset="1" stopColor="#000" stopOpacity="0.08" />
            </linearGradient>
          </defs>
          <path d={POCKET} fill={env.color} />
          <path d={POCKET} fill={env.color} filter={`url(#np${uid})`} />
          <path d="M0 290L196 166Q220 156 244 166L440 290Z" fill="#000" opacity="0.045" />
          <path d="M0 290L196 166Q220 156 244 166L440 290Z" fill={`url(#ps${uid})`} />
          <path
            d="M1 2L204 161Q220 174 236 161L439 2"
            fill="none"
            stroke="#fff"
            strokeOpacity="0.55"
            strokeWidth="1.4"
          />
          <path
            d="M2 288L196 166Q220 156 244 166L438 288"
            fill="none"
            stroke="#000"
            strokeOpacity="0.08"
            strokeWidth="1.2"
          />
        </svg>
      </div>

      <div className="env-flap" ref={flapRef} style={{ height: FLAP_H * u }}>
        <div className="flap-face flap-out">
          <svg className="env-svg" viewBox={`0 0 440 ${FLAP_H}`} preserveAspectRatio="none">
            <defs>
              <PaperNoise id={`nf${uid}`} />
              <linearGradient id={`fs${uid}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="#000" stopOpacity="0.1" />
                <stop offset="0.25" stopColor="#fff" stopOpacity="0.12" />
                <stop offset="1" stopColor="#fff" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={FLAP} fill={env.color} />
            <path d={FLAP} fill={env.color} filter={`url(#nf${uid})`} />
            <path d={FLAP} fill={`url(#fs${uid})`} />
            <path
              d="M1 1L192 168Q220 190 248 168L439 1"
              fill="none"
              stroke="#000"
              strokeOpacity="0.12"
              strokeWidth="1.2"
            />
          </svg>
          <span className="flap-shadow" />
        </div>
        <div className="flap-face flap-in">
          <svg className="env-svg" viewBox={`0 0 440 ${FLAP_H}`} preserveAspectRatio="none">
            <defs>{liner}</defs>
            <path d={FLAP} fill={env.color} />
            <path d="M14 0H426L244 154Q220 172 196 154Z" fill={`url(#lp${uid})`} />
          </svg>
        </div>
      </div>

      {sealOn && (
        <button
          type="button"
          className={`env-seal seal-${env.seal}`}
          ref={sealRef}
          tabIndex={interactive ? 0 : -1}
          aria-label={
            env.seal === "wax"
              ? "Сорвать восковую печать и открыть конверт"
              : "Отклеить наклейку и открыть конверт"
          }
          onPointerDown={onSealPointerDown}
          onPointerEnter={onSealHover}
          onPointerLeave={onSealHover}
          onKeyDown={onSealKey}
        >
          <span className="seal-body">
            {env.seal === "wax" ? (
              <SealArt kind="wax" color={env.sealColor} mark={env.sealMark} />
            ) : (
              <span className="peel">
                <span className="peel-stuck">
                  <SealArt
                    kind="sticker"
                    color={env.sealColor}
                    mark={env.sealMark}
                    image={env.sealImage}
                  />
                  <span className="peel-shade" />
                </span>
                <span className="peel-flap">
                  <span className="peel-flap-inner">
                    <span className="peel-back" />
                  </span>
                </span>
              </span>
            )}
          </span>
        </button>
      )}
    </div>
  );
});
