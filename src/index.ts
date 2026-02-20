import dotenv from 'dotenv';
import { fetchLiveScores, transformSportmonkToMatchUI } from './sportsmonk.js';
import { getLiveActivityTokens, updateActivityToken, clearActivityToken, getAllTeams } from './supabase.js';
import { sendStartActivity, sendUpdateActivity, sendEndActivity } from './apns.js';
import type { MatchUI, TeamDB } from './types.js';

dotenv.config();

const POLL_INTERVAL = 60000; // 60 seconds (1 minute)

// Track active matches to detect when they disappear (completion)
// Key: matchId (string), Value: last known MatchUI
const activeMatches = new Map<string, MatchUI>();

// Rate limiting for "push-to-start" notifications to prevent duplicates
// Key: userId:leagueId, Value: timestamp (ms)
const sentStartPushes = new Map<string, number>();
const START_PUSH_COOLDOWN = 10 * 60 * 1000; // 10 minutes

async function runOrchestrator() {
    console.log('--- Starting Live Activity Orchestration Loop ---');

    try {
        // 1. Fetch live scores from Sportsmonk
        const liveMatchesData = await fetchLiveScores();
        if (liveMatchesData === null) {
            console.log('[Orchestrator] Skipping loop iteration due to API failure.');
            return;
        }
        console.log(`Found ${liveMatchesData.length} live matches.`);

        // Pre-fetch all teams once to optimize
        const allTeams = await getAllTeams();

        const transformedMatches: MatchUI[] = [];
        for (const matchData of liveMatchesData) {
            transformedMatches.push(await transformSportmonkToMatchUI(matchData, allTeams));
        }

        // Group matches by league
        const leagueMap = new Map<string, MatchUI[]>();
        const currentLiveMatchIds = new Set<string>();

        for (const matchUI of transformedMatches) {
            const matchId = matchUI.matchId.toString();
            const leagueId = matchUI.leagueId.toString();
            currentLiveMatchIds.add(matchId);
            activeMatches.set(matchId, matchUI);

            if (!leagueMap.has(leagueId)) {
                leagueMap.set(leagueId, []);
            }
            leagueMap.get(leagueId)!.push(matchUI);
        }

        // 2. Process each league
        const processedLeagues = new Set<string>();

        for (const [leagueId, matches] of leagueMap.entries()) {
            processedLeagues.add(leagueId);
            const primaryMatch = matches[0]; // For now, pick the first match in the league

            console.log(`Processing league: ${leagueId} (Primary match: ${primaryMatch.matchName})`);

            const tokens = await getLiveActivityTokens(leagueId);
            console.log(`Found ${tokens.length} users with tokens for league ${leagueId}.`);

            for (const tokenEntry of tokens) {
                const { user_id, push_to_start_token, activity_token } = tokenEntry;

                if (activity_token) {
                    try {
                        if (primaryMatch.status === 'COMPLETED' || primaryMatch.status === 'ABANDONED') {
                            // Only end if this was the ONLY match in the league, or if we want to end it specifically.
                            // However, the league mapping usually means if the primary match is done, 
                            // we should check if there are other matches.
                            // But since this league is in `leagueMap`, it has at least one match (the primary one).
                            // If it's completed, we check if there are any other LIVE matches in this league.
                            const anyLive = matches.some(m => m.status === 'LIVE' || m.status === 'INNINGS_BREAK');

                            if (!anyLive) {
                                console.log(`[FLOW: End] User: ${user_id} - League ${leagueId} finished. Ending activity.`);
                                await sendEndActivity(activity_token, primaryMatch);
                                await clearActivityToken(user_id);
                            } else {
                                // Switch to the first live match
                                const nextMatch = matches.find(m => m.status === 'LIVE' || m.status === 'INNINGS_BREAK')!;
                                await sendUpdateActivity(activity_token, nextMatch);
                            }
                        } else {
                            const result = await sendUpdateActivity(activity_token, primaryMatch);

                            if (result.failed && result.failed.length > 0) {
                                const failure = result.failed[0];
                                const reason = failure.response?.reason;

                                if (reason === 'ExpiredToken' || reason === 'Unregistered' || reason === 'BadDeviceToken' || reason === 'DeviceTokenNotForTopic') {
                                    console.log(`[FLOW: Recovery] User: ${user_id} - Token invalid (${reason}). Clearing.`);
                                    await clearActivityToken(user_id);

                                    if (push_to_start_token) {
                                        await sendStartActivity(push_to_start_token, primaryMatch);
                                    }
                                }
                            }
                        }
                    } catch (err) {
                        console.error(`Status update error for user ${user_id}:`, err);
                    }
                } else if (push_to_start_token) {
                    try {
                        const pushKey = `${user_id}:${leagueId}`;
                        const now = Date.now();
                        const lastSent = sentStartPushes.get(pushKey) || 0;

                        if (now - lastSent > START_PUSH_COOLDOWN) {
                            console.log(`[FLOW: Start] User: ${user_id} - Sending wake-up push for league ${leagueId}.`);
                            await sendStartActivity(push_to_start_token, primaryMatch);
                            sentStartPushes.set(pushKey, now);
                        } else {
                            const remaining = Math.round((START_PUSH_COOLDOWN - (now - lastSent)) / 1000 / 60);
                            console.log(`[FLOW: Skip] User: ${user_id} - Start push throttled for league ${leagueId}. (Wait ${remaining}m)`);
                        }
                    } catch (err) {
                        console.error(`Failed to trigger start for user ${user_id}:`, err);
                    }
                }
            }
        }

        // 3. Handle Disappeared Matches/Leagues
        // We only end activities for users whose league has NO live matches left.
        const activeMatchIds = Array.from(activeMatches.keys());
        for (const matchId of activeMatchIds) {
            if (!currentLiveMatchIds.has(matchId)) {
                const lastState = activeMatches.get(matchId)!;
                const leagueId = lastState.leagueId.toString();

                // If the league is still in leagueMap, it means SOME matches are still live in this league.
                // We don't need to do anything, because the league loop above will handle updates.
                if (!leagueMap.has(leagueId)) {
                    console.log(`Match ${matchId} disappeared and its league ${leagueId} is no longer live. Cleaning up.`);

                    const tokens = await getLiveActivityTokens(leagueId);
                    for (const tokenEntry of tokens) {
                        if (tokenEntry.activity_token) {
                            const finalState = { ...lastState, status: 'COMPLETED' as const };
                            try {
                                await sendEndActivity(tokenEntry.activity_token, finalState);
                                await clearActivityToken(tokenEntry.user_id);
                            } catch (err) {
                                console.error(`Failed to end activity for user ${tokenEntry.user_id}:`, err);
                            }
                        }
                    }
                }
                activeMatches.delete(matchId);
            }
        }

    } catch (error) {
        console.error('Error in orchestration loop:', error);
    }

    console.log(`Waiting ${POLL_INTERVAL / 1000} seconds for next poll...`);
    setTimeout(runOrchestrator, POLL_INTERVAL);
}

// Start the loop
runOrchestrator();
