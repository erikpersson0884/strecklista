import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

function worker() {
    const listeners = new Map<string, (event: unknown) => void>();
    const showNotification = vi.fn().mockResolvedValue(undefined);
    const navigate = vi.fn().mockResolvedValue(undefined);
    const focus = vi.fn().mockResolvedValue(undefined);
    const openWindow = vi.fn().mockResolvedValue(undefined);
    const matchAll = vi.fn().mockResolvedValue([{ url: 'https://app.example/', navigate, focus }]);
    const self = {
        addEventListener: (name: string, callback: (event: unknown) => void) => listeners.set(name, callback),
        registration: { showNotification },
        location: { origin: 'https://app.example' },
        clients: { matchAll, openWindow },
    };
    runInNewContext(readFileSync('public/push-sw.js', 'utf8'), { self, URL, console });
    return { listeners, showNotification, navigate, focus, matchAll, openWindow };
}

describe('push service worker', () => {
    it('shows a deduplicated notification', async () => {
        const { listeners, showNotification } = worker();
        let pending: Promise<void> | undefined;
        listeners.get('push')!({
            data: { json: () => ({ title: 'Köp', body: 'Nytt köp', groupId: 3, transactionId: 8 }) },
            waitUntil: (promise: Promise<void>) => { pending = promise; },
        });
        await pending;
        expect(showNotification).toHaveBeenCalledWith('Köp', expect.objectContaining({
            body: 'Nytt köp', tag: 'transaction-3-8',
        }));
    });

    it('opens transaction history in an existing window on click', async () => {
        const { listeners, navigate, focus, openWindow } = worker();
        let pending: Promise<void> | undefined;
        const close = vi.fn();
        listeners.get('notificationclick')!({
            notification: { close },
            waitUntil: (promise: Promise<void>) => { pending = promise; },
        });
        await pending;
        expect(close).toHaveBeenCalledOnce();
        expect(navigate).toHaveBeenCalledWith('https://app.example/transactions');
        expect(focus).toHaveBeenCalledOnce();
        expect(openWindow).not.toHaveBeenCalled();
    });
});
