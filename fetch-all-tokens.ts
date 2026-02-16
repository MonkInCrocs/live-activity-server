import dotenv from 'dotenv';
import { supabase } from './src/supabase.js';

dotenv.config();

async function fetchAll() {
    console.log('--- Fetching all live_activity_tokens ---');
    const { data, error } = await supabase.from('live_activity_tokens').select('*');

    if (error) {
        console.error('Error:', error);
    } else {
        console.log(`Found ${data.length} entries.`);
        console.log(JSON.stringify(data, null, 2));
    }

    process.exit(0);
}

fetchAll();
