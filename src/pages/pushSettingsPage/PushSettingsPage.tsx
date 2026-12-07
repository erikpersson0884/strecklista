import { Navigate, useNavigate } from 'react-router-dom';
import useAuthContext from '@/contexts/AuthContext';
import PushSettings from '@/components/pushSettings/PushSettings';
import './PushSettingsPage.css';

const PushSettingsPage: React.FC = () => {
    const { currentUser } = useAuthContext();
    const navigate = useNavigate();

    if (!currentUser) return <Navigate to="/profile" replace />;

    return (
        <div className="push-settings-page page">
            <div className="push-settings-page-content">
                <button className="push-settings-back" type="button" onClick={() => void navigate('/profile')}>
                    <span aria-hidden="true">‹</span> Tillbaka till profilen
                </button>
                <header className="push-settings-page-header">
                    <h1>Notisinställningar</h1>
                    <p>Hantera pushnotiser för denna enhet och ditt konto.</p>
                </header>
                <PushSettings userId={currentUser.id} />
            </div>
        </div>
    );
};

export default PushSettingsPage;
