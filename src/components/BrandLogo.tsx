/* eslint-disable react/prop-types */
import React, { useId } from 'react';

interface Props {
  size?: number;
  className?: string;
}

/** C · 电路 X 品牌标识，与 src-tauri/icons 的图标同源。小尺寸自动切简化版。 */
export const BrandLogo: React.FC<Props> = ({ size = 28, className }) => {
  const compact = size <= 32;
  const trace = compact ? 17 : 10;
  const frame = compact ? 6 : 3;
  const diamond = compact ? 10 : 5;
  const dot = compact ? 10 : 7;
  const cyan = 'var(--logo-cyan, #22d3ee)';
  const hi = 'var(--logo-hi, #67e8f9)';
  // 每实例唯一 id，避免多个 logo 共用同一个渐变导致变量覆盖失效
  const uid = useId().replace(/:/g, '');
  const bgId = `brand-bg-${uid}`;
  const cyId = `brand-cy-${uid}`;

  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 256 256"
      aria-hidden
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--logo-bg1, #0b1a2b)" />
          <stop offset="1" stopColor="var(--logo-bg2, #040912)" />
        </linearGradient>
        <linearGradient id={cyId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={hi} />
          <stop offset="1" stopColor={cyan} />
        </linearGradient>
      </defs>
      <rect
        x="14"
        y="14"
        width="228"
        height="228"
        rx="40"
        fill={compact ? 'var(--logo-bg2, #040912)' : `url(#${bgId})`}
        stroke={cyan}
        strokeWidth={frame}
        strokeOpacity=".9"
      />
      {!compact && (
        <g fill="none" stroke={hi} strokeWidth="3" strokeOpacity=".75">
          <path d="M32 64 V32 H64" />
          <path d="M192 32 H224 V64" />
          <path d="M224 192 V224 H192" />
          <path d="M64 224 H32 V192" />
        </g>
      )}
      <g
        fill="none"
        stroke={`url(#${cyId})`}
        strokeWidth={trace}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M52 52 H78 L114 88" />
        <path d="M204 52 H178 L142 88" />
        <path d="M52 204 H78 L114 168" />
        <path d="M204 204 H178 L142 168" />
      </g>
      {!compact && (
        <g fill="var(--logo-bg2, #040912)" stroke={hi} strokeWidth="4">
          <circle cx="52" cy="52" r="8" />
          <circle cx="204" cy="52" r="8" />
          <circle cx="52" cy="204" r="8" />
          <circle cx="204" cy="204" r="8" />
        </g>
      )}
      <path
        d="M128 96 L160 128 L128 160 L96 128 Z"
        fill="var(--logo-bg2, #040912)"
        stroke={`url(#${cyId})`}
        strokeWidth={diamond}
      />
      <circle cx="128" cy="128" r={dot} fill={hi} />
    </svg>
  );
};
