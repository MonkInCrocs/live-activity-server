import apn from 'node-apn';
import dotenv from 'dotenv';

dotenv.config();

const token = process.argv[2];
const topic = process.argv[3] || process.env.APPLE_BUNDLE_ID!;

if (!token) {
    console.log('Usage: npx ts-node test-update-apns.ts <ACTIVITY_TOKEN> [TOPIC]');
    process.exit(1);
}

console.log('--- APNs Update Diagnostic Test ---');
console.log(`Token: ${token.substring(0, 8)}...`);
console.log(`Topic: ${topic}`);

const options: apn.ProviderOptions = {
    token: {
        key: process.env.APNS_KEY_PATH!,
        keyId: process.env.APNS_KEY_ID!,
        teamId: process.env.APPLE_TEAM_ID!,
    },
    production: process.env.APNS_PRODUCTION === 'true'
};

const apnProvider = new apn.Provider(options);
const notification = new apn.Notification();

notification.expiry = Math.floor(Date.now() / 1000) + 3600;
notification.priority = 10;
notification.pushType = 'liveactivity';
notification.topic = topic;

// Using rawPayload as per the fix discovered earlier
notification.rawPayload = {
    aps: {
        timestamp: Math.floor(Date.now() / 1000),
        event: 'update',
        'content-state': {
            matchId: 68521,
            format: "T20",
            status: "LIVE",
            currentInnings: 1,
            teams: {
                home: { id: 46, name: "Afghanistan", code: "AFG", flag: "https://cdn.sportmonks.com/images/cricket/teams/14/46.png" },
                away: { id: 40, name: "South Africa", code: "SA", flag: "https://cdn.sportmonks.com/images/cricket/teams/8/40.png" }
            },
            scores: [
                { teamId: 40, inning: 1, runs: 50, wickets: 2, overs: 7.0, completed: false } // Updated score
            ],
            meta: { round: "13th Match", startTime: "2026-02-11T05:30:00.000000Z" }
        }
    }
};

async function run() {
    try {
        const result = await apnProvider.send(notification, token);
        console.log('\nResult:', JSON.stringify(result, null, 2));
    } catch (error) {
        console.error('Error:', error);
    } finally {
        apnProvider.shutdown();
    }
}

run();
