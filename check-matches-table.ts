import dotenv from 'dotenv';
import { supabase } from './src/supabase.js';

dotenv.config();

async function checkMatchesTable() {
    console.log('--- Checking matches table ---');
    const { data, error } = await supabase.from('matches').select('*').limit(1);

    if (error) {
        if (error.code === '42P01') {
            console.log('Table "matches" does not exist.');
        } else {
            console.error('Error fetching matches:', error);
        }
    } else {
        console.log('Table "matches" exists! Sample data:');
        console.log(JSON.stringify(data, null, 2));
    }

    process.exit(0);
}

checkMatchesTable();
