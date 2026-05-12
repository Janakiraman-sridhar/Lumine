import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { BookOpen, Mail, Lock, User, Eye, EyeOff, ArrowRight, ChevronLeft } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import styles from './AuthPage.module.css';

type AuthMode = 'welcome' | 'login' | 'signup';

export default function AuthPage() {
  const location = useLocation();
  const state = location.state as { from?: string; mode?: 'login' | 'signup' } | null;
  const redirectTo = state?.from || '/library';
  const [mode, setMode] = useState<AuthMode>(() =>
    state?.mode === 'signup' ? 'signup' : state?.mode === 'login' ? 'login' : 'welcome'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showForgotInfo, setShowForgotInfo] = useState(false);
  const navigate = useNavigate();
  const { signIn, signUp, ssoSignIn, skipLogin } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      if (mode === 'login') {
        const result = await signIn(email, password);
        if (result.success) {
          navigate(redirectTo);
        } else {
          setError(result.error || 'Login failed');
        }
      } else if (mode === 'signup') {
        if (!displayName.trim()) {
          setError('Please enter your name');
          setLoading(false);
          return;
        }
        const result = await signUp(email, password, displayName);
        if (result.success) {
          navigate(redirectTo);
        } else {
          setError(result.error || 'Sign up failed');
        }
      }
    } catch {
      setError('An unexpected error occurred');
    }
    setLoading(false);
  };

  const handleSSO = (provider: 'google' | 'apple') => {
    ssoSignIn(provider);
    navigate(redirectTo);
  };

  const handleSkip = () => {
    skipLogin();
    navigate('/library');
  };

  return (
    <div className={styles.container}>
      {/* Background decoration */}
      <div className={styles.bgDecor}>
        <div className={styles.bgCircle1} />
        <div className={styles.bgCircle2} />
        <div className={styles.bgCircle3} />
      </div>

      <AnimatePresence mode="wait">
        {mode === 'welcome' ? (
          <motion.div
            key="welcome"
            className={styles.welcomeScreen}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, x: -50 }}
            transition={{ duration: 0.4 }}
          >
            <motion.div
              className={styles.logoSection}
              initial={{ y: 30, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.2, duration: 0.6 }}
            >
              <div className={styles.logoIcon}>
                <BookOpen size={48} strokeWidth={1.5} />
              </div>
              <h1 className={styles.appName}>Lumine</h1>
              <p className={styles.tagline}>Your personal reading sanctuary</p>
            </motion.div>

            <motion.div
              className={styles.illustration}
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: 0.4, duration: 0.6 }}
            >
              <div className={styles.bookStack}>
                <div className={styles.stackBook1} />
                <div className={styles.stackBook2} />
                <div className={styles.stackBook3} />
                <div className={styles.stackLamp}>
                  <div className={styles.lampGlow} />
                </div>
              </div>
            </motion.div>

            <motion.div
              className={styles.welcomeActions}
              initial={{ y: 30, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.6, duration: 0.6 }}
            >
              <p className={styles.welcomeText}>
                Read in any convenient way!<br />
                <span>Huge collection of your ebooks, organized beautifully.</span>
              </p>

              <button className={styles.primaryBtn} onClick={() => setMode('signup')}>
                Get Started
                <ArrowRight size={20} />
              </button>
              <button className={styles.secondaryBtn} onClick={() => setMode('login')}>
                Already have an account? <strong>Sign in</strong>
              </button>
              <button className={styles.skipBtn} onClick={handleSkip}>
                Skip for now
              </button>
            </motion.div>
          </motion.div>
        ) : (
          <motion.div
            key={mode}
            className={styles.formScreen}
            initial={{ opacity: 0, x: 50 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -50 }}
            transition={{ duration: 0.3 }}
          >
            <button className={styles.backBtn} onClick={() => { setMode('welcome'); setError(''); }}>
              <ChevronLeft size={24} />
            </button>

            <div className={styles.formHeader}>
              <div className={styles.formLogoSmall}>
                <BookOpen size={28} strokeWidth={1.5} />
              </div>
              <h2>{mode === 'login' ? 'Welcome back' : 'Create account'}</h2>
              <p>{mode === 'login' ? 'Sign in to continue reading' : 'Start your reading journey'}</p>
            </div>

            {/* SSO Buttons */}
            <div className={styles.ssoSection}>
              <button className={styles.ssoBtn} onClick={() => handleSSO('google')}>
                <svg viewBox="0 0 24 24" width="20" height="20">
                  <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
                  <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                  <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                  <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                </svg>
                Continue with Google
              </button>
              <button className={styles.ssoBtn} onClick={() => handleSSO('apple')}>
                <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                  <path d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z"/>
                </svg>
                Continue with Apple
              </button>
            </div>

            <div className={styles.divider}>
              <span>or continue with email</span>
            </div>

            <form className={styles.form} onSubmit={handleSubmit}>
              {mode === 'signup' && (
                <div className={styles.inputGroup}>
                  <User size={18} className={styles.inputIcon} />
                  <input
                    type="text"
                    placeholder="Full name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    required
                  />
                </div>
              )}
              <div className={styles.inputGroup}>
                <Mail size={18} className={styles.inputIcon} />
                <input
                  type="email"
                  placeholder="Email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className={styles.inputGroup}>
                <Lock size={18} className={styles.inputIcon} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                />
                <button
                  type="button"
                  className={styles.eyeBtn}
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>

              {mode === 'login' && (
                <p className={styles.forgotRow}>
                  <button
                    type="button"
                    className={styles.forgotLink}
                    onClick={() => setShowForgotInfo(true)}
                  >
                    Forgot password?
                  </button>
                </p>
              )}

              {showForgotInfo && (
                <motion.div
                  className={styles.forgotInfo}
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                >
                  <p>Lumine stores your account only on this device. There is no server to reset your password.</p>
                  <p>You can <strong>Skip for now</strong> to use the app without signing in, or <strong>Sign up</strong> with a new email to create a new account.</p>
                  <button type="button" className={styles.forgotClose} onClick={() => setShowForgotInfo(false)}>
                    Got it
                  </button>
                </motion.div>
              )}

              {error && (
                <motion.p
                  className={styles.error}
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                >
                  {error}
                </motion.p>
              )}

              <button
                type="submit"
                className={styles.submitBtn}
                disabled={loading}
              >
                {loading ? (
                  <span className={styles.spinner} />
                ) : (
                  <>
                    {mode === 'login' ? 'Sign In' : 'Create Account'}
                    <ArrowRight size={20} />
                  </>
                )}
              </button>
            </form>

            <p className={styles.switchMode}>
              {mode === 'login' ? (
                <>Don't have an account? <button onClick={() => { setMode('signup'); setError(''); setShowForgotInfo(false); }}>Sign up</button></>
              ) : (
                <>Already have an account? <button onClick={() => { setMode('login'); setError(''); setShowForgotInfo(false); }}>Sign in</button></>
              )}
            </p>

            <button className={styles.skipBtnSmall} onClick={handleSkip}>
              Skip for now
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
