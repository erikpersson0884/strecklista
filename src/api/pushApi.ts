import { z } from 'zod';
import api from './axiosInstance';

const preferencesSchema = z.object({
    purchases: z.boolean(),
    deposits: z.boolean(),
    purchaseDetails: z.boolean().optional(),
});

export type PushPreferences = z.infer<typeof preferencesSchema>;

const pushApi = {
    async getConfig(authorization?: string) {
        const response = await api.get('/user/push/config', { headers: { Authorization: authorization } });
        return z.object({ publicKey: z.string().min(1) }).parse(response.data.data);
    },
    async register(subscription: PushSubscription, authorization?: string) {
        const response = await api.post('/user/push/subscription', subscription.toJSON(), { headers: { Authorization: authorization } });
        return z.object({ id: z.number().int().positive() }).parse(response.data.data);
    },
    async remove(id: number, authorization?: string | null) {
        if (authorization === null) throw new Error('Cannot remove push subscription without the user token');
        await api.delete(`/user/push/subscription/${id}`, authorization
            ? { headers: { Authorization: authorization } }
            : undefined);
    },
    async getPreferences() {
        const response = await api.get('/user/push/preferences');
        return preferencesSchema.parse(response.data.data);
    },
    async updatePreferences(preferences: Partial<PushPreferences>) {
        await api.patch('/user/push/preferences', preferences);
    },
};

export default pushApi;
