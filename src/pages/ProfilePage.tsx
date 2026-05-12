import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft, BookOpen, CheckCircle2, Clock, BookMarked,
  Pencil, Mail, Lock, LogOut, ChevronRight, User as UserIcon,
  Sparkles, Library, Trophy, Target, X, Check, AlertCircle,
  Sun, Moon, Cloud, Loader,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../hooks/useTheme';
import { useBooks, useBookStatuses, useReadingSessions } from '../hooks/useBooks';
import { useSync } from '../hooks/useSync';
import styles from './ProfilePage.module.css';

const AVATAR_OPTIONS = [
  '📚', '📖', '🦉', '🌙', '🔮', '🎨', '🌿', '🦋',
  '🐱', '🐶', '🌸', '🍂', '☕', '🎵', '🌊', '🔥',
  '⭐', '💎', '🌈', '🦊', '🐻', '🌻', '🍀', '🎭',
];

export default function ProfilePage() {
  const navigate = useNavigate();
  const {
    user, isAuthenticated, isSkipped,
    updateDisplayName, updateAvatar, updateEmail, updatePassword, signOut,
  } = useAuth();
  const { isDark, toggleTheme } = useTheme();

  const books = useBooks();
  const statuses = useBookStatuses();
  const sessions = useReadingSessions();

  // Edit states
  const [editingName, setEditingName] = useState(false);
  const [nameValue, setNameValue] = useState('');
  const [nameError, setNameError] = useState('');

  const [editingEmail, setEditingEmail] = useState(false);
  const [emailValue, setEmailValue] = useState('');
  const [emailError, setEmailError] = useState('');

  const [changingPassword, setChangingPassword] = useState(false);
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdError, setPwdError] = useState('');
  const [pwdSuccess, setPwdSuccess] = useState(false);

  const [showAvatarPicker, setShowAvatarPicker] = useState(false);
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);

  const isSSO = user?.provider === 'google' || user?.provider === 'apple';

  // Sync hooks
  const googleDriveSync = useSync('google-drive');
  const dropboxSync = useSync('dropbox');

  // Reading stats
  const stats = useMemo(() => {
    const totalBooks = books.length;
    const completed = statuses.filter(s => s.status === 'completed').length;
    const reading = statuses.filter(s => s.status === 'reading').length;
    const wantToRead = statuses.filter(s => s.status === 'want-to-read').length;

    const totalReadingTimeMs = sessions.reduce((sum, s) => {
      if (s.endTime && s.startTime) {
        return sum + (s.endTime - s.startTime);
      }
      return sum;
    }, 0);
    const totalReadingHours = Math.round(totalReadingTimeMs / (1000 * 60 * 60) * 10) / 10;

    const totalPagesRead = sessions.reduce((sum, s) => sum + s.pagesRead, 0);

    const avgProgress = totalBooks > 0
      ? Math.round(books.reduce((sum, b) => sum + b.progress, 0) / totalBooks)
      : 0;

    const favoriteCount = books.filter(b => b.isFavorite).length;

    return {
      totalBooks, completed, reading, wantToRead,
      totalReadingHours, totalPagesRead, avgProgress, favoriteCount,
    };
  }, [books, statuses, sessions]);

  // --- handlers ---

  const handleSaveName = async () => {
    const trimmed = nameValue.trim();
    if (!trimmed) {
      setNameError('Name cannot be empty');
      return;
    }
    if (trimmed.length < 2) {
      setNameError('Name must be at least 2 characters');
      return;
    }
    const result = await updateDisplayName(trimmed);
    if (!result.success) {
      setNameError(result.error || 'Failed to update name');
      return;
    }
    setEditingName(false);
    setNameError('');
  };

  const handleSaveEmail = async () => {
    const trimmed = emailValue.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setEmailError('Please enter a valid email');
      return;
    }
    const result = await updateEmail(trimmed);
    if (!result.success) {
      setEmailError(result.error || 'Failed to update email');
      return;
    }
    setEditingEmail(false);
    setEmailError('');
  };

  const handleSavePassword = async () => {
    setPwdError('');
    setPwdSuccess(false);
    if (!currentPwd) {
      setPwdError('Enter your current password');
      return;
    }
    if (newPwd.length < 6) {
      setPwdError('New password must be at least 6 characters');
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdError('Passwords do not match');
      return;
    }
    const result = await updatePassword(currentPwd, newPwd);
    if (!result.success) {
      setPwdError(result.error || 'Failed to change password');
      return;
    }
    setPwdSuccess(true);
    setCurrentPwd('');
    setNewPwd('');
    setConfirmPwd('');
    setTimeout(() => {
      setChangingPassword(false);
      setPwdSuccess(false);
    }, 1500);
  };

  const handleSelectAvatar = async (emoji: string) => {
    await updateAvatar(emoji);
    setShowAvatarPicker(false);
  };

  const handleSignOut = () => {
    signOut();
    navigate('/auth', { replace: true });
  };

  const userInitial = user?.displayName?.charAt(0)?.toUpperCase() || '?';

  return (
    <div className={styles.page}>
      {/* Header */}
      <header className={styles.header}>
        <div className={styles.headerTop}>
          <button className={styles.backBtn} onClick={() => navigate(-1)}>
            <ArrowLeft size={22} />
          </button>
          <h1 className={styles.headerTitle}>Profile</h1>
          <button className={styles.themeBtn} onClick={toggleTheme}>
            {isDark ? <Sun size={20} /> : <Moon size={20} />}
          </button>
        </div>
      </header>

      {/* Profile Card */}
      <section className={styles.profileCard}>
        <button className={styles.avatarBtn} onClick={() => setShowAvatarPicker(true)}>
          <div className={styles.avatar}>
            {user?.avatar ? (
              <span className={styles.avatarEmoji}>{user.avatar}</span>
            ) : (
              <span className={styles.avatarInitial}>{userInitial}</span>
            )}
          </div>
          <div className={styles.avatarEditBadge}>
            <Pencil size={12} />
          </div>
        </button>

        {editingName ? (
          <div className={styles.editField}>
            <input
              className={styles.editInput}
              value={nameValue}
              onChange={e => { setNameValue(e.target.value); setNameError(''); }}
              placeholder="Display name"
              autoFocus
              maxLength={30}
              onKeyDown={e => e.key === 'Enter' && handleSaveName()}
            />
            <div className={styles.editActions}>
              <button className={styles.editCancel} onClick={() => { setEditingName(false); setNameError(''); }}>
                <X size={18} />
              </button>
              <button className={styles.editSave} onClick={handleSaveName}>
                <Check size={18} />
              </button>
            </div>
            {nameError && <p className={styles.fieldError}>{nameError}</p>}
          </div>
        ) : (
          <button
            className={styles.displayName}
            onClick={() => {
              setNameValue(user?.displayName || '');
              setEditingName(true);
            }}
          >
            <h2>{user?.displayName || 'Guest'}</h2>
            <Pencil size={14} className={styles.editIcon} />
          </button>
        )}

        <p className={styles.email}>
          {user?.email || 'Not signed in'}
          {isSSO && (
            <span className={styles.ssoBadge}>
              {user?.provider === 'google' ? 'Google' : 'Apple'}
            </span>
          )}
        </p>
        {!isAuthenticated && isSkipped && (
          <p className={styles.guestNote}>You're browsing as a guest</p>
        )}
      </section>

      {/* Reading Stats */}
      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <Sparkles size={18} />
          <h3>Reading Stats</h3>
        </div>
        
        {/* Total Reading Time - Reading Goal Style */}
        <div className={styles.readingTimeWidget}>
          <div className={styles.progressRing}>
            <svg className={styles.svg} width="120" height="120" viewBox="0 0 120 120">
              <circle
                className={styles.circleBg}
                cx="60"
                cy="60"
                r="50"
                fill="none"
                strokeWidth="6"
              />
            </svg>
            <div className={styles.centerContent}>
              <div className={styles.hoursRead}>{stats.totalReadingHours}</div>
              <div className={styles.label}>hours</div>
            </div>
          </div>
          <div className={styles.rightContent}>
            <div className={styles.periodLabel}>All Time</div>
            <div className={styles.statsList}>
              <div className={styles.statRow}>
                <Library size={16} />
                <span>{stats.totalBooks} books</span>
              </div>
              <div className={styles.statRow}>
                <Trophy size={16} />
                <span>{stats.completed} completed</span>
              </div>
              <div className={styles.statRow}>
                <BookOpen size={16} />
                <span>{stats.reading} reading</span>
              </div>
              <div className={styles.statRow}>
                <BookMarked size={16} />
                <span>{stats.totalPagesRead} pages</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Cloud Sync */}
      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <Cloud size={18} />
          <h3>Cloud Sync</h3>
        </div>

        <div className={styles.settingsList}>
          {/* Google Drive */}
          <div className={styles.settingItem}>
            <div className={styles.syncItem}>
              <div className={styles.syncInfo}>
                <div className={styles.syncProvider}>
                  <span className={styles.syncIcon}>📁</span>
                  <div>
                    <span className={styles.settingName}>Google Drive</span>
                    {googleDriveSync.isAuthenticated ? (
                      <span className={styles.syncStatus}>
                        {googleDriveSync.lastSync
                          ? `Last synced ${new Date(googleDriveSync.lastSync).toLocaleDateString()}`
                          : 'Connected'}
                      </span>
                    ) : (
                      <span className={styles.syncStatus}>Not connected</span>
                    )}
                  </div>
                </div>
                {googleDriveSync.error && (
                  <span className={styles.syncError}>{googleDriveSync.error}</span>
                )}
              </div>
              <div className={styles.syncActions}>
                {googleDriveSync.isAuthenticated ? (
                  <>
                    <button
                      className={styles.btnSecondary}
                      onClick={async () => {
                        try {
                          await googleDriveSync.sync();
                        } catch (err) {
                          console.error('Sync failed:', err);
                        }
                      }}
                      disabled={googleDriveSync.isSyncing}
                    >
                      {googleDriveSync.isSyncing ? (
                        <Loader size={16} className={styles.spinner} />
                      ) : (
                        'Sync'
                      )}
                    </button>
                    <button
                      className={styles.btnSecondary}
                      onClick={googleDriveSync.disconnect}
                      disabled={googleDriveSync.isSyncing}
                    >
                      Disconnect
                    </button>
                  </>
                ) : (
                  <button
                    className={styles.btnPrimary}
                    onClick={async () => {
                      try {
                        await googleDriveSync.authenticate();
                      } catch (err) {
                        console.error('Authentication failed:', err);
                      }
                    }}
                    disabled={googleDriveSync.isSyncing}
                  >
                    Connect
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Dropbox */}
          <div className={styles.settingItem}>
            <div className={styles.syncItem}>
              <div className={styles.syncInfo}>
                <div className={styles.syncProvider}>
                  <span className={styles.syncIcon}>📦</span>
                  <div>
                    <span className={styles.settingName}>Dropbox</span>
                    {dropboxSync.isAuthenticated ? (
                      <span className={styles.syncStatus}>
                        {dropboxSync.lastSync
                          ? `Last synced ${new Date(dropboxSync.lastSync).toLocaleDateString()}`
                          : 'Connected'}
                      </span>
                    ) : (
                      <span className={styles.syncStatus}>Not connected</span>
                    )}
                  </div>
                </div>
                {dropboxSync.error && (
                  <span className={styles.syncError}>{dropboxSync.error}</span>
                )}
              </div>
              <div className={styles.syncActions}>
                {dropboxSync.isAuthenticated ? (
                  <>
                    <button
                      className={styles.btnSecondary}
                      onClick={async () => {
                        try {
                          await dropboxSync.sync();
                        } catch (err) {
                          console.error('Sync failed:', err);
                        }
                      }}
                      disabled={dropboxSync.isSyncing}
                    >
                      {dropboxSync.isSyncing ? (
                        <Loader size={16} className={styles.spinner} />
                      ) : (
                        'Sync'
                      )}
                    </button>
                    <button
                      className={styles.btnSecondary}
                      onClick={dropboxSync.disconnect}
                      disabled={dropboxSync.isSyncing}
                    >
                      Disconnect
                    </button>
                  </>
                ) : (
                  <button
                    className={styles.btnPrimary}
                    onClick={async () => {
                      try {
                        await dropboxSync.authenticate();
                      } catch (err) {
                        console.error('Authentication failed:', err);
                      }
                    }}
                    disabled={dropboxSync.isSyncing}
                  >
                    Connect
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Account Settings */}
      {isAuthenticated && user && (
        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <UserIcon size={18} />
            <h3>Account</h3>
          </div>

          <div className={styles.settingsList}>
            {/* Email */}
            {!isSSO && (
              <div className={styles.settingItem}>
                {editingEmail ? (
                  <div className={styles.settingEdit}>
                    <label className={styles.settingLabel}>
                      <Mail size={16} />
                      Change Email
                    </label>
                    <input
                      className={styles.settingInput}
                      type="email"
                      value={emailValue}
                      onChange={e => { setEmailValue(e.target.value); setEmailError(''); }}
                      placeholder="new@email.com"
                      autoFocus
                      onKeyDown={e => e.key === 'Enter' && handleSaveEmail()}
                    />
                    {emailError && <p className={styles.fieldError}>{emailError}</p>}
                    <div className={styles.settingBtns}>
                      <button className={styles.btnSecondary} onClick={() => { setEditingEmail(false); setEmailError(''); }}>
                        Cancel
                      </button>
                      <button className={styles.btnPrimary} onClick={handleSaveEmail}>
                        Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <button className={styles.settingBtn} onClick={() => { setEmailValue(user.email); setEditingEmail(true); }}>
                    <div className={styles.settingInfo}>
                      <Mail size={18} className={styles.settingIcon} />
                      <div>
                        <span className={styles.settingName}>Email</span>
                        <span className={styles.settingValue}>{user.email}</span>
                      </div>
                    </div>
                    <ChevronRight size={18} className={styles.chevron} />
                  </button>
                )}
              </div>
            )}

            {/* Password */}
            {!isSSO && (
              <div className={styles.settingItem}>
                {changingPassword ? (
                  <div className={styles.settingEdit}>
                    <label className={styles.settingLabel}>
                      <Lock size={16} />
                      Change Password
                    </label>
                    {pwdSuccess ? (
                      <div className={styles.successMsg}>
                        <CheckCircle2 size={20} />
                        <span>Password updated!</span>
                      </div>
                    ) : (
                      <>
                        <input
                          className={styles.settingInput}
                          type="password"
                          value={currentPwd}
                          onChange={e => { setCurrentPwd(e.target.value); setPwdError(''); }}
                          placeholder="Current password"
                          autoFocus
                        />
                        <input
                          className={styles.settingInput}
                          type="password"
                          value={newPwd}
                          onChange={e => { setNewPwd(e.target.value); setPwdError(''); }}
                          placeholder="New password (min 6 chars)"
                        />
                        <input
                          className={styles.settingInput}
                          type="password"
                          value={confirmPwd}
                          onChange={e => { setConfirmPwd(e.target.value); setPwdError(''); }}
                          placeholder="Confirm new password"
                          onKeyDown={e => e.key === 'Enter' && handleSavePassword()}
                        />
                        {pwdError && <p className={styles.fieldError}>{pwdError}</p>}
                        <div className={styles.settingBtns}>
                          <button className={styles.btnSecondary} onClick={() => {
                            setChangingPassword(false);
                            setPwdError('');
                            setCurrentPwd('');
                            setNewPwd('');
                            setConfirmPwd('');
                          }}>
                            Cancel
                          </button>
                          <button className={styles.btnPrimary} onClick={handleSavePassword}>
                            Update
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <button className={styles.settingBtn} onClick={() => setChangingPassword(true)}>
                    <div className={styles.settingInfo}>
                      <Lock size={18} className={styles.settingIcon} />
                      <div>
                        <span className={styles.settingName}>Password</span>
                        <span className={styles.settingValue}>Change your password</span>
                      </div>
                    </div>
                    <ChevronRight size={18} className={styles.chevron} />
                  </button>
                )}
              </div>
            )}

            {isSSO && (
              <div className={styles.ssoNotice}>
                <AlertCircle size={16} />
                <span>
                  Signed in via {user.provider === 'google' ? 'Google' : 'Apple'}.
                  Email and password are managed by your SSO provider.
                </span>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Sign Out */}
      <section className={styles.section}>
        <button
          className={styles.signOutBtn}
          onClick={() => setShowSignOutConfirm(true)}
        >
          <LogOut size={18} />
          {isAuthenticated ? 'Sign Out' : 'Sign In'}
        </button>
      </section>

      <div className={styles.bottomSpacer} />

      {/* Avatar Picker Modal */}
      <AnimatePresence>
        {showAvatarPicker && (
          <motion.div
            className={styles.overlay}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowAvatarPicker(false)}
          >
            <motion.div
              className={styles.modal}
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 30, stiffness: 400 }}
              onClick={e => e.stopPropagation()}
            >
              <div className={styles.modalHandle} />
              <h3>Choose Avatar</h3>
              <div className={styles.avatarGrid}>
                {AVATAR_OPTIONS.map(emoji => (
                  <button
                    key={emoji}
                    className={`${styles.avatarOption} ${user?.avatar === emoji ? styles.avatarOptionActive : ''}`}
                    onClick={() => handleSelectAvatar(emoji)}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
              <button
                className={styles.btnSecondary}
                style={{ width: '100%', marginTop: 12 }}
                onClick={() => setShowAvatarPicker(false)}
              >
                Cancel
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sign Out Confirmation */}
      <AnimatePresence>
        {showSignOutConfirm && (
          <motion.div
            className={styles.overlay}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowSignOutConfirm(false)}
          >
            <motion.div
              className={styles.confirmModal}
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              onClick={e => e.stopPropagation()}
            >
              <h3>{isAuthenticated ? 'Sign Out?' : 'Sign In'}</h3>
              <p>
                {isAuthenticated
                  ? 'Your books and reading progress are stored locally and will remain on this device.'
                  : 'Create an account or sign in to sync your library.'}
              </p>
              <div className={styles.confirmBtns}>
                <button className={styles.btnSecondary} onClick={() => setShowSignOutConfirm(false)}>
                  Cancel
                </button>
                <button
                  className={isAuthenticated ? styles.btnDanger : styles.btnPrimary}
                  onClick={handleSignOut}
                >
                  {isAuthenticated ? 'Sign Out' : 'Go to Sign In'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
