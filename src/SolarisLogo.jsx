import React, { useId } from "react";

export default function SolarisLogo({ size = 30, className = "" }) {
  const uid = useId().replace(/:/g, "");
  const id = (name) => `solaris-${name}-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id("bg")} x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0%" stopColor="#1B1B22" />
          <stop offset="100%" stopColor="#0B0B0F" />
        </linearGradient>
        <radialGradient id={id("glow")} cx="50%" cy="48%" r="46%">
          <stop offset="0%" stopColor="#FF8C38" stopOpacity="0.34" />
          <stop offset="55%" stopColor="#D94226" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#0B0B0F" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id("f1")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFF8D6" />
          <stop offset="100%" stopColor="#FFD063" />
        </linearGradient>
        <linearGradient id={id("f2")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFC24C" />
          <stop offset="100%" stopColor="#F27A29" />
        </linearGradient>
        <linearGradient id={id("f3")} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#FFA933" />
          <stop offset="100%" stopColor="#E85A24" />
        </linearGradient>
        <linearGradient id={id("f4")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#E34B22" />
          <stop offset="100%" stopColor="#9E231D" />
        </linearGradient>
        <linearGradient id={id("f5")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#D44820" />
          <stop offset="100%" stopColor="#851E19" />
        </linearGradient>
        <linearGradient id={id("f6")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#7A1A1D" />
          <stop offset="100%" stopColor="#3E0B10" />
        </linearGradient>
        <linearGradient id={id("ridge")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFF9DC" stopOpacity="0.68" />
          <stop offset="55%" stopColor="#FFD48A" stopOpacity="0.38" />
          <stop offset="100%" stopColor="#FF9A5C" stopOpacity="0.12" />
        </linearGradient>
        <clipPath id={id("tile")}>
          <rect x="0" y="0" width="512" height="512" rx="116" />
        </clipPath>
      </defs>

      <g clipPath={`url(#${id("tile")})`}>
        <rect x="0" y="0" width="512" height="512" fill={`url(#${id("bg")})`} />
        <rect x="0" y="0" width="512" height="512" fill={`url(#${id("glow")})`} />

        <g transform="translate(256,256) scale(1.06) translate(-256,-256)">
          <polygon points="256,86 240,214 166,202" fill={`url(#${id("f1")})`} />
          <polygon points="256,86 346,196 240,214" fill={`url(#${id("f2")})`} />
          <polygon points="166,202 240,214 270,308 184,332" fill={`url(#${id("f3")})`} />
          <polygon points="240,214 346,196 336,326 270,308" fill={`url(#${id("f4")})`} />
          <polygon points="184,332 270,308 256,426" fill={`url(#${id("f5")})`} />
          <polygon points="270,308 336,326 256,426" fill={`url(#${id("f6")})`} />

          <polyline
            points="256,86 240,214 270,308 256,426"
            fill="none"
            stroke={`url(#${id("ridge")})`}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <line x1="166" y1="202" x2="240" y2="214" stroke="#FFF7D6" strokeWidth="1.8" opacity="0.45" />
          <line x1="240" y1="214" x2="346" y2="196" stroke="#FFD68A" strokeWidth="1.6" opacity="0.30" />
        </g>
      </g>

      <rect
        x="2"
        y="2"
        width="508"
        height="508"
        rx="114"
        fill="none"
        stroke="rgba(255,220,175,0.18)"
        strokeWidth="4"
      />
    </svg>
  );
}
