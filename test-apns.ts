import apn from 'node-apn';
import dotenv from 'dotenv';

dotenv.config();

const token = process.argv[2];
const env = process.argv[3] || 'production'; // 'production' or 'sandbox'
const topic = process.argv[4] || `${process.env.APPLE_BUNDLE_ID}.push-to-start`;

if (!token) {
    console.log('Usage: npx ts-node test-apns.ts <DEVICE_TOKEN> [production|sandbox] [TOPIC]');
    process.exit(1);
}

console.log('--- APNs Diagnostic Test ---');
console.log(`Token: ${token.substring(0, 8)}...`);
console.log(`Environment: ${env}`);
console.log(`Topic: ${topic}`);
console.log(`Key ID: ${process.env.APNS_KEY_ID}`);
console.log(`Team ID: ${process.env.APPLE_TEAM_ID}`);

const options: apn.ProviderOptions = {
    token: {
        key: process.env.APNS_KEY_PATH!,
        keyId: process.env.APNS_KEY_ID!,
        teamId: process.env.APPLE_TEAM_ID!,
    },
    production: env === 'production'
};

const apnProvider = new apn.Provider(options);
const notification = new apn.Notification();

notification.expiry = Math.floor(Date.now() / 1000) + 3600;
notification.priority = 10;
notification.pushType = 'liveactivity';
notification.topic = topic;

notification.payload = {
    aps: {
        timestamp: Math.floor(Date.now() / 1000),
        event: 'start',
        'content-state': {
            matchId: 68519,
            format: "T20",
            status: "LIVE",
            currentInnings: 1,
            teams: {
                home: { id: 42, name: "New Zealand", code: "NZ", flag: "https://cdn.sportmonks.com/images/cricket/teams/10/42.png" },
                away: { id: 45, name: "United Arab Emirates", code: "UAE", flag: "https://cdn.sportmonks.com/images/cricket/teams/13/45.png" }
            },
            scores: [
                { teamId: 45, inning: 1, runs: 173, wickets: 6, overs: 20, completed: false },
                { teamId: 42, inning: 2, runs: 18, wickets: 0, overs: 2.1, completed: false }
            ],
            meta: { round: "Final", startTime: new Date().toISOString() }
        },
        'attributes-type': 'MatchLiveActivityAttributes',
        attributes: {
            matchId: 68519,
            matchName: "NZ vs UAE"
        },
        alert: {
            title: 'Live Activity Started',
            body: "NZ vs UAE is now live!",
            sound: 'default'
        }
    }
};

async function run() {
    try {
        const result = await apnProvider.send(notification, token);
        console.log('\nResult:', JSON.stringify(result, null, 2));

        if (result.failed && result.failed.length > 0) {
            console.log('\n--- Troubleshooting Tips ---');
            const reason = result.failed[0].response?.reason;
            if (reason === 'TopicDisallowed') {
                console.log('1. Ensure "Live Activities" capability is enabled in the Apple Developer Portal for App ID:', process.env.APPLE_BUNDLE_ID);
                console.log('2. Ensure push-to-start is specifically enabled.');
                console.log('3. Verify if your app is built with development or production profile.');
            } else if (reason === 'BadDeviceToken') {
                console.log('1. Try switching environment (production/sandbox).');
                console.log('2. Ensure you are using the Push-to-Start token, not the standard APNS token.');
            }
        } else {
            console.log('\n✅ Push sent successfully!');
        }
    } catch (error) {
        console.error('Error:', error);
    } finally {
        apnProvider.shutdown();
    }
}

run();
