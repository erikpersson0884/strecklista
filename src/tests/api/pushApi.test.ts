import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/api/axiosInstance';
import pushApi from '@/api/pushApi';

vi.mock('@/api/axiosInstance', () => ({
    default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

beforeEach(() => vi.clearAllMocks());

describe('push API', () => {
    it('sends the browser subscription and returns the server ID', async () => {
        const json = { endpoint: 'https://push.example/device', keys: { p256dh: 'key', auth: 'secret' }, expirationTime: null };
        const subscription = { toJSON: () => json } as PushSubscription;
        vi.mocked(api.post).mockResolvedValue({ data: { data: { id: 12 } } });
        await expect(pushApi.register(subscription, 'Bearer token')).resolves.toEqual({ id: 12 });
        expect(api.post).toHaveBeenCalledWith('/user/push/subscription', json, { headers: { Authorization: 'Bearer token' } });
    });

    it('patches just the changed preference without requiring a response body', async () => {
        vi.mocked(api.patch).mockResolvedValue({ status: 204 });
        await expect(pushApi.updatePreferences({ deposits: false })).resolves.toBeUndefined();
        expect(api.patch).toHaveBeenCalledWith('/user/push/preferences', { deposits: false });
    });

    it('preserves the server opt-in value without enabling it on older servers', async () => {
        vi.mocked(api.get)
            .mockResolvedValueOnce({ data: { data: { purchases: true, deposits: true, purchaseDetails: false } } })
            .mockResolvedValueOnce({ data: { data: { purchases: true, deposits: true } } });
        expect(await pushApi.getPreferences()).toEqual({ purchases: true, deposits: true, purchaseDetails: false });
        expect(await pushApi.getPreferences()).toEqual({ purchases: true, deposits: true });
    });

    it('rejects malformed configuration and preferences', async () => {
        vi.mocked(api.get).mockResolvedValueOnce({ data: { data: { publicKey: '' } } });
        await expect(pushApi.getConfig()).rejects.toThrow();
        vi.mocked(api.get).mockResolvedValueOnce({ data: { data: { purchases: 'true', deposits: true } } });
        await expect(pushApi.getPreferences()).rejects.toThrow();
    });
});
