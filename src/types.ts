export type MatchFormat = "T20" | "ODI" | "TEST";

export type MatchStatus =
    | "LIVE"
    | "INNINGS_BREAK"
    | "COMPLETED"
    | "ABANDONED";

export interface TeamUI {
    id: number;
    name: string;
    code: string;     // IND, ENG
    flag: string;     // flag URL
}

export interface InningScoreUI {
    teamId: number;
    inning: number;   // 1, 2
    runs: number;
    wickets: number;
    overs: number;    // 10.2
    completed: boolean;
}

export interface MatchUI {
    matchId: number;
    leagueId: number;
    matchName: string; // Added to match iOS Attributes
    format: MatchFormat;
    status: MatchStatus;
    currentInnings: number;
    teams: {
        home: TeamUI;
        away: TeamUI;
    };
    scores: InningScoreUI[];
    target?: {
        runs: number;
    };
    meta: {
        round: string;
        startTime: string; // ISO
    };
    note?: string; // e.g. "Target 124 runs"
    tossWonTeamId?: number | null;
    elected?: "batting" | "bowling" | null;
}

// Database Table Types
export interface LiveActivityToken {
    user_id: string;
    push_to_start_token?: string;
    activity_token?: string;
    device_type: string;
    league_id?: string;
    created_at?: string;
    updated_at?: string;
}

export interface TeamDB {
    id: number;
    name: string;
    team_tag?: string;
    team_flag?: string;
    country?: string;
    home_city?: string;
    logo?: string;
    national_team?: boolean;
    team_code?: string;
}
