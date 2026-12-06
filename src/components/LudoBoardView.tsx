/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Classic 15x15 Cross-Shaped 4-Color Ludo Board Renderer
 * Clean Ivory & Traditional Red/Green/Yellow/Blue Board Design
 */

import React from 'react';
import {
  LudoGameState,
  PlayerColor,
  getTokenBoardCoord,
  LudoToken,
} from '../engine/ludoEngine';

interface LudoBoardViewProps {
  gameState: LudoGameState;
  localPlayerColor?: PlayerColor | null;
  onSelectToken: (tokenId: number) => void;
}

const COLOR_PALETTE: Record<
  PlayerColor,
  { bg: string; border: string; tokenFill: string; tokenRing: string; text: string }
> = {
  RED: {
    bg: '#DC2626',
    border: '#991B1B',
    tokenFill: '#EF4444',
    tokenRing: '#FEE2E2',
    text: '#991B1B',
  },
  GREEN: {
    bg: '#16A34A',
    border: '#166534',
    tokenFill: '#22C55E',
    tokenRing: '#DCFCE7',
    text: '#166534',
  },
  YELLOW: {
    bg: '#EAB308',
    border: '#A16207',
    tokenFill: '#FACC15',
    tokenRing: '#FEF9C3',
    text: '#854D0E',
  },
  BLUE: {
    bg: '#2563EB',
    border: '#1E40AF',
    tokenFill: '#3B82F6',
    tokenRing: '#DBEAFE',
    text: '#1E40AF',
  },
};

const STAR_COORDS = new Set([
  '6,1',
  '2,6',
  '1,8',
  '6,12',
  '8,13',
  '12,8',
  '13,6',
  '8,2',
]);

function getCellColor(r: number, c: number): string {
  // Red start & home stretch
  if (r === 6 && c === 1) return '#DC2626';
  if (r === 7 && c >= 1 && c <= 5) return '#DC2626';

  // Green start & home stretch
  if (r === 1 && c === 8) return '#16A34A';
  if (c === 7 && r >= 1 && r <= 5) return '#16A34A';

  // Yellow start & home stretch
  if (r === 8 && c === 13) return '#EAB308';
  if (r === 7 && c >= 9 && c <= 13) return '#EAB308';

  // Blue start & home stretch
  if (r === 13 && c === 6) return '#2563EB';
  if (c === 7 && r >= 9 && r <= 13) return '#2563EB';

  return '#FFFDF9';
}

