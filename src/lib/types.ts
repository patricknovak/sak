export type Slot = 'C' | 'LW' | 'RW' | 'D' | 'Util' | 'G' | 'BN' | 'IR';
// a position key from the league's sport (src/lib/sport.ts): C, LW, RW, D, G in hockey
export type Pos = string;

export interface League {
  id: number; league_id: number; name: string; short_name: string; season: string;
  phase: 'keepers' | 'predraft' | 'draft' | 'season' | 'offseason';
  keepers: number; top_scorer_rule: boolean; keeper_deadline: string | null; draft_at: string | null;
  pick_seconds: number; draft_rounds: number; snake: boolean; season_start: string | null; season_end: string | null;
  playoffs_end: string | null;   // the last possible day of the Stanley Cup final
  trade_deadline: string | null; trade_review_hours: number; max_acquisitions: number; extra_acq_fee: number;
  entry_fee: number; sak_fee: number; prize_split: number[]; playoff_share: number; cup_share: number; playoff_bonus_acq: number; roster: Record<Slot, number>;
  scoring: { skater: Record<string, number>; goalie: Record<string, number> };
  commish_note: string | null; updated_at: string; info: Record<string, any>;
  features?: { money?: boolean; fund?: boolean; live_room?: boolean; usage?: boolean; bestball?: boolean; guillotine?: boolean } | null;   // what the league uses beyond the game (src/lib/features.ts)
  categories?: string[] | null;  // a rotisserie league's categories (migration 117); null for a points league
  format?: 'season' | 'h2h';      // the season total, or weekly head-to-head matchups (migration 118)
  h2h_playoffs?: number;          // a head-to-head league's playoff spots, 0 for none (migration 120)
}

export interface Team {
  id: number; name: string; abbrev: string; gm_name: string; login_email: string; user_id: string | null;
  color: string; emoji: string; motto: string | null; fav_nhl: string | null; is_commish: boolean;
  joined_season: string | null; auto_lineup: boolean; autodraft: boolean; keepers_submitted: boolean; last_seen: string | null;
  auto_mode: 'off' | 'day' | 'week' | 'season'; auto_basis: 'proj' | 'form' | 'season' | 'ros'; lineup_touched: string | null;
  role: 'gm' | 'spectator'; perms: Record<string, boolean>;   // spectators: {chat, dm, bets, ideas, active}, missing = allowed
  tv: { provider?: string; services?: string[]; all?: boolean }; // where this GM watches: TV provider, streaming services, or all of them
}

export interface Player {
  id: number; name: string; first: string | null; last_name: string | null; pos: Pos; elig: string[];
  nhl_team: string | null; num: number | null; headshot: string | null; last_fp: number; proj: number;
  rank: number | null; status: string; last_stats: Record<string, number> | null; injury_note: string | null;
  injury_status: string | null; injury_date: string | null;
  // the injury report's timeline (migration 152): expected return (an estimate), what it is, the list he's on
  injury_return?: string | null; injury_part?: string | null; injury_list?: string | null;
  proj_gp?: number | null;   // games the projection covers (starts for goalies)
}
// the projection model's detail for one player (loaded on demand)
export interface ProjFactor { tone: 'good' | 'bad' | 'info'; text: string }
export interface ProjDetail {
  id: number; proj_stats: Record<string, number> | null; proj_gp: number | null;
  proj_meta: { lo: number; hi: number; age: number | null; fpg: number; trend: 'up' | 'down' | 'flat' | null; factors: ProjFactor[]; hist: { s: string; gp: number; fp: number }[]; model: string } | null;
}

export interface Roster {
  player_id: number; team_id: number; slot: Slot; acquired: string; acquired_at: string; keeper: boolean; prev_fp: number | null;
  pin: 'start' | 'bench' | null;
}

export interface DraftPick {
  id: number; season: string; round: number; original_team: number; team_id: number; overall: number | null;
  player_id: number | null; picked_at: string | null; auto: boolean; note: string | null;   // how the pick changed hands
}

export interface DraftState {
  id: number; season: string; status: 'scheduled' | 'live' | 'paused' | 'done'; current_overall: number | null;
  deadline: string | null; paused_remaining: number | null; order_set: boolean; started_at: string | null;
}

export interface Message {
  id: number; channel: string; team_id: number | null; kind: 'user' | 'system' | 'bot'; body: string;
  meta: Record<string, unknown> | null; reply_to: number | null; created_at: string; edited_at: string | null; deleted: boolean; league_id?: number | null;
}

