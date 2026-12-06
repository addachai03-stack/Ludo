/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Original Classic Ludo Rules Engine (Shared by Client Offline Mode & Server Authoritative Multiplayer)
 */

export type PlayerColor = 'RED' | 'GREEN' | 'YELLOW' | 'BLUE';

export interface LudoToken {
  id: number; // 0, 1, 2, 3
  color: PlayerColor;
  /**
   * -1 = In Home Yard
   * 0..50 = On 52-square main perimeter track (relative to color start)
   * 51..55 = Inside 5-square colored Home Stretch
   * 56 = Reached Center Home Finish Triangle
   */
  step: number;
}

export interface LudoPlayer {
  color: PlayerColor;
  name: string;
  isAI: boolean;
  isConnected: boolean;
  isReady: boolean;
  sessionId?: string;
  deviceId?: string;
  tokens: LudoToken[];
  finishedCount: number;
  rank?: number; // 1st, 2nd, 3rd, 4th
}

export type TurnPhase = 'WAITING_FOR_PLAYERS' | 'WAITING_FOR_ROLL' | 'WAITING_FOR_MOVE' | 'GAME_OVER';

export interface LudoMoveEvent {
  id: string;
  timestamp: number;
  playerColor: PlayerColor;
  playerName: string;
  diceValue: number;
  tokenId: number | null;
  fromStep: number | null;
  toStep: number | null;
  capturedTokens: { color: PlayerColor; tokenId: number }[];
  bonusTurn: boolean;
  reason: string;
  source: 'PLAYER' | 'AI' | 'CONTROLLER_INJECT';
}

export interface LudoGameState {
  roomId: string;
  mode: 'OFFLINE_PASS' | 'OFFLINE_AI' | 'ONLINE_MULTIPLAYER';
  playerCount: 2 | 4;
  players: LudoPlayer[];
  activeColorIndex: number;
  turnPhase: TurnPhase;
  currentDice: number | null;
  consecutiveSixes: number;
  validTokenIds: number[];
  winnerOrder: PlayerColor[];
  lastEvent: LudoMoveEvent | null;
  moveLog: LudoMoveEvent[];
  turnDeadline: number;
  createdAt: number;
  updatedAt: number;
  boundControllerId?: string | null;
}

// Track start offsets on the 52-square perimeter (0..51)
export const COLOR_START_INDEX: Record<PlayerColor, number> = {
  RED: 0,
  GREEN: 13,
  YELLOW: 26,
  BLUE: 39,
};

// All 8 safe squares on the 52-square global track (4 color starts + 4 star squares)
export const SAFE_TRACK_INDICES: ReadonlySet<number> = new Set([
  0, 8, 13, 21, 26, 34, 39, 47,
]);

