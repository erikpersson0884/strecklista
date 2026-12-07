import { useEffect, useState } from 'react';
import { isAxiosError } from 'axios';
import pushApi, { type PushPreferences } from '@/api/pushApi';
import { disablePush, enablePush, getPushState, isPushSupported } from '@/utils/push';
import Switch from '@/components/switch/Switch';
import './PushSettings.css';

function errorMessage(error: unknown): string {
    if (isAxiosError(error) && error.response?.status === 503)
        return 'Pushnotiser är inte aktiverade på servern.';
    if (isAxiosError(error) && error.response?.status === 409)
        return 'Den här webbläsarens prenumeration tillhör en annan användare.';
    if (error instanceof Error && error.message === 'This browser subscription belongs to another user')
        return 'Den här webbläsarens prenumeration tillhör en annan användare. Logga in som den användaren och stäng av notiser först.';
    if ('Notification' in window && Notification.permission === 'denied')
        return 'Notiser är blockerade. Ändra behörigheten i webbläsarens inställningar.';
    return 'Kunde inte uppdatera pushnotiser. Försök igen.';
}

export default function PushSettings({ userId }: { userId: string }) {
    const [enabled, setEnabled] = useState(false);
    const [preferences, setPreferences] = useState<PushPreferences | null>(null);
    const [busy, setBusy] = useState(true);
    const [error, setError] = useState('');
    const supported = isPushSupported();

    useEffect(() => {
        let cancelled = false;
        if (!supported) {
            setBusy(false);
            return;
        }
        const load = async () => {
            try {
                const active = await getPushState(userId);
                if (!cancelled) setEnabled(active);
                if (active) {
                    const value = await pushApi.getPreferences();
                    if (!cancelled) setPreferences(value);
                }
            } catch (err) {
                console.error('Failed to load push settings', err);
                if (!cancelled) setError(errorMessage(err));
            } finally {
                if (!cancelled) setBusy(false);
            }
        };
        void load();
        return () => { cancelled = true; };
    }, [userId, supported]);

    const togglePush = async () => {
        setBusy(true);
        setError('');
        try {
            if (enabled) {
                await disablePush(userId);
                setEnabled(false);
                setPreferences(null);
            } else {
                await enablePush(userId);
                setEnabled(true);
                setPreferences(await pushApi.getPreferences());
            }
        } catch (err) {
            console.error('Failed to update push subscription', err);
            setError(errorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    const updatePreference = async (key: keyof PushPreferences, value: boolean) => {
        setBusy(true);
        setError('');
        try {
            await pushApi.updatePreferences({ [key]: value });
            setPreferences(previous => previous && { ...previous, [key]: value });
        } catch (err) {
            console.error('Failed to update push preferences', err);
            setError(errorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    const retryPreferences = async () => {
        setBusy(true);
        setError('');
        try {
            setPreferences(await pushApi.getPreferences());
        } catch (err) {
            console.error('Failed to load push preferences', err);
            setError(errorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="push-settings">
            <section className="push-settings-card" aria-labelledby="push-settings-title">
                <div className="push-settings-card-heading">
                    <h2 id="push-settings-title">Denna enhet</h2>
                    <span className={`push-status ${supported && enabled && !busy ? 'push-status-active' : ''}`} role="status">
                        {!supported ? 'Stöds inte' : busy ? 'Uppdaterar...' : enabled ? 'Aktiv' : 'Avstängd'}
                    </span>
                </div>
                <p>Få notiser när någon annan registrerar köp eller insättningar åt dig.</p>
                {!supported ? (
                    <p>Pushnotiser kräver en webbläsare som stöder notiser och en säker anslutning (HTTPS).</p>
                ) : (
                    <button className={`push-device-button ${enabled ? 'push-device-button-disable' : ''}`} type="button" disabled={busy} onClick={() => void togglePush()}>
                        {enabled ? 'Stäng av pushnotiser på denna enhet' : 'Aktivera pushnotiser på denna enhet'}
                    </button>
                )}
                {error && <p className="push-settings-error" role="alert">{error}</p>}
            </section>
            {supported && enabled && (
                <section className="push-settings-card" aria-labelledby="push-preferences-title">
                    <h2 id="push-preferences-title">Händelser &amp; integritet</h2>
                    <p>Gäller alla dina enheter och grupper.</p>
                    {preferences ? (
                        <div className="push-preferences">
                            <div className="push-preference-row">
                                <div>
                                    <label htmlFor="push-purchases">Köp</label>
                                    <p>Notis när någon annan registrerar ett köp åt dig.</p>
                                </div>
                                <Switch id="push-purchases" role="switch" checked={preferences.purchases} disabled={busy}
                                    onChange={event => void updatePreference('purchases', event.target.checked)} />
                            </div>
                            <div className="push-preference-row">
                                <div>
                                    <label htmlFor="push-deposits">Insättningar</label>
                                    <p>Notis när någon annan fyller på ditt saldo.</p>
                                </div>
                                <Switch id="push-deposits" role="switch" checked={preferences.deposits} disabled={busy}
                                    onChange={event => void updatePreference('deposits', event.target.checked)} />
                            </div>
                            {preferences.purchaseDetails !== undefined && (
                                <div className="push-preference-row">
                                    <div>
                                        <label htmlFor="push-purchase-details">Visa köpets varor i notiser</label>
                                        <p id="push-details-warning">Varornas namn kan visas på låsskärmen.</p>
                                    </div>
                                    <Switch id="push-purchase-details" role="switch" checked={preferences.purchaseDetails} disabled={busy}
                                        aria-describedby="push-details-warning"
                                        onChange={event => void updatePreference('purchaseDetails', event.target.checked)} />
                                </div>
                            )}
                        </div>
                    ) : (
                        <button className="push-retry-button" type="button" disabled={busy} onClick={() => void retryPreferences()}>
                            Hämta notisinställningar igen
                        </button>
                    )}
                </section>
            )}
            <aside className="push-settings-info">
                <p>På iPhone och iPad måste appen först läggas till på hemskärmen och öppnas därifrån.</p>
            </aside>
        </div>
    );
}