export interface Reaction { message_id: number; team_id: number; emoji: string; league_id?: number | null }

export interface Game {
  id: number; date: string; start_utc: string; home: string; away: string; state: string;
  home_score: number | null; away_score: number | null; period: string | null; clock: string | null;
  updated_at?: string;   // when the score feed last touched the row
}

export interface NhlTeam {
  abbrev: string; name: string | null; conf: string | null; division: string | null; gp: number; pts: number;
  point_pct: number | null; prior_pct: number | null; strength: number | null; proj_pts: number | null;
  playoff_odds: number; exp_po_games: number; po_status: 'regular' | 'alive' | 'out' | null; po_note: string | null;
}
export interface LedgerLine { id: number; season: string; team_id: number; kind: string; amount: number; description: string; paid: boolean; paid_at: string | null; method: string | null; note: string | null; created_at: string }
export interface MoneyBalance { team_id: number; balance: number; owes: number; owed: number; paid_in: number; paid_out: number }
export interface FundStatus { symbol: string; price_usd: number | null; fx_usdcad: number | null; priced_at: string | null; owed_back: number; owed_back_note: string | null; custodian: string | null; purpose: string | null; shares: number; cash: number; stock_cad: number; net_cad: number; members: number }
export interface FundLine { id: number; date: string; kind: string; cash: number; shares: number; team_id: number | null; season: string | null; note: string | null }
export interface PickupStatus { team_id: number; used: number; allowed: number; remaining: number; playoff_bonus: number; bonus_on: boolean }
export interface TradeBlock { team_id: number; offering: number[]; wants: string[]; offer_note: string | null; picks: boolean; updated_at: string }

export interface Standing {
  team_id: number; points: number; today: number; yesterday: number; last7: number; games: number; rank: number; moves: number;
  bench: number; bench_today: number;   // points left on the bench (and IR): shown, never counted
}

export interface PlayerWindow { player_id: number; win: string; gp: number; fpts: number; totals: Record<string, number> }
export interface PlayerSeason { player_id: number; gp: number; fpts: number; fpts14: number | null; gp14: number | null; totals: Record<string, number | null> }

export interface Trade {
  id: number; season: string; from_team: number; to_team: number;
  status: 'proposed' | 'accepted' | 'approved' | 'declined' | 'cancelled' | 'vetoed' | 'failed' | 'countered';
  counter_of?: number | null;           // the offer this one answers (migration 101)
  note: string | null; review_note: string | null; decline_reason?: string | null;
  future_considerations?: string | null;   // terms nobody can pin down on the day, a note on the record (migration 390)
  created_at: string; responded_at: string | null; decided_at: string | null;
  parties: number[] | null; accepted_by: number[];   // multi-team trades list every team; two-team trades have parties = null
  trade_items?: TradeItem[];
}
export interface TradeItem { id: number; trade_id: number; from_team: number; to_team: number | null; player_id: number | null; pick_id: number | null; pickups: number | null; coins: number | null; release?: boolean }   // release: a drop that makes room, made only if the trade goes through

export type BetKind = 'custom' | 'h2h' | 'season' | 'player_ou' | 'player_vs' | 'team_ou' | 'pool_team' | 'pool_player';
export type BetStat = 'fpts' | 'g' | 'a' | 'pts' | 'ppp' | 'sog' | 'hit' | 'blk' | 'pim' | 'w' | 'sv' | 'sho';
export interface BetSubject { player_id?: number; player_a?: number; player_b?: number; stat?: BetStat; line?: number; side?: 'over' | 'under' }
export interface Bet {
  id: number; creator_team: number; opponent_team: number | null; title: string; terms: string | null;
  kind: BetKind; stake: string | null; amount: number | null; start_date: string | null; end_date: string | null;
  status: 'open' | 'accepted' | 'declined' | 'cancelled' | 'settled' | 'expired'; proposed_winner: number | null; proposed_by: number | null;
  winner_team: number | null; paid: boolean; coins: number; created_at: string; accepted_at: string | null; settled_at: string | null;
  subject: BetSubject | null; entry_close: string | null; result: Record<string, unknown> | null; push: boolean;
  odds: number;   // the creator risks coins × odds against the opponent's coins (1 = even)
}

