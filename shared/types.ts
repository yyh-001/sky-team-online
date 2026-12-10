export type Role = 'pilot' | 'copilot';

export type WeatherType = 'clear' | 'rain' | 'storm' | 'snow' | 'fog';

export type GamePhase =
  | 'lobby'
  | 'strategy'
  | 'placement'
  | 'rerolling'
  | 'round_end'
  | 'won'
  | 'lost';

export type SlotId =
  | 'axis_pilot'
  | 'axis_copilot'
  | 'engine_pilot'
  | 'engine_copilot'
  | 'radio_pilot'
  | 'radio_copilot_1'
  | 'radio_copilot_2'
  | 'gear_1'
  | 'gear_2'
  | 'gear_3'
  | 'flap_1'
  | 'flap_2'
  | 'flap_3'
  | 'flap_4'
  | 'brake_1'
  | 'brake_2'
  | 'brake_3'
  | 'coffee_1'
  | 'coffee_2'
  | 'coffee_3';

export interface Die {
  id: string;
  value: number;
  used: boolean;
}

export interface PlacedDie {
  role: Role;
  value: number;
  originalValue: number;
  coffeeUsed: number;
}

export interface AirportModules {
  /** Crosswind axis shift applied at end of each round (index = round - 1, length 7). */
  wind?: number[];
  /** Kerosene fuel gauge: engine speed drains fuel, plus leakPerRound at end of each round. */
  kerosene?: {
    start: number;
    leakPerRound: number;
  };
  /** Icy runway reduces effective brake threshold by 1 on final touchdown. */
  iceBrakes?: boolean;
}

export interface AirportScenario {
  id: string;
  code: string;
  name: string;
  nameZh: string;
  cityZh: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  descriptionZh: string;
  approachTraffic: number[];
  modules: AirportModules;
}

export interface ChatMessage {
  id: string;
  sender: Role | 'system';
  senderName: string;
  text: string;
  timestamp: number;
}

export interface GameEventLog {
  id: string;
  round: number;
  messageZh: string;
  type: 'info' | 'action' | 'warning' | 'danger' | 'success';
}

export interface PlayerInfo {
  name: string;
  connected: boolean;
  isAI: boolean;
}

export interface GameState {
  roomCode: string;
  scenarioId: string;
  weather: WeatherType;
  phase: GamePhase;
  round: number; // 1..7
  altitude: number; // 6000..0
  startingRole: Role;
  currentTurn: Role;
  approachPos: number; // 0 .. approachTraffic.length - 1
  approachTraffic: number[];
  axis: number; // -3..3 (Math.abs(axis) >= 3 crashes)
  blueAero: number; // 4..7
  orangeAero: number; // 8..12
  brakeThreshold: 0 | 2 | 4 | 6;
  gears: [boolean, boolean, boolean];
  flaps: [boolean, boolean, boolean, boolean];
  brakes: [boolean, boolean, boolean];
  coffeeTokens: number; // 0..3
  rerollTokens: number;
  fuel?: number;
  maxFuel?: number;
  currentWind: number;
  slots: Partial<Record<SlotId, PlacedDie>>;
  dice: {
    pilot: Die[];
    copilot: Die[];
  };
  readyForRoll: {
    pilot: boolean;
    copilot: boolean;
  };
  rerollSelection: {
    pilot: string[] | null;
    copilot: string[] | null;
  };
  lastSpeed: number | null;
  lastAdvance: number | null;
  endReasonZh: string | null;
  logs: GameEventLog[];
  chat: ChatMessage[];
}

export interface ClientGameState extends GameState {
  yourRole: Role | null;
  players: {
    pilot: PlayerInfo | null;
    copilot: PlayerInfo | null;
  };
  aiEnabled: boolean;
  aiRole: Role | null;
}

export interface ClientMeta {
  players: {
    pilot: PlayerInfo | null;
    copilot: PlayerInfo | null;
  };
  aiEnabled: boolean;
  aiRole: Role | null;
}

export type SoundCue =
  | 'dice_roll'
  | 'place_die'
  | 'switch_click'
  | 'radio_clear'
  | 'coffee_gain'
  | 'coffee_use'
  | 'engine_move'
  | 'axis_warn'
  | 'victory'
  | 'crash'
  | 'chat'
  | 'reroll';

export interface LegalPlacement {
  slotId: SlotId;
  adjustedValue: number;
  coffeeUsed: number;
  previewZh: string;
  riskLevel: 'safe' | 'warn' | 'danger';
  projectedAxis?: number;
  projectedSpeed?: number;
  projectedAdvance?: number;
  radioTargetIndex?: number;
  radioWillClear?: boolean;
}

export interface PlacementResult {
  state: GameState;
  soundCue: SoundCue;
  soundCues: SoundCue[];
}

export interface AIMove {
  dieId: string;
  slotId: SlotId;
  coffeeDelta: number;
  reasonZh: string;
}

export type TutorialCategory =
  | 'axis'
  | 'engine'
  | 'radio'
  | 'gear'
  | 'flap'
  | 'brake'
  | 'coffee';

export interface TutorialRecommendation {
  dieId: string;
  slotId: SlotId;
  coffeeDelta: number;
  originalValue: number;
  adjustedValue: number;
  category: TutorialCategory;
  titleZh: string;
  reasonZh: string;
  ruleTipZh: string;
}

export interface LandingChecklistItem {
  id: 'approach' | 'traffic' | 'axis' | 'gears' | 'flaps' | 'brakes';
  done: boolean;
  labelZh: string;
  detailZh: string;
  urgent?: boolean;
}

export interface RoomSummary {
  exists: boolean;
  roomCode?: string;
  openRoles?: Role[];
  scenarioId?: string;
  phase?: GamePhase;
}

export type ClientMessage =
  | {
      type: 'create_room';
      playerName: string;
      role: Role;
      scenarioId: string;
      vsAI?: boolean;
    }
  | {
      type: 'join_room';
      roomCode: string;
      playerName: string;
      preferredRole?: Role;
      reconnectToken?: string;
    }
  | { type: 'select_role'; role: Role }
  | { type: 'select_scenario'; scenarioId: string }
  | { type: 'toggle_ai'; enabled: boolean }
  | { type: 'start_game' }
  | { type: 'chat'; text: string }
  | { type: 'ready_roll' }
  | { type: 'place_die'; dieId: string; slotId: SlotId; coffeeDelta?: number }
  | { type: 'initiate_reroll' }
  | { type: 'confirm_reroll'; dieIds: string[] }
  | { type: 'rematch'; scenarioId?: string }
  | { type: 'leave_room' };

export type ServerMessage =
  | {
      type: 'room_joined';
      roomCode: string;
      role: Role;
      reconnectToken: string;
      state: ClientGameState;
    }
  | {
      type: 'state_update';
      state: ClientGameState;
      soundCue?: SoundCue;
    }
  | { type: 'error'; message: string }
  | { type: 'room_closed'; reason: string };
