import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

const supabase = createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_ANON_KEY!
);

async function run() {
    const { data, error } = await supabase
        .from('live_activity_tokens')
        .select('*');

    if (error) {
        console.error('Error:', error);
        return;
    }

    console.log('--- Current Tokens in Supabase ---');
    data.forEach(t => {
        console.log(`User: ${t.user_id}`);
        console.log(`Match ID: ${t.match_id}`);
        console.log(`Device Type: ${t.device_type}`);
        console.log(`Push-to-Start Token: ${t.push_to_start_token?.substring(0, 15)}...`);
        console.log(`Activity Token: ${t.activity_token?.substring(0, 15)}...`);
        console.log('---');
    });
}

run();
