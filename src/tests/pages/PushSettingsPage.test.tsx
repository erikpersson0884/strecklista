import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import PushSettingsPage from '@/pages/pushSettingsPage/PushSettingsPage';
import useAuthContext from '@/contexts/AuthContext';

vi.mock('@/contexts/AuthContext', () => ({ default: vi.fn() }));
vi.mock('@/components/pushSettings/PushSettings', () => ({
    default: ({ userId }: { userId: string }) => <p>Settings for {userId}</p>,
}));

function renderPage(currentUser: User | null) {
    vi.mocked(useAuthContext).mockReturnValue({
        currentUser,
    } as ReturnType<typeof useAuthContext>);
    render(
        <MemoryRouter initialEntries={['/profile/notifications']}>
            <Routes>
                <Route path="/profile/notifications" element={<PushSettingsPage />} />
                <Route path="/profile" element={<p>Profile page</p>} />
            </Routes>
        </MemoryRouter>
    );
}

describe('PushSettingsPage', () => {
    it('shows settings for the current user and returns to the profile', async () => {
        renderPage({ id: '42' } as User);
        expect(screen.getByRole('heading', { name: 'Notisinställningar' })).toBeInTheDocument();
        expect(screen.getByText('Settings for 42')).toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: 'Tillbaka till profilen' }));
        expect(screen.getByText('Profile page')).toBeInTheDocument();
    });

    it('redirects client sessions to the profile', () => {
        renderPage(null);
        expect(screen.getByText('Profile page')).toBeInTheDocument();
        expect(screen.queryByText(/Settings for/)).not.toBeInTheDocument();
    });
});
