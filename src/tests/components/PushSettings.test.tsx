import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PushSettings from '@/components/pushSettings/PushSettings';
import pushApi from '@/api/pushApi';
import { disablePush, enablePush, getPushState, isPushSupported } from '@/utils/push';

vi.mock('@/utils/push', () => ({
    isPushSupported: vi.fn(),
    getPushState: vi.fn(),
    enablePush: vi.fn(),
    disablePush: vi.fn(),
}));
vi.mock('@/api/pushApi', () => ({
    default: { getPreferences: vi.fn(), updatePreferences: vi.fn() },
}));

beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isPushSupported).mockReturnValue(true);
    vi.mocked(getPushState).mockResolvedValue(false);
    vi.mocked(enablePush).mockResolvedValue();
    vi.mocked(disablePush).mockResolvedValue();
    vi.mocked(pushApi.getPreferences).mockResolvedValue({ purchases: true, deposits: true });
    vi.mocked(pushApi.updatePreferences).mockResolvedValue();
});

describe('PushSettings', () => {
    it('enables push on user action and updates individual preferences', async () => {
        render(<PushSettings userId="1" />);
        const button = screen.getByRole('button', { name: /aktivera pushnotiser/i });
        await waitFor(() => expect(button).toBeEnabled());
        expect(enablePush).not.toHaveBeenCalled();
        await userEvent.click(button);
        expect(enablePush).toHaveBeenCalledWith('1');
        const purchaseSwitch = await screen.findByRole('switch', { name: 'Köp' });
        await userEvent.click(purchaseSwitch);
        expect(pushApi.updatePreferences).toHaveBeenCalledWith({ purchases: false });
        await waitFor(() => expect(purchaseSwitch).not.toBeChecked());
        await userEvent.click(screen.getByRole('button', { name: /stäng av pushnotiser/i }));
        expect(disablePush).toHaveBeenCalledWith('1');
    });

    it('shows guidance when push is unsupported', () => {
        vi.mocked(isPushSupported).mockReturnValue(false);
        render(<PushSettings userId="1" />);
        expect(screen.getByText(/säker anslutning/)).toBeInTheDocument();
        expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });

    it('explains when push is disabled on the server', async () => {
        vi.mocked(enablePush).mockRejectedValue({ isAxiosError: true, response: { status: 503 } });
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        render(<PushSettings userId="1" />);
        const button = screen.getByRole('button', { name: /aktivera pushnotiser/i });
        await waitFor(() => expect(button).toBeEnabled());
        await userEvent.click(button);
        expect(await screen.findByRole('alert')).toHaveTextContent('inte aktiverade på servern');
        consoleError.mockRestore();
    });

    it('offers an explicit opt-in with a lock-screen warning', async () => {
        vi.mocked(getPushState).mockResolvedValue(true);
        vi.mocked(pushApi.getPreferences).mockResolvedValue({
            purchases: true, deposits: true, purchaseDetails: false,
        });
        render(<PushSettings userId="1" />);
        const toggle = await screen.findByRole('switch', { name: 'Visa köpets varor i notiser' });
        expect(toggle).not.toBeChecked();
        expect(toggle).toHaveAccessibleDescription(/låsskärmen/);
        await userEvent.click(toggle);
        expect(pushApi.updatePreferences).toHaveBeenCalledWith({ purchaseDetails: true });
        await waitFor(() => expect(toggle).toBeChecked());
    });

    it('does not offer details when the backend does not support them', async () => {
        vi.mocked(getPushState).mockResolvedValue(true);
        render(<PushSettings userId="1" />);
        await screen.findByRole('switch', { name: 'Köp' });
        expect(screen.queryByRole('switch', { name: 'Visa köpets varor i notiser' })).not.toBeInTheDocument();
    });
});
