import React from 'react';
import type { Direction, SignalColor } from '../../types/simulation';

interface TrafficSignalPodProps {
  direction: Direction;
  color: SignalColor;
  x: number;
  y: number;
  isPointer?: boolean;
}

export const TrafficSignalPod: React.FC<TrafficSignalPodProps> = ({
  direction,
  color,
  x,
  y,
  isPointer = false,
}) => {
  return (
    <g transform={`translate(${x}, ${y})`}>
      {/* Signal housing */}
      <rect
        x={0}
        y={0}
        width={24}
        height={58}
        rx={6}
        fill="#0f172a"
        stroke={isPointer ? '#22d3ee' : '#334155'}
        strokeWidth={isPointer ? 1.8 : 1.2}
      />

      {/* Red lamp */}
      <circle
        cx={12}
        cy={12}
        r={5.5}
        fill={color === 'RED' ? '#ef4444' : '#450a0a'}
        stroke="#1e293b"
        strokeWidth={1}
      />
      {color === 'RED' && (
        <circle cx={12} cy={12} r={8.5} fill="#ef4444" opacity={0.25} />
      )}

      {/* Yellow lamp */}
      <circle
        cx={12}
        cy={29}
        r={5.5}
        fill={color === 'YELLOW' ? '#f59e0b' : '#451a03'}
        stroke="#1e293b"
        strokeWidth={1}
      />
      {color === 'YELLOW' && (
        <circle cx={12} cy={29} r={8.5} fill="#f59e0b" opacity={0.28} />
      )}

      {/* Green lamp */}
      <circle
        cx={12}
        cy={46}
        r={5.5}
        fill={color === 'GREEN' ? '#10b981' : '#052e16'}
        stroke="#1e293b"
        strokeWidth={1}
      />
      {color === 'GREEN' && (
        <circle cx={12} cy={46} r={9} fill="#10b981" opacity={0.32} />
      )}

      {/* Direction tag */}
      <text
        x={12}
        y={-5}
        textAnchor="middle"
        fill={color === 'GREEN' ? '#34d399' : '#94a3b8'}
        fontSize="8.5"
        fontWeight="700"
        fontFamily="ui-monospace, monospace"
      >
        {direction[0]}
      </text>
    </g>
  );
};