export const LudoBoardView: React.FC<LudoBoardViewProps> = ({
  gameState,
  localPlayerColor,
  onSelectToken,
}) => {
  const activePlayer = gameState.players[gameState.activeColorIndex];
  const canLocalPlayerMove =
    gameState.turnPhase === 'WAITING_FOR_MOVE' &&
    activePlayer &&
    !activePlayer.isAI &&
    (!localPlayerColor || localPlayerColor === activePlayer.color);

  const allTokens: Array<{
    token: LudoToken;
    coord: [number, number];
    isMovable: boolean;
    key: string;
  }> = [];

  const coordGroups = new Map<string, number>();

  for (const player of gameState.players) {
    for (const token of player.tokens) {
      const coord = getTokenBoardCoord(token);
      const groupKey = `${coord[0].toFixed(1)},${coord[1].toFixed(1)}`;
      coordGroups.set(groupKey, (coordGroups.get(groupKey) || 0) + 1);
      const isMovable =
        Boolean(canLocalPlayerMove) &&
        player.color === activePlayer.color &&
        gameState.validTokenIds.includes(token.id);

      allTokens.push({
        token,
        coord,
        isMovable,
        key: `${player.color}-${token.id}`,
      });
    }
  }

  const groupSeenIndex = new Map<string, number>();

  const trackCells: React.ReactNode[] = [];
  for (let r = 0; r < 15; r++) {
    for (let c = 0; c < 15; c++) {
      const inTopLeftYard = r < 6 && c < 6;
      const inTopRightYard = r < 6 && c >= 9;
      const inBottomRightYard = r >= 9 && c >= 9;
      const inBottomLeftYard = r >= 9 && c < 6;
      const inCenterHome = r >= 6 && r <= 8 && c >= 6 && c <= 8;

      if (
        inTopLeftYard ||
        inTopRightYard ||
        inBottomRightYard ||
        inBottomLeftYard ||
        inCenterHome
      ) {
        continue;
      }

      const bg = getCellColor(r, c);
      const isStar = STAR_COORDS.has(`${r},${c}`);

      trackCells.push(
        <div
          key={`cell-${r}-${c}`}
          style={{
            gridRowStart: r + 1,
            gridColumnStart: c + 1,
            backgroundColor: bg,
          }}
          className="border-[0.5px] border-[#C8BFA8] flex items-center justify-center relative select-none"
        >
          {isStar && (
            <span
              className={`text-[11px] sm:text-sm leading-none font-bold ${
                bg === '#FFFDF9' ? 'text-amber-600' : 'text-white drop-shadow-sm'
              }`}
            >
              ★
            </span>
          )}
        </div>
      );
    }
  }

  const renderCornerYard = (
    color: PlayerColor,
    rowStart: number,
    colStart: number
  ) => {
    const palette = COLOR_PALETTE[color];
    const player = gameState.players.find((p) => p.color === color);
    const isCurrentTurn =
      activePlayer?.color === color && gameState.turnPhase !== 'WAITING_FOR_PLAYERS';

    return (
      <div
        key={`yard-${color}`}
        style={{
          gridRow: `${rowStart} / span 6`,
          gridColumn: `${colStart} / span 6`,
          backgroundColor: palette.bg,
        }}
        className={`p-2 sm:p-3 flex flex-col items-center justify-center relative border-2 transition-all ${
          isCurrentTurn
            ? 'border-amber-300 ring-2 ring-amber-400/80 z-10'
            : 'border-[#5C4D3C]'
        }`}
      >
        <div className="w-full h-full bg-[#FFFDF9] rounded-2xl p-2 sm:p-3 grid grid-cols-2 grid-rows-2 gap-2 sm:gap-3 place-items-center shadow-inner border border-black/15">
          {[0, 1, 2, 3].map((slotId) => (
            <div
              key={slotId}
              style={{ backgroundColor: `${palette.bg}18`, borderColor: palette.bg }}
              className="w-7 h-7 sm:w-9 sm:h-9 rounded-full border-2 shadow-inner"
            />
          ))}
        </div>

        {player && (
          <div className="absolute bottom-0.5 left-1 right-1 text-center pointer-events-none">
            <span className="inline-block px-2 py-0.5 bg-white/95 text-slate-900 border border-black/15 text-[9px] sm:text-[10px] font-semibold rounded shadow-sm truncate max-w-full">
              {player.name}
            </span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="w-full max-w-[450px] aspect-square mx-auto relative rounded-2xl overflow-hidden shadow-[0_10px_30px_rgba(30,41,59,0.18)] border-4 border-[#6B5744] bg-[#FFFDF9]">
      <div
        className="w-full h-full grid"
        style={{
          gridTemplateColumns: 'repeat(15, minmax(0, 1fr))',
          gridTemplateRows: 'repeat(15, minmax(0, 1fr))',
        }}
      >
        {renderCornerYard('RED', 1, 1)}
        {renderCornerYard('GREEN', 1, 10)}
        {renderCornerYard('YELLOW', 10, 10)}
        {renderCornerYard('BLUE', 10, 1)}

        {trackCells}

        {/* Center 3x3 Finish Triangles */}
        <div
          style={{ gridRow: '7 / span 3', gridColumn: '7 / span 3' }}
          className="relative border-2 border-[#5C4D3C] overflow-hidden bg-[#FFFDF9]"
        >
          <svg viewBox="0 0 100 100" className="w-full h-full block">
            <polygon points="0,0 50,50 0,100" fill="#DC2626" stroke="#5C4D3C" strokeWidth="1.5" />
            <polygon points="0,0 100,0 50,50" fill="#16A34A" stroke="#5C4D3C" strokeWidth="1.5" />
            <polygon points="100,0 100,100 50,50" fill="#EAB308" stroke="#5C4D3C" strokeWidth="1.5" />
            <polygon points="0,100 100,100 50,50" fill="#2563EB" stroke="#5C4D3C" strokeWidth="1.5" />
            <circle cx="50" cy="50" r="15" fill="#FFFDF9" stroke="#B45309" strokeWidth="2" />
            <text
              x="50"
              y="54"
              textAnchor="middle"
              fill="#B45309"
              fontSize="12"
              fontWeight="bold"
            >
              ★
            </text>
          </svg>
        </div>
      </div>

      {/* Smooth Token Overlay */}
      <div className="absolute inset-0 pointer-events-none">
        {allTokens.map(({ token, coord, isMovable, key }) => {
          const groupKey = `${coord[0].toFixed(1)},${coord[1].toFixed(1)}`;
          const groupTotal = coordGroups.get(groupKey) || 1;
          const idxInGroup = groupSeenIndex.get(groupKey) || 0;
          groupSeenIndex.set(groupKey, idxInGroup + 1);

          let offsetX = 0;
          let offsetY = 0;
          if (groupTotal > 1) {
            const angle = (idxInGroup / groupTotal) * Math.PI * 2;
            offsetX = Math.cos(angle) * 1.15;
            offsetY = Math.sin(angle) * 1.15;
          }

          const topPct = ((coord[0] + 0.5) / 15) * 100 + offsetY;
          const leftPct = ((coord[1] + 0.5) / 15) * 100 + offsetX;
          const palette = COLOR_PALETTE[token.color];

          return (
            <button
              key={key}
              type="button"
              disabled={!isMovable}
              onClick={() => isMovable && onSelectToken(token.id)}
              style={{
                top: `${topPct}%`,
                left: `${leftPct}%`,
                backgroundColor: palette.tokenFill,
                borderColor: isMovable ? '#FEF08A' : '#FFFFFF',
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 w-[5.6%] h-[5.6%] rounded-full border-2 shadow-[0_3px_6px_rgba(15,23,42,0.45)] transition-transform duration-200 flex items-center justify-center ${
                isMovable
                  ? 'pointer-events-auto cursor-pointer scale-125 z-30 ring-4 ring-amber-400 animate-bounce'
                  : 'z-10'
              }`}
              title={`${token.color} Token #${token.id + 1}`}
            >
              <span className="w-[45%] h-[45%] rounded-full bg-white/85 block shadow-sm" />
            </button>
          );
        })}
      </div>
    </div>
  );
};
