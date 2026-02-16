import dotenv from 'dotenv';
import { fetchLiveScores } from './src/sportsmonk.js';
import { supabase } from './src/supabase.js';

dotenv.config();

async function test() {
    console.log('--- Testing Connections ---');

    // 1. Test Supabase
    console.log('\n1. Testing Supabase Connection...');
    const { data: teamData, error: teamError } = await supabase.from('teams').select('count', { count: 'exact' });
    if (teamError) {
        console.error('Supabase Error (teams table):', teamError.message);
    } else {
        console.log(`Supabase Success! Found approximately ${teamData[0]?.count || 0} teams.`);
    }

    const { data: tokenData, error: tokenError } = await supabase.from('live_activity_tokens').select('count', { count: 'exact' });
    if (tokenError) {
        console.error('Supabase Error (live_activity_tokens table):', tokenError.message);
    } else {
        console.log(`Supabase Success! Found ${tokenData[0]?.count || 0} token entries.`);
    }

    // 2. Test Sportsmonk
    console.log('\n2. Testing Sportsmonk API...');
    const liveMatches = await fetchLiveScores();
    if (liveMatches.length > 0) {
        console.log(`Sportsmonk Success! Found ${liveMatches.length} live matches.`);
        console.log('Sample Match ID:', liveMatches[0].id);
    } else {
        console.log('Sportsmonk Success! (But no live matches found currently).');
    }

    console.log('\n--- Connectivity Test Complete ---');
    process.exit(0);
}

test();
