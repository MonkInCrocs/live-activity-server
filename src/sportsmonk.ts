import axios from 'axios';
import dotenv from 'dotenv';
import type { MatchUI, MatchFormat, MatchStatus, InningScoreUI, TeamUI, TeamDB } from './types.js';
import { getAllTeams } from './supabase.js';

dotenv.config();

const API_TOKEN = process.env.SPORTSMONK_API_TOKEN!;
const BASE_URL = 'https://cricket.sportmonks.com/api/v2.0';

export async function fetchLiveScores(): Promise<any[] | null> {
    const maxRetries = 5;
    let attempt = 0;

    while (attempt < maxRetries) {
        try {
            console.log(`[Sportsmonk] Fetching live scores (Attempt ${attempt + 1}/${maxRetries})...`);
            const response = await axios.get(`${BASE_URL}/livescores`, {
                params: {
                    api_token: API_TOKEN,
                    include: 'runs,localteam,visitorteam,scoreboards',
                },
                timeout: 10000, // 10 seconds timeout
            });
            return response.data.data || [];
        } catch (error: any) {
            attempt++;
            const status = error.response?.status;
            const errorData = error.response?.data;

            console.error(`[Sportsmonk] Attempt ${attempt} failed: ${error.code || error.message}`);
            if (status === 429) {
                console.error(`[Sportsmonk] Rate limited (429). Data: ${JSON.stringify(errorData)}`);
            }

            if (attempt >= maxRetries) {
                console.error('[Sportsmonk] Max retries reached. Returning null to skip cleanup.');
                return null;
            }

            // Exponential backoff: 2s, 4s, 8s, 16s
            const delay = Math.pow(2, attempt) * 1000;
            console.log(`[Sportsmonk] Retrying in ${delay / 1000}s...`);
            await new Promise(resolve => setTimeout(resolve, delay));
        }
    }
    return null;
}

export async function transformSportmonkToMatchUI(matchData: any, teams: TeamDB[]): Promise<MatchUI> {
    const getTeamUI = (teamId: number, name: string): TeamUI => {
        const dbTeam = teams.find(t => t.id === teamId);
        if (!dbTeam) {
            console.warn(`[Sportsmonk] Warning: Team ID ${teamId} (${name}) not found in DB!`);
        } else if (!dbTeam.team_flag) {
            console.warn(`[Sportsmonk] Warning: Team ID ${teamId} (${name}) found but has NO FLAG in DB.`);
        }
        return {
            id: teamId,
            name: dbTeam?.name || name,
            code: dbTeam?.team_code || 'TBD',
            flag: dbTeam?.team_flag || '',
        };
    };

    const statusMap: Record<string, MatchStatus> = {
        '1st Innings': 'LIVE',
        '2nd Innings': 'LIVE',
        '3rd Innings': 'LIVE',
        '4th Innings': 'LIVE',
        'Innings Break': 'INNINGS_BREAK',
        'Finished': 'COMPLETED',
        'Aborted': 'ABANDONED',
        'Postponed': 'ABANDONED',
    };

    const formatMap: Record<string, MatchFormat> = {
        'T20I': 'T20',
        'T20': 'T20',
        'ODI': 'ODI',
        'ODIS': 'ODI',
        'TEST': 'TEST',
        'T10': 'T20',
    };
    const scores: InningScoreUI[] = (matchData.runs || []).map((run: any) => ({
        teamId: run.team_id,
        inning: run.inning,
        runs: run.score,
        wickets: run.wickets,
        overs: run.overs,
        completed: run.inning < matchData.current_inning, // Simplified logic
    }));

    const homeTeam = getTeamUI(matchData.localteam_id, matchData.localteam?.name);
    const awayTeam = getTeamUI(matchData.visitorteam_id, matchData.visitorteam?.name);

    // Improve Inning detection: status often says "1st Innings", "2nd Innings"
    let detectedInning = matchData.current_inning || 1;
    if (matchData.status?.includes('1st')) detectedInning = 1;
    else if (matchData.status?.includes('2nd')) detectedInning = 2;
    else if (matchData.status?.includes('3rd')) detectedInning = 3;
    else if (matchData.status?.includes('4th')) detectedInning = 4;

    const matchUI: MatchUI = {
        matchId: matchData.id,
        leagueId: matchData.league_id,
        matchName: `${homeTeam.code} vs ${awayTeam.code}`, // e.g. "IND vs ENG"
        format: formatMap[matchData.type?.toUpperCase()] || 'T20',
        status: statusMap[matchData.status] || 'LIVE',
        currentInnings: detectedInning,
        teams: {
            home: homeTeam,
            away: awayTeam,
        },
        scores: scores,
        meta: {
            round: matchData.round || '',
            startTime: matchData.starting_at,
        },
        note: matchData.note,
        tossWonTeamId: matchData.toss_won_team_id,
        elected: matchData.elected
    };

    // Add target if it's the second innings
    if (matchUI.currentInnings >= 2) {
        // Try parsing target from note first (safe for DL methods)
        if (matchData.note && matchData.note.toLowerCase().includes('target')) {
            const match = matchData.note.match(/target\s+(\d+)/i);
            if (match) {
                matchUI.target = { runs: parseInt(match[1]) };
            }
        }

        // Fallback to simple addition if note parsing fails
        if (!matchUI.target) {
            const firstInningsScore = scores.find(s => s.inning === 1);
            if (firstInningsScore) {
                matchUI.target = { runs: firstInningsScore.runs + 1 };
            }
        }
    }

    return matchUI;
}
