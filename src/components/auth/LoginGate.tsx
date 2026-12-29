import { AlertTriangle, Info, Moon, Sun, Wallet } from 'lucide-react';
import { IS_DEV_PREVIEW_ALLOWED } from '@/config/appConfig';
import { useAuth } from '@/state/AuthContext';
import { useSettings } from '@/state/SettingsContext';
import './LoginGate.css';

export function LoginGate() {
  const {
    status,
    isConfigured,
    allowedEmail,
    errorMessage,
    signInWithGoogle,
    enterDevPreview,
  } = useAuth();
  const { resolvedTheme, toggleQuickTheme } = useSettings();

  const isLoading = status === 'authenticating';

  return (
    <div className="login-screen">
      <div className="login-topbar glass-dock">
        <button
          id="login-btn-theme"
          type="button"
          className="glass-icon-btn"
          onClick={toggleQuickTheme}
          aria-label={resolvedTheme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'}
          title={resolvedTheme === 'dark' ? 'Modo claro' : 'Modo escuro'}
        >
          {resolvedTheme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
        </button>
      </div>

      <main className="login-card glass-surface" aria-labelledby="login-heading">
        <header className="login-brand">
          <div className="login-logo" aria-hidden="true">
            <Wallet size={24} strokeWidth={2.1} />
          </div>
          <div>
            <h1 id="login-heading" className="login-title">
              Minhas Finanças Pro
            </h1>
            <p className="login-description">
              Gestão financeira pessoal sincronizada com o seu Google Drive.
            </p>
          </div>
        </header>

        {!isConfigured && (
          <div className="login-alert login-alert-info" role="status">
            <Info size={16} />
            <span>Acesso com Google ainda não configurado neste ambiente.</span>
          </div>
        )}

        {(status === 'unauthorized' || status === 'error') && errorMessage && (
          <div className="login-alert login-alert-error" role="alert">
            <AlertTriangle size={16} />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="login-actions">
          <button
            id="btn-google-login"
            type="button"
            className="glass-button-primary login-google-btn"
            disabled={!isConfigured || isLoading}
            onClick={() => void signInWithGoogle()}
          >
            {isLoading ? 'Verificando conta Google...' : 'Entrar com Google'}
          </button>

          {IS_DEV_PREVIEW_ALLOWED && (
            <button
              id="btn-dev-preview"
              type="button"
              className="glass-button login-dev-btn"
              onClick={enterDevPreview}
            >
              Pré-visualização Local (Modo DEV)
            </button>
          )}
        </div>

        <footer className="login-footer">
          <span>Conta autorizada</span>
          <span className="login-email-chip">{allowedEmail}</span>
        </footer>
      </main>
    </div>
  );
}
