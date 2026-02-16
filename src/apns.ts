import apn from 'node-apn';
import dotenv from 'dotenv';
import type { MatchUI } from './types.js';

dotenv.config();

const options: apn.ProviderOptions = {
    token: {
        key: process.env.APNS_KEY_PATH!,
        keyId: process.env.APNS_KEY_ID!,
        teamId: process.env.APPLE_TEAM_ID!,
    },
    production: process.env.APNS_PRODUCTION === 'true'
};

const apnProvider = new apn.Provider(options);

export async function sendStartActivity(pushToStartToken: string, matchData: MatchUI) {
    const notification = new apn.Notification();

    notification.expiry = Math.floor(Date.now() / 1000) + 3600; // 1 hour
    notification.priority = 10;
    notification.pushType = 'liveactivity';

    // Default topic remains bundle.push-to-start, but override is now possible
    notification.topic = process.env.APNS_TOPIC_OVERRIDE || `${process.env.APPLE_BUNDLE_ID!}.push-type.liveactivity`;

    console.log(`[APNs] Sending Start Push. Topic: ${notification.topic}`);

    // Construct strict content-state to match iOS struct exactly
    const contentState = {
        matchId: matchData.matchId,
        format: matchData.format,
        status: matchData.status,
        currentInnings: matchData.currentInnings,
        teams: matchData.teams,
        scores: matchData.scores,
        target: matchData.target,
        meta: matchData.meta,
        tossWonTeamId: matchData.tossWonTeamId,
        elected: matchData.elected
    };

    notification.rawPayload = {
        aps: {
            timestamp: Math.floor(Date.now() / 1000),
            event: 'start',
            'content-state': contentState,
            'attributes-type': 'MatchLiveActivityAttributes',
            attributes: {
                matchId: Number(matchData.matchId),
                leagueId: Number(matchData.leagueId),
                matchName: matchData.matchName
            },
            alert: {
                title: 'Live Activity Started',
                body: `${matchData.matchName} is now live!`,
                sound: 'default'
            }
        }
    };

    console.log(`[APNs] Start Payload: ${JSON.stringify(notification.rawPayload, null, 2)}`);

    try {
        const result = await apnProvider.send(notification, pushToStartToken);
        if (result.failed && result.failed.length > 0) {
            result.failed.forEach((f: any) => {
                console.error(`[APNs] Start Push Failed for ${f.device}.`);
                if (f.response) console.error('Response:', JSON.stringify(f.response, null, 2));
                if (f.error) console.error('Error:', f.error.message || f.error);
            });
        } else {
            console.log('Start Activity sent successfully');
        }
        return result;
    } catch (error) {
        console.error('Error sending Start Activity:', error);
        throw error;
    }
}

export async function sendUpdateActivity(activityToken: string, matchData: MatchUI) {
    const notification = new apn.Notification();

    notification.expiry = Math.floor(Date.now() / 1000) + 3600;
    notification.priority = 10;
    notification.pushType = 'liveactivity';
    notification.topic = `${process.env.APPLE_BUNDLE_ID!}.push-type.liveactivity`;

    notification.rawPayload = {
        aps: {
            timestamp: Math.floor(Date.now() / 1000),
            event: 'update',
            'content-state': matchData
        }
    };

    try {
        const result = await apnProvider.send(notification, activityToken);
        if (result.failed && result.failed.length > 0) {
            result.failed.forEach((f: any) => {
                console.error(`[APNs] Update Push Failed for ${f.device}:`, JSON.stringify(f.response, null, 2));
            });
        }
        return result;
    } catch (error) {
        console.error('Error sending Update Activity:', error);
        throw error;
    }
}

export async function sendEndActivity(activityToken: string, matchData: MatchUI) {
    const notification = new apn.Notification();

    notification.expiry = Math.floor(Date.now() / 1000) + 3600;
    notification.priority = 5; // Lower priority for end
    notification.pushType = 'liveactivity';
    notification.topic = `${process.env.APPLE_BUNDLE_ID!}.push-type.liveactivity`;

    notification.rawPayload = {
        aps: {
            timestamp: Math.floor(Date.now() / 1000),
            event: 'end',
            'content-state': matchData,
            'dismissal-date': Math.floor(Date.now() / 1000) // Immediate dismissal
        }
    };

    try {
        const result = await apnProvider.send(notification, activityToken);
        console.log('End Activity result:', result);
        return result;
    } catch (error) {
        console.error('Error sending End Activity:', error);
        throw error;
    }
}
