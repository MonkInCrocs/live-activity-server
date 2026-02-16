import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import type { LiveActivityToken, TeamDB } from './types.js';

dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_ANON_KEY!;

export const supabase = createClient(supabaseUrl, supabaseKey);

export async function getLiveActivityTokens(leagueId?: string) {
    // We fetch all and filter in-memory to avoid UUID cast errors if the column type is UUID.
    const { data, error } = await supabase
        .from('live_activity_tokens')
        .select('*');

    if (error) {
        console.error('Error fetching live activity tokens:', error);
        return [];
    }

    if (leagueId) {
        const filtered = (data as any[]).filter(t => {
            // Wildcard: if token's league_id is null/undefined, it matches ANY league
            if (!t.league_id) return true;
            // Otherwise, exact match
            return t.league_id.toString().trim() === leagueId.toString().trim();
        });
        return filtered as LiveActivityToken[];
    }

    return data as LiveActivityToken[];
}

export async function updateActivityToken(userId: string, activityToken: string) {
    const { error } = await supabase
        .from('live_activity_tokens')
        .update({ activity_token: activityToken, updated_at: new Date().toISOString() })
        .eq('user_id', userId);

    if (error) {
        console.error('Error updating activity token:', error);
        throw error;
    }
    if (error) {
        console.error('Error updating activity token:', error);
        throw error;
    }
}

export async function clearActivityToken(userId: string) {
    const { error } = await supabase
        .from('live_activity_tokens')
        .update({ activity_token: null, updated_at: new Date().toISOString() })
        .eq('user_id', userId);

    if (error) {
        console.error('Error clearing activity token:', error);
        // We don't throw here to ensure the loop continues, just log it.
    } else {
        console.log(`[Supabase] Cleared activity_token for user ${userId}`);
    }
}

export async function getTeamInfo(teamId: number): Promise<TeamDB | null> {
    const { data, error } = await supabase
        .from('teams')
        .select('*')
        .eq('id', teamId)
        .single();

    if (error) {
        console.error(`Error fetching team info for ID ${teamId}:`, error);
        return null;
    }

    return data as TeamDB;
}

export async function getAllTeams(): Promise<TeamDB[]> {
    const { data, error } = await supabase
        .from('teams')
        .select('*');

    if (error) {
        console.error('Error fetching all teams:', error);
        return [];
    }

    return data as TeamDB[];
}
