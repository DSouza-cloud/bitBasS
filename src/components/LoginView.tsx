import { useState, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff, Lock, Mail, User, X } from 'lucide-react';
import type { Language } from '../types/music';
import { BITBASS_ASSETS } from './BrandLogo';

export interface AuthSession {
  displayName: string;
  email: string;
  isGuest: boolean;
  signedInAt: number;
}

interface LoginViewProps {
  lang: Language;
  initialSession?: AuthSession | null;
  onSuccess: (session: AuthSession) => void;
  onClose?: () => void;
}

export function LoginView({ lang, initialSession, onSuccess, onClose }: LoginViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState(initialSession?.displayName && !initialSession.isGuest ? initialSession.displayName : '');
  const [email, setEmail] = useState(initialSession?.email || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError(
        lang === 'pt-BR'
          ? 'Informe um e-mail válido para continuar.'
          : 'Please enter a valid email address.'
      );
      return;
    }
    if (password.trim().length < 4) {
      setError(
        lang === 'pt-BR'
          ? 'A senha deve ter pelo menos 4 caracteres.'
          : 'Password must be at least 4 characters.'
      );
      return;
    }
    setError('');
    const derivedName =
      name.trim() || cleanEmail.split('@')[0].replace(/[._-]+/g, ' ').trim() || 'Ouvinte bitBasS';

    onSuccess({
      displayName: derivedName,
      email: cleanEmail,
      isGuest: false,
      signedInAt: Date.now(),
    });
  };

  const handleGuestAccess = () => {
    onSuccess({
      displayName: lang === 'pt-BR' ? 'Ouvinte bitBasS' : 'bitBasS Listener',
      email: '',
      isGuest: true,
      signedInAt: Date.now(),
    });
  };

  return (
    <div className="relative h-[100dvh] w-full overflow-y-auto overflow-x-hidden bg-[#03050D] text-white flex items-start sm:items-center justify-center p-3 sm:p-6 lg:p-10">
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label={lang === 'pt-BR' ? 'Fechar' : 'Close'}
          className="fixed top-4 right-4 z-20 p-2 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-zinc-200 hover:text-white transition-colors"
        >
          <X size={18} />
        </button>
      )}
      {/* Deep navy & bitBasS spectrum ambient field */}
      <div aria-hidden="true" className="fixed inset-0 pointer-events-none overflow-hidden">
        <div
          className="absolute -top-32 -left-24 w-[36rem] h-[36rem] rounded-full blur-[120px] opacity-30"
          style={{ background: 'radial-gradient(circle, #9333EA 0%, #D946EF 45%, transparent 72%)' }}
        />
        <div
          className="absolute -bottom-32 -right-24 w-[38rem] h-[38rem] rounded-full blur-[130px] opacity-28"
          style={{ background: 'radial-gradient(circle, #00E5FF 0%, #2563EB 48%, transparent 74%)' }}
        />
      </div>

      <div className="relative z-10 w-full max-w-5xl my-auto rounded-3xl border border-white/12 bg-[#060916]/90 backdrop-blur-2xl shadow-[0_32px_100px_rgba(0,0,0,0.75)] overflow-hidden grid grid-cols-1 lg:grid-cols-2">
        {/* Left Showcase: Official bitBasS Neon Identity */}
        <div className="relative bg-[#020308] flex flex-col justify-between p-6 sm:p-8 lg:p-10 border-b lg:border-b-0 lg:border-r border-white/10">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <img
                src={BITBASS_ASSETS.appIconDark}
                alt="Ícone oficial bitBasS"
                className="w-10 h-10 rounded-xl shadow-lg"
              />
              <span className="font-display text-lg font-bold tracking-tight">
                <span className="text-white">bit</span>
                <span className="text-bitbass-gradient">BasS</span>
              </span>
            </div>
            <span className="text-[11px] font-medium tracking-wider uppercase text-cyan-300/80">
              Hi-Res Audio &amp; DSP
            </span>
          </div>

          <div className="my-6 flex items-center justify-center">
            <img
              src={BITBASS_ASSETS.neonRef}
              alt="bitBasS — Identidade visual neon oficial"
              className="w-full max-w-[420px] h-auto object-contain rounded-2xl drop-shadow-[0_12px_40px_rgba(59,130,246,0.28)]"
            />
          </div>

          <div className="space-y-2 text-center lg:text-left">
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white [text-wrap:balance]">
              {lang === 'pt-BR'
                ? 'Som de estúdio em alta definição.'
                : 'Studio-grade sound in every beat.'}
            </h1>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
              {lang === 'pt-BR'
                ? 'Catálogo integral, equalizador sub-bass de 10 bandas, modo cinema e sua biblioteca sincronizada.'
                : 'Full-length catalog, 10-band sub-bass DSP, cinema mode, and your personal music library.'}
            </p>
          </div>
        </div>

        {/* Right Panel: Clean Functional 2D Login Form */}
        <div className="p-6 sm:p-8 lg:p-10 flex flex-col justify-center space-y-6 bg-gradient-to-br from-[#090D1E] via-[#070B18] to-[#04060E]">
          <div className="flex flex-col items-center text-center space-y-3">
            <img
              src={BITBASS_ASSETS.lockup2d}
              alt="bitBasS"
              className="h-24 w-auto object-contain"
            />
            <div className="space-y-1">
              <h2 className="font-display text-xl font-bold tracking-tight text-white">
                {mode === 'login'
                  ? lang === 'pt-BR'
                    ? 'Entrar no bitBasS'
                    : 'Sign in to bitBasS'
                  : lang === 'pt-BR'
                    ? 'Criar perfil bitBasS'
                    : 'Create bitBasS profile'}
              </h2>
              <p className="text-xs text-zinc-400">
                {lang === 'pt-BR'
                  ? 'Acesse suas playlists, favoritas e perfis de equalização.'
                  : 'Access your playlists, favorites, and custom EQ profiles.'}
              </p>
            </div>
          </div>

          {/* Segmented Switch */}
          <div className="grid grid-cols-2 p-1 rounded-xl bg-white/[0.05] border border-white/10">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`py-2 text-xs font-semibold rounded-lg transition-all ${
                mode === 'login'
                  ? 'bg-bitbass-gradient text-white shadow-md'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {lang === 'pt-BR' ? 'Entrar' : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`py-2 text-xs font-semibold rounded-lg transition-all ${
                mode === 'register'
                  ? 'bg-bitbass-gradient text-white shadow-md'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {lang === 'pt-BR' ? 'Criar Conta' : 'Create Account'}
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'register' && (
              <div className="space-y-1">
                <label htmlFor="bitbass-name" className="text-xs font-medium text-zinc-300">
                  {lang === 'pt-BR' ? 'Nome artístico ou perfil' : 'Display name'}
                </label>
                <div className="relative flex items-center">
                  <User size={15} className="absolute left-3.5 text-cyan-400 pointer-events-none" />
                  <input
                    id="bitbass-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={lang === 'pt-BR' ? 'Seu nome' : 'Your name'}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-white/12 bg-[#040712]/80 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-cyan-400 transition-colors"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1">
              <label htmlFor="bitbass-email" className="text-xs font-medium text-zinc-300">
                E-mail
              </label>
              <div className="relative flex items-center">
                <Mail size={15} className="absolute left-3.5 text-purple-400 pointer-events-none" />
                <input
                  id="bitbass-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="voce@exemplo.com"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-white/12 bg-[#040712]/80 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-cyan-400 transition-colors"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="bitbass-password" className="text-xs font-medium text-zinc-300">
                {lang === 'pt-BR' ? 'Senha' : 'Password'}
              </label>
              <div className="relative flex items-center">
                <Lock size={15} className="absolute left-3.5 text-blue-400 pointer-events-none" />
                <input
                  id="bitbass-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-white/12 bg-[#040712]/80 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-cyan-400 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  className="absolute right-3 p-1 text-zinc-400 hover:text-white"
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            {error && <p className="text-xs text-fuchsia-400 font-medium">{error}</p>}

            <button
              type="submit"
              className="w-full py-3 px-4 rounded-xl bg-bitbass-gradient text-white text-sm font-semibold shadow-[0_8px_28px_rgba(59,130,246,0.35)] hover:opacity-95 active:scale-[0.99] transition-all flex items-center justify-center gap-2"
            >
              <span>
                {mode === 'login'
                  ? lang === 'pt-BR'
                    ? 'Entrar no bitBasS'
                    : 'Enter bitBasS'
                  : lang === 'pt-BR'
                    ? 'Criar conta e entrar'
                    : 'Create account & enter'}
              </span>
              <ArrowRight size={16} />
            </button>
          </form>

          <div className="pt-2 border-t border-white/10 space-y-2">
            <button
              type="button"
              onClick={handleGuestAccess}
              className="w-full py-2.5 px-4 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] text-xs font-semibold text-zinc-200 transition-colors"
            >
              {lang === 'pt-BR'
                ? 'Entrar agora sem conta (Modo Ouvinte)'
                : 'Continue as Guest Listener'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
