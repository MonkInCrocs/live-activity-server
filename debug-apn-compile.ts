import apn from 'node-apn';
import dotenv from 'dotenv';
import type { MatchUI } from './src/types';

dotenv.config();

const notification = new apn.Notification();

notification.expiry = Math.floor(Date.now() / 1000) + 3600;
notification.priority = 10;
notification.pushType = 'liveactivity';
notification.topic = `${process.env.APPLE_BUNDLE_ID!}.push-type.liveactivity`;

const contentState = {
    matchId: 12345,
    format: "T20",
    status: "LIVE",
    currentInnings: 1,
    teams: { home: {}, away: {} },
    scores: [],
    meta: { round: "Final", startTime: new Date().toISOString() }
};

notification.rawPayload = {
    aps: {
        timestamp: Math.floor(Date.now() / 1000),
        event: 'start',
        'content-state': contentState,
        'attributes-type': 'MatchLiveActivityAttributes',
        attributes: { matchId: 12345, matchName: "Test Match" },
        alert: {
            title: 'Live Activity Started',
            body: 'Test Match is now live!',
            sound: 'default'
        }
    }
};

console.log('--- Debugging node-apn Compilation ---');
console.log('Compiled JSON:', notification.compile());
console.log('Headers:', notification.headers());
