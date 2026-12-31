import React from 'react';
import { motion } from 'framer-motion';
import type { CarSnapshot, Direction } from '../../types/simulation';

interface CarSpriteProps {
  car: CarSnapshot;
  x: number;
  y: number;
  isCrossing?: boolean;
  targetX?: number;
  targetY?: number;
  crossingDurationS?: number;
  isPaused?: boolean;
}

const ROTATION_BY_DIRECTION: Record<Direction, number> = {
  NORTH: 180, // heading south (down)
  SOUTH: 0,   // heading north (up)
  EAST: 270,  // heading west (left)
  WEST: 90,   // heading east (right)
};

export const CarSprite: React.FC<CarSpriteProps> = ({
  car,
  x,
  y,
  isCrossing = false,
  targetX,
  targetY,
  crossingDurationS = 1.4,
  isPaused = false,
}) => {
  const rotation = ROTATION_BY_DIRECTION[car.direction];
  const shortLabel = car.car_id.replace('CAR-', '#');

  return (
    <motion.g
      initial={{ x, y, opacity: 0, scale: 0.85 }}
      animate={{
        x: isCrossing && targetX !== undefined ? targetX : x,
        y: isCrossing && targetY !== undefined ? targetY : y,
        opacity: 1,
        scale: isCrossing ? 1.05 : 1,
      }}
      exit={{ opacity: 0, scale: 0.7 }}
      transition={
        isCrossing
          ? {
              duration: isPaused ? 9999 : Math.max(0.35, crossingDurationS),
              ease: 'easeInOut',
            }
          : {
              type: 'spring',
              stiffness: 220,
              damping: 22,
            }
      }
    >
      <g transform={`rotate(${rotation})`}>
        {/* Soft underglow when occupying critical section */}
        {isCrossing && (
          <rect
            x={-16}
            y={-24}
            width={32}
            height={48}
            rx={10}
            fill={car.color}
            opacity={0.22}
          />
        )}

        {/* Wheels */}
        <rect x={-13} y={-14} width={3} height={8} rx={1} fill="#0f172a" />
        <rect x={10} y={-14} width={3} height={8} rx={1} fill="#0f172a" />
        <rect x={-13} y={6} width={3} height={8} rx={1} fill="#0f172a" />
        <rect x={10} y={6} width={3} height={8} rx={1} fill="#0f172a" />

        {/* Car body */}
        <rect
          x={-11}
          y={-18}
          width={22}
          height={36}
          rx={6}
          fill={car.color}
          stroke="#0f172a"
          strokeWidth={1.5}
        />

        {/* Windshield & rear window */}
        <rect x={-8} y={-11} width={16} height={8} rx={2.5} fill="#0f172a" opacity={0.85} />
        <rect x={-7} y={7} width={14} height={6} rx={2} fill="#0f172a" opacity={0.75} />

        {/* Roof highlight */}
        <rect x={-7} y={-2} width={14} height={8} rx={2} fill="#ffffff" opacity={0.22} />

        {/* Headlights (front is -Y when rotation=0) */}
        <rect x={-8} y={-18.5} width={4} height={2.5} rx={1} fill="#fef08a" />
        <rect x={4} y={-18.5} width={4} height={2.5} rx={1} fill="#fef08a" />

        {/* Taillights */}
        <rect x={-8} y={16} width={4} height={2} rx={1} fill="#ef4444" />
        <rect x={4} y={16} width={4} height={2} rx={1} fill="#ef4444" />
      </g>

      {/* Upright Car ID pill */}
      <g transform="translate(0, -25)">
        <rect
          x={-20}
          y={-8}
          width={40}
          height={15}
          rx={4}
          fill="#020617"
          fillOpacity={0.88}
          stroke={isCrossing ? '#22d3ee' : '#334155'}
          strokeWidth={1}
        />
        <text
          x={0}
          y={2.5}
          textAnchor="middle"
          fill={isCrossing ? '#67e8f9' : '#e2e8f0'}
          fontSize="8.5"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          fontWeight="700"
        >
          {shortLabel}
        </text>
      </g>
    </motion.g>
  );
};
