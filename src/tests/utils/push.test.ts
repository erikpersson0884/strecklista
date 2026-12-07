import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    getConfig: vi.fn(),
    register: vi.fn(),
    remove: vi.fn(),
    authorization: { common: { Authorization: 'Bearer user-token' } },
}));

vi.mock('@/api/pushApi', () => ({ default: mocks }));
vi.mock('@/api/axiosInstance', () => ({ default: { defaults: { headers: mocks.authorization } } }));

import { disablePush, disablePushOnLogout, enablePush, getPushState } from '@/utils/push';

const key = new Uint8Array([1, 2, 3]);
const subscription = {
    endpoint: 'https://push.example/device',
    options: { applicationServerKey: key.buffer },
    unsubscribe: vi.fn(),
    toJSON: () => ({ endpoint: 'https://push.example/device' }),
};
const manager = { getSubscription: vi.fn(), subscribe: vi.fn() };
const serviceWorker = { register: vi.fn(), getRegistration: vi.fn() };
const notification = { permission: 'default', requestPermission: vi.fn() };

beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mocks.authorization.common.Authorization = 'Bearer user-token';
    vi.stubGlobal('isSecureContext', true);
    vi.stubGlobal('PushManager', function PushManager() {});
    vi.stubGlobal('Notification', notification);
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: serviceWorker });
    notification.requestPermission.mockResolvedValue('granted');
    mocks.getConfig.mockResolvedValue({ publicKey: 'AQID' });
    mocks.register.mockResolvedValue({ id: 12 });
    mocks.remove.mockResolvedValue(undefined);
    manager.getSubscription.mockResolvedValue(null);
    manager.subscribe.mockResolvedValue(subscription);
    subscription.unsubscribe.mockResolvedValue(true);
    serviceWorker.register.mockResolvedValue({ pushManager: manager });
    serviceWorker.getRegistration.mockResolvedValue({ pushManager: manager });
});

afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'serviceWorker');
});

describe('web push subscriptions', () => {
    it('requests permission immediately and registers the browser subscription', async () => {
        const operation = enablePush('1');
        expect(notification.requestPermission).toHaveBeenCalledOnce();
        await operation;
        expect(serviceWorker.register).toHaveBeenCalledWith('/push-sw.js', { scope: '/' });
        expect(manager.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: key });
        expect(mocks.register).toHaveBeenCalledWith(subscription, 'Bearer user-token');
        manager.getSubscription.mockResolvedValue(subscription);
        expect(await getPushState('1')).toBe(true);
    });

    it('does not contact the server when permission is denied', async () => {
        notification.requestPermission.mockResolvedValue('denied');
        await expect(enablePush('1')).rejects.toThrow();
        expect(mocks.getConfig).not.toHaveBeenCalled();
    });

    it('removes a newly created browser subscription when registration fails', async () => {
        mocks.register.mockRejectedValue(new Error('offline'));
        await expect(enablePush('1')).rejects.toThrow('offline');
        expect(subscription.unsubscribe).toHaveBeenCalledOnce();
        expect(localStorage.getItem('pushSubscriptions')).toBeNull();
    });

    it('replaces a subscription when the VAPID key changes', async () => {
        localStorage.setItem('pushSubscriptions', JSON.stringify({ '1': { id: 7, endpoint: subscription.endpoint } }));
        const oldSubscription = { ...subscription, options: { applicationServerKey: new Uint8Array([4]).buffer } };
        manager.getSubscription.mockResolvedValue(oldSubscription);
        await enablePush('1');
        expect(mocks.remove).toHaveBeenCalledWith(7, 'Bearer user-token');
        expect(oldSubscription.unsubscribe).toHaveBeenCalledOnce();
        expect(manager.subscribe).toHaveBeenCalledOnce();
    });

    it('unsubscribes even when server deletion fails and preserves the ID for retry', async () => {
        localStorage.setItem('pushSubscriptions', JSON.stringify({ '1': { id: 7, endpoint: subscription.endpoint } }));
        manager.getSubscription.mockResolvedValue(subscription);
        mocks.remove.mockRejectedValue(new Error('offline'));
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        await expect(disablePush('1')).rejects.toThrow();
        expect(subscription.unsubscribe).toHaveBeenCalledOnce();
        expect(JSON.parse(localStorage.getItem('pushSubscriptions')!)['1'].id).toBe(7);
        consoleError.mockRestore();
    });

    it('waits for an in-flight opt-in before logout cleanup and uses the original token', async () => {
        let finish!: (value: { id: number }) => void;
        mocks.register.mockReturnValue(new Promise(resolve => { finish = resolve; }));
        const enabling = enablePush('1');
        await vi.waitFor(() => expect(mocks.register).toHaveBeenCalled());
        manager.getSubscription.mockResolvedValue(subscription);
        const logout = disablePushOnLogout('1');
        mocks.authorization.common.Authorization = 'Bearer other-user';
        finish({ id: 12 });
        await enabling;
        await logout;
        expect(mocks.remove).toHaveBeenCalledWith(12, 'Bearer user-token');
        expect(subscription.unsubscribe).toHaveBeenCalledOnce();
        expect(JSON.parse(localStorage.getItem('pushSubscriptions')!)).toEqual({});
    });

    it('can log out while the permission prompt is still open', async () => {
        let grant!: (value: string) => void;
        notification.requestPermission.mockReturnValue(new Promise(resolve => { grant = resolve; }));
        const enabling = enablePush('1');
        const logout = disablePushOnLogout('1');
        manager.getSubscription.mockResolvedValue(subscription);
        grant('granted');
        await enabling;
        await logout;
        expect(mocks.remove).toHaveBeenCalledWith(12, 'Bearer user-token');
        expect(subscription.unsubscribe).toHaveBeenCalledOnce();
    });

    it('does not unsubscribe twice when logout overlaps with disabling push', async () => {
        localStorage.setItem('pushSubscriptions', JSON.stringify({ '1': { id: 7, endpoint: subscription.endpoint } }));
        manager.getSubscription.mockResolvedValue(subscription);
        let finish!: () => void;
        mocks.remove.mockReturnValue(new Promise<void>(resolve => { finish = resolve; }));
        const disabling = disablePush('1');
        const logout = disablePushOnLogout('1');
        finish();
        await Promise.all([disabling, logout]);
        expect(mocks.remove).toHaveBeenCalledOnce();
        expect(subscription.unsubscribe).toHaveBeenCalledOnce();
    });
});
