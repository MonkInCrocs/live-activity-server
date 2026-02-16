import dotenv from 'dotenv';
import { supabase } from './src/supabase.js';

dotenv.config();

async function inspect() {
    console.log('--- Inspecting live_matches table ---');
    const { data, error } = await supabase.from('live_matches').select('*').limit(5);

    if (error) {
        console.error('Error fetching live_matches:', error);
    } else {
        console.log('Sample data from live_matches:');
        console.log(JSON.stringify(data, null, 2));
    }

    process.exit(0);
}

inspect();
