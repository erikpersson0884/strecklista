import api from '@/api/axiosInstance';
import pushApi from '@/api/pushApi';

const storageKey = 'pushSubscriptions';
const pendingEnables = new Map<string, Promise<void>>();
const pendingCleanups = new Map<string, Promise<void>>();
const pendingDisables = new Map<string, Promise<void>>();

interface StoredSubscription {
    id: number;
    endpoint: string;
}

function readSubscriptions(): Record<string, StoredSubscription> {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Invalid stored push subscriptions');
    }
    for (const value of Object.values(parsed)) {
        if (!value || typeof value !== 'object' || !('id' in value) ||
            typeof value.id !== 'number' || !Number.isInteger(value.id) || value.id <= 0 ||
            !('endpoint' in value) || typeof value.endpoint !== 'string') {
            throw new Error('Invalid stored push subscription');
        }
    }
    return parsed as Record<string, StoredSubscription>;
}

function saveSubscriptions(subscriptions: Record<string, StoredSubscription>) {
    localStorage.setItem(storageKey, JSON.stringify(subscriptions));
}

export function isPushSupported() {
    return window.isSecureContext && 'serviceWorker' in navigator &&
        'PushManager' in window && 'Notification' in window;
}

function decodeKey(key: string): Uint8Array {
    const base64 = key.replace(/-/g, '+').replace(/_/g, '/');
    const decoded = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
    return Uint8Array.from(decoded, char => char.charCodeAt(0));
}

function keyMatches(subscription: PushSubscription, key: Uint8Array) {
    const existing = subscription.options.applicationServerKey;
    if (!existing) return false;
    const bytes = new Uint8Array(existing);
    return bytes.length === key.length && bytes.every((byte, index) => byte === key[index]);
}

export async function getPushState(userId: string): Promise<boolean> {
    if (!isPushSupported()) return false;
    const stored = readSubscriptions()[userId];
    if (!stored) return false;
    const registration = await navigator.serviceWorker.getRegistration('/');
    const subscription = await registration?.pushManager.getSubscription();
    return !!subscription && subscription.endpoint === stored.endpoint;
}

export function enablePush(userId: string): Promise<void> {
    const authorization = api.defaults.headers.common.Authorization;
    const operation = enablePushForUser(userId, typeof authorization === 'string' ? authorization : undefined, pendingCleanups.get(userId));
    pendingEnables.set(userId, operation);
    const clearPending = () => {
        if (pendingEnables.get(userId) === operation) pendingEnables.delete(userId);
    };
    void operation.then(clearPending, clearPending);
    return operation;
}

async function enablePushForUser(userId: string, authorization?: string, cleanup?: Promise<void>): Promise<void> {
    if (!isPushSupported()) throw new Error('Push notifications are not supported');
    // Permission must be requested before yielding the user gesture.
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') throw new Error('Notification permission was not granted');

    await cleanup;
    const { publicKey } = await pushApi.getConfig(authorization);
    const key = decodeKey(publicKey);
    const registration = await navigator.serviceWorker.register('/push-sw.js', { scope: '/' });
    const subscriptions = readSubscriptions();
    let subscription = await registration.pushManager.getSubscription();
    const stored = subscriptions[userId];
    if (subscription && Object.entries(subscriptions).some(([owner, value]) =>
        owner !== userId && value.endpoint === subscription?.endpoint)) {
        throw new Error('This browser subscription belongs to another user');
    }
    if (stored && (!subscription || stored.endpoint !== subscription.endpoint || !keyMatches(subscription, key))) {
        await pushApi.remove(stored.id, authorization);
    }
    if (subscription && !keyMatches(subscription, key)) {
        if (!await subscription.unsubscribe()) throw new Error('Could not unsubscribe the old push subscription');
        subscription = null;
    }
    if (stored && (!subscription || stored.endpoint !== subscription.endpoint)) {
        const latest = readSubscriptions();
        if (latest[userId]?.id === stored.id) {
            delete latest[userId];
            saveSubscriptions(latest);
        }
    }
    let created = false;
    if (!subscription) {
        subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
        created = true;
    }
    let registeredId: number | undefined;
    try {
        const { id } = await pushApi.register(subscription, authorization);
        registeredId = id;
        saveSubscriptions({ ...readSubscriptions(), [userId]: { id, endpoint: subscription.endpoint } });
    } catch (error) {
        const cleanupErrors: unknown[] = [];
        if (registeredId && registeredId !== stored?.id) {
            try {
                await pushApi.remove(registeredId, authorization);
            } catch (cleanupError) {
                cleanupErrors.push(cleanupError);
            }
        }
        if (created) {
            try {
                if (!await subscription.unsubscribe()) throw new Error('Could not unsubscribe browser push subscription');
            } catch (cleanupError) {
                cleanupErrors.push(cleanupError);
            }
        }
        if (cleanupErrors.length) {
            console.error('Push registration and rollback failed', error, ...cleanupErrors);
            throw new Error('Push registration failed and the subscription could not be completely removed');
        }
        throw error;
    }
}

export function disablePush(userId: string, authorization?: string | null): Promise<void> {
    const pending = pendingDisables.get(userId);
    if (pending) return pending;
    const operation = disablePushForUser(userId, authorization);
    pendingDisables.set(userId, operation);
    const clearPending = () => {
        if (pendingDisables.get(userId) === operation) pendingDisables.delete(userId);
    };
    void operation.then(clearPending, clearPending);
    return operation;
}

async function disablePushForUser(userId: string, authorization?: string | null): Promise<void> {
    const subscriptions = readSubscriptions();
    const stored = subscriptions[userId];
    const errors: unknown[] = [];
    if (stored) {
        try {
            await pushApi.remove(stored.id, authorization);
        } catch (error) {
            errors.push(error);
        }
    }
    try {
        if ('serviceWorker' in navigator) {
            const registration = await navigator.serviceWorker.getRegistration('/');
            const subscription = await registration?.pushManager.getSubscription();
            if (subscription && stored?.endpoint === subscription.endpoint && !await subscription.unsubscribe()) {
                throw new Error('Could not unsubscribe browser push subscription');
            }
        }
    } catch (error) {
        errors.push(error);
    }
    if (stored && errors.length === 0) {
        const latest = readSubscriptions();
        if (latest[userId]?.id === stored.id) {
            delete latest[userId];
            saveSubscriptions(latest);
        }
    }
    if (errors.length) {
        console.error('Push cleanup failed', ...errors);
        throw new Error('Could not completely remove push subscription');
    }
}

export function disablePushOnLogout(userId: string): Promise<void> {
    const authorization = api.defaults.headers.common.Authorization;
    const pending = pendingEnables.get(userId);
    const operation = (async () => {
        if (pending) {
            try {
                await pending;
            } catch (error) {
                console.error('Push registration failed during logout', error);
            }
        }
        await disablePush(userId, typeof authorization === 'string' ? authorization : null);
    })();
    pendingCleanups.set(userId, operation);
    const clearPending = () => {
        if (pendingCleanups.get(userId) === operation) pendingCleanups.delete(userId);
    };
    void operation.then(clearPending, clearPending);
    return operation;
}
