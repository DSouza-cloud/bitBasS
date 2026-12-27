import { LogIn, LogOut, UserCheck } from 'lucide-react';
import type { AccentId, AppSettings } from '../types/music';
import { getT } from '../i18n/translations';
import { BITBASS_ASSETS } from './BrandLogo';
import type { AuthSession } from './LoginView';

interface SettingsViewProps {
  settings: AppSettings;
  authSession: AuthSession | null;
  onChange: (next: AppSettings) => void;
  onOpenLogin: () => void;
  onSignOut: () => void;
}

const ACCENTS: Array<{ id: AccentId; label: string; color: string; gradient?: string }> = [
  {
    id: 'bitbass',
    label: 'bitBasS Oficial',
    color: '#00d4ff',
    gradient: 'linear-gradient(135deg, #9333ea 0%, #d946ef 32%, #2563eb 68%, #00e5ff 100%)',
  },
  { id: 'violet', label: 'Roxo Neon', color: '#9333ea' },
  { id: 'magenta', label: 'Magenta Pulse', color: '#d946ef' },
  { id: 'cobalt', label: 'Azul Elétrico', color: '#2563eb' },
  { id: 'cyan', label: 'Ciano Studio', color: '#00e5ff' },
  { id: 'monochrome', label: 'Monocromático', color: '#a1a1aa' },
];

export function SettingsView({
  settings,
  authSession,
  onChange,
  onOpenLogin,
  onSignOut,
}: SettingsViewProps) {
  const t = getT(settings.language);

  const toggle = (key: keyof AppSettings) => {
    onChange({ ...settings, [key]: !settings[key] });
  };

  return (
    <div className="w-full space-y-8 pb-10">
      <div className="border-b border-zinc-200 dark:border-white/10 pb-5">
        <h1
          className="font-display font-bold tracking-tight text-zinc-900 dark:text-white"
          style={{ fontSize: 'clamp(1.4rem, 2vw, 2rem)' }}
        >
          {t.settings.title}
        </h1>
      </div>

      {/* Official bitBasS Identity & Account Card */}
      <div className="rounded-2xl border border-zinc-200 dark:border-white/12 bg-white/82 dark:bg-[#080C1B]/82 backdrop-blur-md p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0">
          <img
            src={settings.theme === 'dark' ? BITBASS_ASSETS.appIconDark : BITBASS_ASSETS.appIconLight}
            alt="Ícone oficial do aplicativo bitBasS"
            className="w-16 h-16 rounded-2xl shrink-0 shadow-lg"
          />
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <span className="font-display text-lg font-bold tracking-tight">
                <span className="text-zinc-950 dark:text-white">bit</span>
                <span className="text-bitbass-gradient">BasS</span>
              </span>
              <span className="text-[11px] font-medium text-zinc-500 dark:text-cyan-300/80">
                · {settings.theme === 'dark' ? 'Neon / Navy' : '2D Light'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-300 truncate">
              <UserCheck size={13} className="text-[var(--accent)] shrink-0" />
              <span className="truncate">
                {authSession
                  ? authSession.isGuest
                    ? settings.language === 'pt-BR'
                      ? 'Sessão de ouvinte (sem conta vinculada)'
                      : 'Guest listener session'
                    : `${authSession.displayName}${authSession.email ? ` · ${authSession.email}` : ''}`
                  : settings.language === 'pt-BR'
                    ? 'Sessão ativa'
                    : 'Active session'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenLogin}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-bitbass-gradient text-white text-xs font-semibold shadow-md hover:opacity-95 transition-opacity"
          >
            <LogIn size={14} />
            {authSession?.isGuest
              ? settings.language === 'pt-BR'
                ? 'Fazer Login'
                : 'Sign In'
              : settings.language === 'pt-BR'
                ? 'Tela de Login / Trocar Conta'
                : 'Switch Account'}
          </button>
          {authSession && !authSession.isGuest && (
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-300 dark:border-white/15 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-red-500 transition-colors"
            >
              <LogOut size={14} />
              {settings.language === 'pt-BR' ? 'Sair' : 'Sign Out'}
            </button>
          )}
        </div>
      </div>

      {/* Language & Theme */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="rounded-xl border border-zinc-200 dark:border-white/12 bg-white/78 dark:bg-[#080C1B]/78 backdrop-blur-md p-5 space-y-3">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
            {t.settings.language}
          </h2>
          <div className="flex gap-2">
            {(
              [
                ['pt-BR', 'Português (BR)'],
                ['en', 'English'],
              ] as const
            ).map(([code, label]) => (
              <button
                key={code}
                type="button"
                onClick={() => onChange({ ...settings, language: code })}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-medium border transition-colors ${
                  settings.language === code
                    ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                    : 'border-zinc-300 dark:border-white/15 text-zinc-700 dark:text-zinc-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 dark:border-white/12 bg-white/78 dark:bg-[#080C1B]/78 backdrop-blur-md p-5 space-y-3">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
            {t.settings.theme}
          </h2>
          <div className="flex gap-2">
            {(
              [
                ['dark', t.settings.dark],
                ['light', t.settings.light],
              ] as const
            ).map(([theme, label]) => (
              <button
                key={theme}
                type="button"
                onClick={() => onChange({ ...settings, theme })}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-medium border transition-colors ${
                  settings.theme === theme
                    ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                    : 'border-zinc-300 dark:border-white/15 text-zinc-700 dark:text-zinc-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Accent Colors */}
      <div className="rounded-xl border border-zinc-200 dark:border-white/12 bg-white/78 dark:bg-[#080C1B]/78 backdrop-blur-md p-5 space-y-3">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
          {t.settings.accent}
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {ACCENTS.map((acc) => {
            const active = settings.accent === acc.id;
            return (
              <button
                key={acc.id}
                type="button"
                onClick={() => onChange({ ...settings, accent: acc.id })}
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg border text-xs font-medium transition-colors ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-zinc-950 dark:text-white font-semibold'
                    : 'border-zinc-200 dark:border-white/12 text-zinc-700 dark:text-zinc-300 hover:border-zinc-400 dark:hover:border-white/30'
                }`}
              >
                <span
                  className="w-3.5 h-3.5 rounded-full shrink-0"
                  style={{ background: acc.gradient || acc.color }}
                />
                <span className="truncate">{acc.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Layout & Behavior Toggles */}
      <div className="rounded-xl border border-zinc-200 dark:border-white/12 bg-white/78 dark:bg-[#080C1B]/78 backdrop-blur-md divide-y divide-zinc-200 dark:divide-white/10">
        {(
          [
            ['compactSidebar', t.settings.compactSidebar],
            ['showNowPlayingPanel', t.settings.showNowPlayingPanel],
            ['showAlbumColumn', t.settings.showAlbumColumn],
            ['autoplayRadio', t.settings.autoplayRadio],
          ] as const
        ).map(([key, label]) => (
          <div key={key} className="flex items-center justify-between gap-4 p-4">
            <span className="text-sm text-zinc-800 dark:text-zinc-200">{label}</span>
            <button
              type="button"
              onClick={() => toggle(key)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                settings[key]
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'bg-zinc-200 dark:bg-white/10 text-zinc-600 dark:text-zinc-400'
              }`}
            >
              {settings[key] ? 'ON' : 'OFF'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
