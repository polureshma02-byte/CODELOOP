import { KeyRound, Loader2, LogOut, Moon, Save, Sun, User } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { LANGUAGES } from '../lib/languages';
import type { SupportedLanguage, UserProfile } from '../types';

interface SettingsViewProps {
  user: UserProfile;
  theme: 'light' | 'dark';
  onSetTheme: (theme: 'light' | 'dark') => void;
  onUserUpdated: (user: UserProfile) => void;
  onLogout: () => void;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function SettingsView({
  user,
  theme,
  onSetTheme,
  onUserUpdated,
  onLogout,
  notify,
}: SettingsViewProps) {
  const [name, setName] = useState(user.name);
  const [bio, setBio] = useState(user.bio);
  const [defaultLanguage, setDefaultLanguage] = useState<SupportedLanguage>(user.defaultLanguage);
  const [fontSize, setFontSize] = useState(user.fontSize);
  const [tabSize, setTabSize] = useState(user.tabSize);
  const [wordWrap, setWordWrap] = useState(user.wordWrap);
  const [minimap, setMinimap] = useState(user.minimap);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await api.updateProfile({
        name,
        bio,
        defaultLanguage,
        fontSize,
        tabSize,
        wordWrap,
        minimap,
      });
      onUserUpdated(res.user);
      notify('success', 'Profile and editor preferences saved.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
    try {
      const res = await api.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      notify('success', res.message);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">Settings &amp; Profile</p>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
          Account, Theme &amp; Editor Preferences
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Personalize your Monaco code editor, default language, theme appearance, and account security.
        </p>
      </div>

      {/* Theme Appearance */}
      <div className="surface-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Interface Theme
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Saved automatically to your browser preferences
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => onSetTheme('light')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              theme === 'light'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            Light
          </button>
          <button
            type="button"
            onClick={() => onSetTheme('dark')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              theme === 'dark'
                ? 'bg-[#16213A] text-white shadow-sm'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Moon className="w-3.5 h-3.5" />
            Dark
          </button>
        </div>
      </div>

      {/* Profile & Editor form */}
      <form onSubmit={handleSaveProfile} className="surface-card p-6 space-y-5">
        <div className="flex items-center gap-2 text-base font-display font-semibold text-slate-900 dark:text-white">
          <User className="w-4 h-4 text-indigo-500" />
          Profile &amp; Monaco Editor Settings
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="set-name" className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Full Name
            </label>
            <input
              id="set-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="set-email" className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Email Address
            </label>
            <input
              id="set-email"
              type="email"
              disabled
              value={user.email}
              className="w-full px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#0A101E]/60 border border-slate-200 dark:border-slate-800 text-sm text-slate-500"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="set-bio" className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Bio
          </label>
          <textarea
            id="set-bio"
            rows={2}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="space-y-1.5">
            <label htmlFor="set-lang" className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Default Language
            </label>
            <select
              id="set-lang"
              value={defaultLanguage}
              onChange={(e) => setDefaultLanguage(e.target.value as SupportedLanguage)}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200"
            >
              {LANGUAGES.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="set-font" className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Editor Font Size ({fontSize}px)
            </label>
            <input
              id="set-font"
              type="range"
              min={12}
              max={20}
              value={fontSize}
              onChange={(e) => setFontSize(Number(e.target.value))}
              className="w-full accent-indigo-600 mt-2"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="set-tab" className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Indentation Tab Size
            </label>
            <select
              id="set-tab"
              value={tabSize}
              onChange={(e) => setTabSize(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200"
            >
              <option value={2}>2 Spaces</option>
              <option value={4}>4 Spaces</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs text-slate-700 dark:text-slate-300">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={wordWrap}
              onChange={(e) => setWordWrap(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Enable word wrap
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={minimap}
              onChange={(e) => setMinimap(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Show Monaco minimap
          </label>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60"
          >
            {savingProfile ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Save Preferences
          </button>
        </div>
      </form>

      {/* Password Security */}
      <form onSubmit={handleChangePassword} className="surface-card p-6 space-y-4">
        <div className="flex items-center gap-2 text-base font-display font-semibold text-slate-900 dark:text-white">
          <KeyRound className="w-4 h-4 text-indigo-500" />
          Update Password
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Current password"
            className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
          />
          <input
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password (min 8 chars)"
            className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
          />
        </div>
        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-rose-200 dark:border-rose-900/70 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>

          <button
            type="submit"
            disabled={savingPassword}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap disabled:opacity-60"
          >
            {savingPassword && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Change Password
          </button>
        </div>
      </form>
    </div>
  );
}