// 52-square clockwise perimeter coordinates on a 15x15 grid [row, col]
export const MAIN_TRACK_COORDS: ReadonlyArray<[number, number]> = [
  // Red bottom-left arm (going right)
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  // Top-center arm (going up)
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  // Top turn
  [0, 7],
  // Top-center arm (going down - Green start at index 13 = [1,8])
  [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  // Right arm (going right)
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  // Right turn
  [7, 14],
  // Right arm (going left - Yellow start at index 26 = [8,13])
  [8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  // Bottom-center arm (going down)
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  // Bottom turn
  [14, 7],
  // Bottom-center arm (going up - Blue start at index 39 = [13,6])
  [14, 6], [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  // Left arm (going left)
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  // Left turn
  [7, 0], [6, 0],
];

// 5-square Home Stretch coordinates for each color (steps 51..55)
export const HOME_STRETCH_COORDS: Record<PlayerColor, ReadonlyArray<[number, number]>> = {
  RED: [
    [7, 1], [7, 2], [7, 3], [7, 4], [7, 5],
  ],
  GREEN: [
    [1, 7], [2, 7], [3, 7], [4, 7], [5, 7],
  ],
  YELLOW: [
    [7, 13], [7, 12], [7, 11], [7, 10], [7, 9],
  ],
  BLUE: [
    [13, 7], [12, 7], [11, 7], [10, 7], [9, 7],
  ],
};

// Home Yard base positions on the 15x15 grid for each color's 4 tokens
export const YARD_SLOT_COORDS: Record<PlayerColor, ReadonlyArray<[number, number]>> = {
  RED: [
    [1.8, 1.8], [1.8, 3.2], [3.2, 1.8], [3.2, 3.2],
  ],
  GREEN: [
    [1.8, 10.8], [1.8, 12.2], [3.2, 10.8], [3.2, 12.2],
  ],
  YELLOW: [
    [10.8, 10.8], [10.8, 12.2], [12.2, 10.8], [12.2, 12.2],
  ],
  BLUE: [
    [10.8, 1.8], [10.8, 3.2], [12.2, 1.8], [12.2, 3.2],
  ],
};

// Finish triangle coordinates on the 15x15 grid (step === 56)
export const FINISH_COORDS: Record<PlayerColor, [number, number]> = {
  RED: [7, 6.15],
  GREEN: [6.15, 7],
  YELLOW: [7, 7.85],
  BLUE: [7.85, 7],
};

/**
 * Convert a token's relative step (-1..56) to its global track index (0..51) if on main track.
 */
export function getGlobalTrackIndex(color: PlayerColor, step: number): number | null {
  if (step < 0 || step > 50) return null;
  return (COLOR_START_INDEX[color] + step) % 52;
}

/**
 * Get the [row, col] coordinate (0..14) on the 15x15 Ludo board for any token.
 */
export function getTokenBoardCoord(token: LudoToken): [number, number] {
  if (token.step === -1) {
    return YARD_SLOT_COORDS[token.color][token.id] || [1.8, 1.8];
  }
  if (token.step >= 0 && token.step <= 50) {
    const globalIdx = getGlobalTrackIndex(token.color, token.step)!;
    return MAIN_TRACK_COORDS[globalIdx];
  }
  if (token.step >= 51 && token.step <= 55) {
    const stretchIdx = token.step - 51;
    return HOME_STRETCH_COORDS[token.color][stretchIdx];
  }
  return FINISH_COORDS[token.color];
}

/**
 * Create a fresh Ludo game state.
 */
export function createInitialGameState(options: {
  roomId: string;
  mode: 'OFFLINE_PASS' | 'OFFLINE_AI' | 'ONLINE_MULTIPLAYER';
  playerCount: 2 | 4;
  playerNames?: Partial<Record<PlayerColor, string>>;
  aiColors?: PlayerColor[];
  startImmediately?: boolean;
  boundControllerId?: string | null;
}): LudoGameState {
  const activeColors: PlayerColor[] =
    options.playerCount === 2 ? ['RED', 'YELLOW'] : ['RED', 'GREEN', 'YELLOW', 'BLUE'];

  const aiSet = new Set(options.aiColors || []);
  const defaultNames: Record<PlayerColor, string> = {
    RED: 'Player 1 (Red)',
    GREEN: 'Player 2 (Green)',
    YELLOW: options.playerCount === 2 ? 'Player 2 (Yellow)' : 'Player 3 (Yellow)',
    BLUE: 'Player 4 (Blue)',
  };

  const players: LudoPlayer[] = activeColors.map((color) => {
    const isAI = aiSet.has(color);
    return {
      color,
      name: options.playerNames?.[color] || (isAI ? `Bot (${color})` : defaultNames[color]),
      isAI,
      isConnected: options.mode !== 'ONLINE_MULTIPLAYER' || isAI,
      isReady: options.mode !== 'ONLINE_MULTIPLAYER' || isAI,
      tokens: [0, 1, 2, 3].map((id) => ({ id, color, step: -1 })),
      finishedCount: 0,
    };
  });

  const now = Date.now();
  return {
    roomId: options.roomId,
    mode: options.mode,
    playerCount: options.playerCount,
    players,
    activeColorIndex: 0,
    turnPhase: options.startImmediately === false ? 'WAITING_FOR_PLAYERS' : 'WAITING_FOR_ROLL',
    currentDice: null,
    consecutiveSixes: 0,
    validTokenIds: [],
    winnerOrder: [],
    lastEvent: null,
    moveLog: [],
    turnDeadline: now + 30000,
    createdAt: now,
    updatedAt: now,
    boundControllerId: options.boundControllerId || null,
  };
}

/**
 * Determine which tokens of the active player can legally move for a given dice roll (1..6).
 */
export function getLegalMovableTokenIds(player: LudoPlayer, diceValue: number): number[] {
  if (diceValue < 1 || diceValue > 6) return [];
  const valid: number[] = [];
  for (const token of player.tokens) {
    if (token.step === -1) {
      if (diceValue === 6) {
        valid.push(token.id);
      }
    } else if (token.step >= 0 && token.step < 56) {
      if (token.step + diceValue <= 56) {
        valid.push(token.id);
      }
    }
  }
  return valid;
}

/**
 * Advance to the next unfinished player's turn.
 */
function advanceToNextPlayer(state: LudoGameState): void {
  const total = state.players.length;
  for (let offset = 1; offset <= total; offset++) {
    const nextIdx = (state.activeColorIndex + offset) % total;
    const candidate = state.players[nextIdx];
    if (candidate.finishedCount < 4) {
      state.activeColorIndex = nextIdx;
      state.turnPhase = 'WAITING_FOR_ROLL';
      state.currentDice = null;
      state.consecutiveSixes = 0;
      state.validTokenIds = [];
      state.turnDeadline = Date.now() + 30000;
      return;
    }
  }
  state.turnPhase = 'GAME_OVER';
}

/**
 * Apply a dice roll (1..6) to the game state.
 * Validates turn phase and handles three-consecutive-sixes penalty and no-legal-moves pass.
 */
export function applyDiceRoll(
  prevState: LudoGameState,
  diceValue: number,
  source: 'PLAYER' | 'AI' | 'CONTROLLER_INJECT' = 'PLAYER'
): { state: LudoGameState; accepted: boolean; error?: string; autoMoved?: boolean } {
  if (prevState.turnPhase !== 'WAITING_FOR_ROLL') {
    return {
      state: prevState,
      accepted: false,
      error: `Cannot roll dice during phase ${prevState.turnPhase}`,
    };
  }

  if (!Number.isInteger(diceValue) || diceValue < 1 || diceValue > 6) {
    return {
      state: prevState,
      accepted: false,
      error: 'Dice value must be an integer between 1 and 6',
    };
  }

  const state: LudoGameState = JSON.parse(JSON.stringify(prevState));
  const activePlayer = state.players[state.activeColorIndex];
  const now = Date.now();
  state.updatedAt = now;

  const nextSixes = diceValue === 6 ? state.consecutiveSixes + 1 : 0;

  // Rule: Three consecutive sixes forfeits the turn
  if (nextSixes >= 3) {
    const evt: LudoMoveEvent = {
      id: `evt-${now}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      playerColor: activePlayer.color,
      playerName: activePlayer.name,
      diceValue,
      tokenId: null,
      fromStep: null,
      toStep: null,
      capturedTokens: [],
      bonusTurn: false,
      reason: 'Three consecutive 6s rolled — turn forfeited',
      source,
    };
    state.lastEvent = evt;
    state.moveLog = [evt, ...state.moveLog].slice(0, 40);
    advanceToNextPlayer(state);
    return { state, accepted: true };
  }

  state.currentDice = diceValue;
  state.consecutiveSixes = nextSixes;

  const validIds = getLegalMovableTokenIds(activePlayer, diceValue);
  state.validTokenIds = validIds;

  if (validIds.length === 0) {
    // No legal moves available -> log roll and advance to next player
    const evt: LudoMoveEvent = {
      id: `evt-${now}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      playerColor: activePlayer.color,
      playerName: activePlayer.name,
      diceValue,
      tokenId: null,
      fromStep: null,
      toStep: null,
      capturedTokens: [],
      bonusTurn: false,
      reason: 'No movable tokens available',
      source,
    };
    state.lastEvent = evt;
    state.moveLog = [evt, ...state.moveLog].slice(0, 40);
    advanceToNextPlayer(state);
    return { state, accepted: true };
  }

  const rollEvt: LudoMoveEvent = {
    id: `evt-${now}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: now,
    playerColor: activePlayer.color,
    playerName: activePlayer.name,
    diceValue,
    tokenId: null,
    fromStep: null,
    toStep: null,
    capturedTokens: [],
    bonusTurn: diceValue === 6,
    reason: `Rolled ${diceValue} — select a token to move`,
    source,
  };
  state.lastEvent = rollEvt;
  state.turnPhase = 'WAITING_FOR_MOVE';
  state.turnDeadline = now + 30000;
  return { state, accepted: true };
}

/**
 * Apply a token move for the active player.
 */
export function applyTokenMove(
  prevState: LudoGameState,
  tokenId: number,
  source: 'PLAYER' | 'AI' | 'CONTROLLER_INJECT' = 'PLAYER'
): { state: LudoGameState; accepted: boolean; error?: string } {
  if (prevState.turnPhase !== 'WAITING_FOR_MOVE' || prevState.currentDice === null) {
    return {
      state: prevState,
      accepted: false,
      error: 'Not currently waiting for a token move',
    };
  }

  if (!prevState.validTokenIds.includes(tokenId)) {
    return {
      state: prevState,
      accepted: false,
      error: `Token ${tokenId} cannot legally move with dice ${prevState.currentDice}`,
    };
  }

  const state: LudoGameState = JSON.parse(JSON.stringify(prevState));
  const activePlayer = state.players[state.activeColorIndex];
  const token = activePlayer.tokens.find((t) => t.id === tokenId);
  if (!token) {
    return { state: prevState, accepted: false, error: 'Token not found' };
  }

  const diceValue = state.currentDice!;
  const fromStep = token.step;
  const toStep = fromStep === -1 ? 0 : fromStep + diceValue;
  token.step = toStep;

  const capturedTokens: { color: PlayerColor; tokenId: number }[] = [];

  // Check for opponent captures on the 52-square main track
  if (toStep >= 0 && toStep <= 50) {
    const destGlobalIdx = getGlobalTrackIndex(activePlayer.color, toStep)!;
    if (!SAFE_TRACK_INDICES.has(destGlobalIdx)) {
      for (const otherPlayer of state.players) {
        if (otherPlayer.color === activePlayer.color) continue;
        for (const oppToken of otherPlayer.tokens) {
          if (oppToken.step >= 0 && oppToken.step <= 50) {
            const oppGlobalIdx = getGlobalTrackIndex(otherPlayer.color, oppToken.step);
            if (oppGlobalIdx === destGlobalIdx) {
              oppToken.step = -1;
              capturedTokens.push({ color: otherPlayer.color, tokenId: oppToken.id });
            }
          }
        }
      }
    }
  }

  // Update finished token count
  activePlayer.finishedCount = activePlayer.tokens.filter((t) => t.step === 56).length;
  const reachedFinish = toStep === 56;

  if (activePlayer.finishedCount === 4 && !state.winnerOrder.includes(activePlayer.color)) {
    state.winnerOrder.push(activePlayer.color);
    activePlayer.rank = state.winnerOrder.length;
  }

  // Check if game is over (only 1 unfinished player remaining)
  const unfinishedPlayers = state.players.filter((p) => p.finishedCount < 4);
  if (unfinishedPlayers.length <= 1) {
    if (unfinishedPlayers.length === 1) {
      const lastPlayer = unfinishedPlayers[0];
      if (!state.winnerOrder.includes(lastPlayer.color)) {
        state.winnerOrder.push(lastPlayer.color);
        lastPlayer.rank = state.winnerOrder.length;
      }
    }
    state.turnPhase = 'GAME_OVER';
    state.currentDice = null;
    state.validTokenIds = [];
  } else {
    // Bonus turn if rolled 6, captured an opponent, or reached home finish (and player hasn't finished all 4 tokens)
    const bonusTurn =
      activePlayer.finishedCount < 4 &&
      (diceValue === 6 || capturedTokens.length > 0 || reachedFinish);

    if (bonusTurn) {
      state.turnPhase = 'WAITING_FOR_ROLL';
      state.currentDice = null;
      state.validTokenIds = [];
      state.turnDeadline = Date.now() + 30000;
    } else {
      advanceToNextPlayer(state);
    }
  }

  const now = Date.now();
  state.updatedAt = now;
  const evt: LudoMoveEvent = {
    id: `evt-${now}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: now,
    playerColor: activePlayer.color,
    playerName: activePlayer.name,
    diceValue,
    tokenId,
    fromStep,
    toStep,
    capturedTokens,
    bonusTurn: state.turnPhase === 'WAITING_FOR_ROLL' && state.players[state.activeColorIndex].color === activePlayer.color,
    reason:
      capturedTokens.length > 0
        ? `Captured ${capturedTokens.map((c) => c.color).join(', ')}! Bonus roll!`
        : reachedFinish
        ? 'Token reached Home Finish! Bonus roll!'
        : fromStep === -1
        ? 'Token released from Home Yard!'
        : `Moved ${diceValue} steps`,
    source,
  };
  state.lastEvent = evt;
  state.moveLog = [evt, ...state.moveLog].slice(0, 40);

  return { state, accepted: true };
}

/**
 * Smart AI decision engine: chooses the highest-value legal token move for AI bots.
 */
export function chooseBestAIMove(state: LudoGameState): number | null {
  if (state.turnPhase !== 'WAITING_FOR_MOVE' || state.currentDice === null) return null;
  if (state.validTokenIds.length === 0) return null;
  if (state.validTokenIds.length === 1) return state.validTokenIds[0];

  const activePlayer = state.players[state.activeColorIndex];
  const diceValue = state.currentDice;

  let bestTokenId = state.validTokenIds[0];
  let bestScore = -9999;

  for (const tokenId of state.validTokenIds) {
    const token = activePlayer.tokens.find((t) => t.id === tokenId)!;
    const fromStep = token.step;
    const toStep = fromStep === -1 ? 0 : fromStep + diceValue;
    let score = 0;

    // 1. Prioritize capturing an opponent token (+500)
    if (toStep >= 0 && toStep <= 50) {
      const destGlobal = getGlobalTrackIndex(activePlayer.color, toStep)!;
      if (!SAFE_TRACK_INDICES.has(destGlobal)) {
        for (const other of state.players) {
          if (other.color === activePlayer.color) continue;
          for (const opp of other.tokens) {
            if (opp.step >= 0 && opp.step <= 50) {
              if (getGlobalTrackIndex(other.color, opp.step) === destGlobal) {
                score += 500;
              }
            }
          }
        }
      }
      // 2. Prioritize landing on a Safe Square (+140)
      if (SAFE_TRACK_INDICES.has(destGlobal)) {
        score += 140;
      }
    }

    // 3. Prioritize entering Finish Triangle (+400) or Home Stretch (+220)
    if (toStep === 56) score += 400;
    else if (toStep >= 51) score += 220;

    // 4. Prioritize releasing a token from the Home Yard on a 6 (+300)
    if (fromStep === -1 && diceValue === 6) score += 300;

    // 5. Avoid leaving a safe square if not capturing (-60)
    if (fromStep >= 0 && fromStep <= 50) {
      const fromGlobal = getGlobalTrackIndex(activePlayer.color, fromStep)!;
      if (SAFE_TRACK_INDICES.has(fromGlobal)) {
        score -= 60;
      }
    }

    // 6. Prefer advancing the furthest-along token (+toStep)
    score += toStep * 2;

    if (score > bestScore) {
      bestScore = score;
      bestTokenId = tokenId;
    }
  }

  return bestTokenId;
}