// Garry's Book: coin markets on real games and stats, paid at decimal odds
export type MarketKind = 'winner' | 'total' | 'ot' | 'prop' | 'custom' | 'future' | 'season_prop' | 'race';
// what a GM asks the Book for: a game later in the week, a race between players or clubs, a line on one of them
export type BookTemplate = 'game' | 'player_race' | 'player_line' | 'club_race' | 'club_line';
export type ClubRace = 'points' | 'division' | 'conference' | 'president' | 'cup' | 'playoffs';
export interface BookRequest {
  template: BookTemplate; bet?: 'winner' | 'total' | 'ot'; game_id?: number;
  players?: number[]; player_id?: number; stat?: string; from?: string; to?: string; line?: number | null;
  what?: ClubRace; clubs?: string[]; club?: string; field?: boolean; pos?: 'S' | 'G' | 'D' | 'F';
}
export interface BookSuggestion extends BookRequest { label: string; why: string; group: 'games' | 'players' | 'nhl' }
export interface BookPreview { kind: MarketKind; title: string; date: string; game_id?: number; subject: Market['subject']; options: MarketOption[]; closes_at: string; note: string }
export interface MarketOption { key: string; label: string; odds: number }
export interface Market {
  id: number; kind: MarketKind; title: string; game_id: number | null; date: string;
  subject: { home?: string; away?: string; line?: number; player_id?: number; stat?: string; owner?: number; terms?: string | null;
    what?: 'johnson' | 'peter' | 'playoffs' | 'cup' | ClubRace; season?: string; scope?: 'team' | 'player'; team_id?: number;   // season futures and props
    template?: BookTemplate; players?: number[]; clubs?: string[]; group?: string[]; club?: string; from?: string; to?: string;    // requested markets
    settle?: 'auto' | 'commish'; requested_by?: number; means?: Record<string, number>; mean?: number; house?: 'nhl'; pos?: string };
  options: MarketOption[]; closes_at: string; status: 'open' | 'settled' | 'void'; winner_key: string | null;
  result: { home?: number; away?: number; period?: string | null; value?: number; values?: Record<string, number>; winner?: string } | null; created_by: number | null; settled_at: string | null; created_at: string;
}
export interface MarketBet { id: number; market_id: number; team_id: number; pick: string; coins: number; odds: number; payout: number | null; created_at: string; placed_live?: boolean }
export interface CoinRace { team_id: number; week: number; month: number; season: number }
export interface BookStanding { team_id: number; bets: number; wins: number; staked: number; returned: number; net: number; open_coins: number; best_win: number }
export interface BetEntry { bet_id: number; team_id: number; choice: { team_id?: number; player_id?: number }; coins: number; created_at: string }
export interface BetProgress { a?: number; b?: number; value?: number; line?: number; side?: string; entries?: { team_id: number; pick: number; value: number; coins: number }[] }

export interface Proposal {
  id: number; title: string; body: string | null; sponsor_team: number | null; cosponsor_team: number | null;
  status: 'open' | 'passed' | 'failed' | 'vetoed' | 'tabled'; created_at: string; closes_at: string | null;
}
export interface Vote { proposal_id: number; team_id: number; vote: 'yes' | 'no' | 'abstain' }

export interface Transaction {
  id: number; season: string; type: string; team_id: number | null; player_id: number | null; other_team: number | null;
  fee: number; note: string | null; created_at: string;
}

export interface Notification { id: number; team_id: number; kind: string; body: string; link: string | null; read: boolean; created_at: string }

export interface LedgerRow { id: number; season: string; team_id: number | null; kind: string; amount: number; description: string; paid: boolean; created_at: string }

export interface CoinBalance { team_id: number; balance: number; escrow: number }
export interface CoinEntry { id: number; team_id: number; amount: number; reason: string; bet_id: number | null; created_at: string }
export interface PlayerStatus { player_id: number; date: string; status: 'confirmed' | 'expected' | 'backup' | 'gtd' | 'out' | 'scratched'; note: string | null; opponent: string | null; updated_at: string }
export interface PlayerEvent { id: number; player_id: number; at: string; kind: 'team' | 'injury' | 'lineup'; body: string }
export interface NewsItem { id: string; headline: string; description: string | null; published: string | null; url: string | null; image: string | null; player_ids: number[] }

export interface GarryMemory { id: number; kind: 'fact' | 'gag' | 'lesson'; team_id: number | null; content: string; weight: number; created_at: string; last_used: string | null }
