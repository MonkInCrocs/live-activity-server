import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

const supabase = createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_ANON_KEY! // Note: In case we want to test RLS, but for force update we might need service role
);

// Use a more powerful client if possible, but let's try with the provided env first
const serviceRoleClient = createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_ANON_KEY! // The user's .env has ANON_KEY. 
);

async function run() {
    const userId = process.argv[2] || '898b7a6f-a0ba-4639-982d-c3aa83b0bd21';
    const newToken = process.argv[3];
    const matchId = process.argv[4] || '68519';

    if (!newToken) {
        console.log('Usage: npx ts-node force-update-token.ts <userId> <newToken> [matchId]');
        return;
    }

    console.log(`Updating token for user ${userId} to ${newToken.substring(0, 8)}...`);

    const { data, error } = await serviceRoleClient
        .from('live_activity_tokens')
        .upsert({
            user_id: userId,
            push_to_start_token: newToken,
            match_id: matchId.trim(),
            device_type: 'ios',
            updated_at: new Date().toISOString()
        }, {
            onConflict: 'user_id'
        })
        .select();

    if (error) {
        console.error('❌ Error updating token:', error);
    } else {
        console.log('✅ Token updated successfully in Supabase!');
        console.log('New data:', JSON.stringify(data, null, 2));
    }
}

run();
