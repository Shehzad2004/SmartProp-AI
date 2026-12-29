import React, { useState } from 'react';
import {
  Mail,
  Lock,
  User,
  Sparkles,
  Home,
  ArrowRight,
  Loader2,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Briefcase,
  Building2,
  MessageSquare,
  Bell,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { auth } from '../lib/firebase';
import {
  signInWithPopup,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut,
} from 'firebase/auth';
import { motion } from 'motion/react';
import { UserRole } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { upsertUserProfile } from '../services/agentService';

export default function AuthPage() {
  const { user: currentUser, profile, isAgent } = useAuth();
  const [isLogin, setIsLogin] = useState(true);
  const [loading, setLoading] = useState(false);
  const [selectedRole, setSelectedRole] = useState<UserRole.BUYER_SELLER | UserRole.AGENT>(
    UserRole.BUYER_SELLER
  );
  const [fullName, setFullName] = useState('');
  const [agencyName, setAgencyName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const navigate = useNavigate();

  const redirectForRole = (role: UserRole) => {
    if (role === UserRole.AGENT) {
      navigate('/agent', { replace: true });
    } else {
      navigate('/', { replace: true });
    }
  };

  const getFriendlyErrorMessage = (errCode: string, defaultMsg: string) => {
    switch (errCode) {
      case 'auth/invalid-email':
        return 'Please enter a valid email address.';
      case 'auth/user-disabled':
        return 'This account has been disabled.';
      case 'auth/user-not-found':
      case 'auth/wrong-password':
      case 'auth/invalid-credential':
        return 'Invalid email or password. Please check your credentials or create an account.';
      case 'auth/email-already-in-use':
        return 'An account with this email already exists. Please switch to Sign In.';
      case 'auth/weak-password':
        return 'Password should be at least 6 characters.';
      case 'auth/popup-closed-by-user':
        return 'Sign-in popup was closed before completion. Please try again.';
      case 'auth/popup-blocked':
        return 'Pop-up was blocked by your browser. Please allow pop-ups to continue with Google.';
      case 'auth/operation-not-allowed':
        return 'Email/Password sign-in is not enabled in your Firebase Authentication Console yet. Enable the Email/Password provider in Firebase Console -> Authentication -> Sign-in method, or use Continue with Google above.';
      default:
        return defaultMsg;
    }
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    setError('');
    setSuccessMessage('');
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    try {
      const result = await signInWithPopup(auth, provider);
      await upsertUserProfile(result.user, selectedRole, {
        agencyName: agencyName.trim() || undefined,
      });
      setSuccessMessage(
        selectedRole === UserRole.AGENT
          ? 'Signed in to Agent Portal!'
          : 'Signed in as Buyer / Seller!'
      );
      redirectForRole(selectedRole);
    } catch (err: unknown) {
      const authErr = err as { code?: string; message?: string };
      setError(
        getFriendlyErrorMessage(authErr.code || '', authErr.message || 'Google sign in failed')
      );
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMessage('');

    if (!email.trim() || !password.trim()) {
      setError('Please enter both email and password.');
      return;
    }

    if (!isLogin && !fullName.trim()) {
      setError('Please enter your full name.');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);

    try {
      if (isLogin) {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        await upsertUserProfile(cred.user, selectedRole, {
          agencyName: agencyName.trim() || undefined,
        });
        setSuccessMessage('Signed in successfully!');
        redirectForRole(selectedRole);
      } else {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(cred.user, {
          displayName: fullName.trim(),
        });
        await upsertUserProfile(cred.user, selectedRole, {
          displayName: fullName.trim(),
          agencyName: agencyName.trim() || undefined,
        });
        setSuccessMessage('Account created successfully!');
        redirectForRole(selectedRole);
      }
    } catch (err: unknown) {
      const authErr = err as { code?: string; message?: string };
      setError(
        getFriendlyErrorMessage(authErr.code || '', authErr.message || 'Authentication failed')
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSwitchActiveRole = async (targetRole: UserRole.BUYER_SELLER | UserRole.AGENT) => {
    if (!currentUser) return;
    setLoading(true);
    setError('');
    try {
      await upsertUserProfile(currentUser, targetRole);
      redirectForRole(targetRole);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to switch role.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    setLoading(true);
    try {
      await signOut(auth);
      setSuccessMessage('Successfully signed out.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error signing out.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:p-6 bg-slate-50">
      <div className="max-w-6xl w-full grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
        {/* Left Side: Branding */}
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          className="hidden lg:block"
        >
          <div className="bg-indigo-600 w-20 h-20 rounded-[2rem] flex items-center justify-center mb-10 shadow-2xl shadow-indigo-200">
            <Home className="h-10 w-10 text-white" />
          </div>
          <h1 className="text-6xl xl:text-7xl font-black text-slate-950 leading-[1.05] tracking-tight mb-8">
            SmartProp <br />
            <span className="text-indigo-600">Real Estate.</span>
          </h1>
          <p className="text-xl text-slate-500 max-w-md leading-relaxed font-medium">
            Sign in as a <span className="text-slate-900 font-bold">Buyer / Seller</span> to explore and trade properties, or enter as an{' '}
            <span className="text-indigo-600 font-bold">Agent</span> for real-time client messaging and live client alerts.
          </p>

          <div className="mt-12 space-y-6">
            {[
              {
                icon: Sparkles,
                text: 'AI Price Valuations & Property Match Alerts',
                color: 'text-amber-500',
                bg: 'bg-amber-50',
              },
              {
                icon: MessageSquare,
                text: 'Direct Real-Time Client & Agent Messaging',
                color: 'text-indigo-600',
                bg: 'bg-indigo-50',
              },
              {
                icon: Bell,
                text: 'Instant Client Activity & Offer Notifications',
                color: 'text-emerald-600',
                bg: 'bg-emerald-50',
              },
            ].map((item, i) => (
              <div key={i} className="flex items-center space-x-5">
                <div className={`p-3 ${item.bg} rounded-2xl`}>
                  <item.icon className={`h-6 w-6 ${item.color}`} />
                </div>
                <span className="font-black text-slate-700 tracking-tight">{item.text}</span>
              </div>
            ))}
          </div>
        </motion.div>

        {/* Right Side: Sign In / Sign Up Card */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white p-7 sm:p-10 rounded-[3rem] border border-slate-100 shadow-[0_32px_64px_-15px_rgba(0,0,0,0.08)]"
        >
          {currentUser ? (
            /* Active Session View */
            <div className="text-center space-y-6 py-4">
              <div className="w-20 h-20 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center mx-auto border-2 border-emerald-100">
                <CheckCircle2 className="h-10 w-10" />
              </div>
              <div>
                <h2 className="text-3xl font-black text-slate-950 tracking-tight">Active Account</h2>
                <p className="text-slate-500 font-medium text-sm mt-1">
                  Signed in as {isAgent ? 'Certified Agent' : 'Buyer / Seller'}
                </p>
              </div>
              <div className="bg-slate-50 p-6 rounded-2xl border border-slate-100 text-left space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                    Workspace Mode
                  </span>
                  <span className="text-xs font-black bg-indigo-50 text-indigo-700 px-3 py-1 rounded-md uppercase">
                    {isAgent ? 'Agent Portal' : 'Buyer / Seller'}
                  </span>
                </div>
                <p className="font-black text-slate-900 text-base">
                  {profile?.displayName || currentUser.displayName || 'SmartProp Member'}
                </p>
                <p className="text-xs text-slate-500 font-semibold">{currentUser.email}</p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleSwitchActiveRole(UserRole.BUYER_SELLER)}
                  className={`py-3.5 px-4 rounded-2xl border-2 text-xs font-black uppercase tracking-wider transition cursor-pointer ${
                    !isAgent
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                      : 'border-slate-100 text-slate-600 hover:border-indigo-300'
                  }`}
                >
                  Enter Buyer / Seller
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleSwitchActiveRole(UserRole.AGENT)}
                  className={`py-3.5 px-4 rounded-2xl border-2 text-xs font-black uppercase tracking-wider transition cursor-pointer ${
                    isAgent
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                      : 'border-slate-100 text-slate-600 hover:border-indigo-300'
                  }`}
                >
                  Enter Agent Portal
                </button>
              </div>

              <button
                type="button"
                onClick={handleSignOut}
                disabled={loading}
                className="w-full py-4 border-2 border-slate-100 text-slate-600 hover:text-red-600 hover:border-red-100 rounded-2xl font-black text-xs uppercase tracking-widest transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </div>
          ) : (
            /* Sign In / Sign Up Entry Flow */
            <div className="space-y-6">
              {/* Mobile Brand Header */}
              <div className="flex lg:hidden items-center justify-center gap-2.5 mb-2">
                <div className="bg-indigo-600 p-2 rounded-xl">
                  <Home className="h-5 w-5 text-white" />
                </div>
                <span className="text-xl font-black text-slate-950 tracking-tight">SmartProp AI</span>
              </div>

              {/* Mode Switcher: Sign In / Sign Up */}
              <div className="grid grid-cols-2 bg-slate-100 p-1.5 rounded-2xl">
                <button
                  type="button"
                  onClick={() => {
                    setIsLogin(true);
                    setError('');
                    setSuccessMessage('');
                  }}
                  className={`py-3 rounded-xl text-xs font-black uppercase tracking-widest transition cursor-pointer ${
                    isLogin ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsLogin(false);
                    setError('');
                    setSuccessMessage('');
                  }}
                  className={`py-3 rounded-xl text-xs font-black uppercase tracking-widest transition cursor-pointer ${
                    !isLogin ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Sign Up
                </button>
              </div>

              <div className="text-center">
                <h2 className="text-3xl font-black text-slate-950 tracking-tight">
                  {isLogin ? 'Welcome Back' : 'Create Your Account'}
                </h2>
                <p className="text-slate-500 font-medium text-sm mt-1">
                  Choose your portal role and sign in to continue
                </p>
              </div>

              {/* Two Role Options: Buyer/Seller and Agent */}
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2.5 px-1">
                  Select Account Option
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedRole(UserRole.BUYER_SELLER)}
                    className={`p-4 rounded-2xl border-2 text-left transition cursor-pointer flex items-start gap-3 ${
                      selectedRole === UserRole.BUYER_SELLER
                        ? 'border-indigo-600 bg-indigo-50/70 shadow-sm'
                        : 'border-slate-100 bg-slate-50/60 hover:border-slate-200'
                    }`}
                  >
                    <div
                      className={`p-2.5 rounded-xl shrink-0 ${
                        selectedRole === UserRole.BUYER_SELLER
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white text-slate-500 border border-slate-200'
                      }`}
                    >
                      <Home className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-sm font-black text-slate-950">Buyer / Seller</p>
                      <p className="text-[11px] text-slate-500 font-medium leading-snug mt-0.5">
                        Search, value, list properties &amp; make offers
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedRole(UserRole.AGENT)}
                    className={`p-4 rounded-2xl border-2 text-left transition cursor-pointer flex items-start gap-3 ${
                      selectedRole === UserRole.AGENT
                        ? 'border-indigo-600 bg-indigo-50/70 shadow-sm'
                        : 'border-slate-100 bg-slate-50/60 hover:border-slate-200'
                    }`}
                  >
                    <div
                      className={`p-2.5 rounded-xl shrink-0 ${
                        selectedRole === UserRole.AGENT
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white text-slate-500 border border-slate-200'
                      }`}
                    >
                      <Briefcase className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-sm font-black text-slate-950">Agent</p>
                      <p className="text-[11px] text-slate-500 font-medium leading-snug mt-0.5">
                        Client messaging, live alerts &amp; inquiries
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              {/* Google Sign In / Sign Up */}
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={loading}
                className="w-full py-4 border-2 border-slate-200 rounded-2xl flex items-center justify-center space-x-3 font-black uppercase tracking-wider text-xs text-slate-800 hover:border-indigo-600 hover:bg-indigo-50/30 transition disabled:opacity-50 cursor-pointer"
              >
                <img
                  src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg"
                  className="h-5 w-5"
                  alt="Google"
                />
                <span>
                  Continue with Google as {selectedRole === UserRole.AGENT ? 'Agent' : 'Buyer / Seller'}
                </span>
              </button>

              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-100"></div>
                </div>
                <div className="relative flex justify-center text-[10px] uppercase tracking-[0.25em] font-black text-slate-400 bg-white px-4">
                  Or with Email
                </div>
              </div>

              {/* Email & Password Form */}
              <form onSubmit={handleEmailAuth} className="space-y-4">
                {!isLogin && (
                  <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5 px-1">
                      Full Name
                    </label>
                    <div className="relative">
                      <User className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
                      <input
                        type="text"
                        placeholder="e.g. Zeeshan Khan"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full pl-12 pr-4 py-3.5 bg-slate-50 border-2 border-slate-100 rounded-2xl text-sm font-semibold focus:border-indigo-600 focus:bg-white transition"
                        required={!isLogin}
                      />
                    </div>
                  </div>
                )}

                {!isLogin && selectedRole === UserRole.AGENT && (
                  <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5 px-1">
                      Agency / Brokerage Name (Optional)
                    </label>
                    <div className="relative">
                      <Building2 className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
                      <input
                        type="text"
                        placeholder="e.g. Capital Estates Islamabad"
                        value={agencyName}
                        onChange={(e) => setAgencyName(e.target.value)}
                        className="w-full pl-12 pr-4 py-3.5 bg-slate-50 border-2 border-slate-100 rounded-2xl text-sm font-semibold focus:border-indigo-600 focus:bg-white transition"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5 px-1">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
                    <input
                      type="email"
                      placeholder="you@domain.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full pl-12 pr-4 py-3.5 bg-slate-50 border-2 border-slate-100 rounded-2xl text-sm font-semibold focus:border-indigo-600 focus:bg-white transition"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5 px-1">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
                    <input
                      type="password"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pl-12 pr-4 py-3.5 bg-slate-50 border-2 border-slate-100 rounded-2xl text-sm font-semibold focus:border-indigo-600 focus:bg-white transition"
                      required
                      minLength={6}
                    />
                  </div>
                </div>

                {error && (
                  <div className="p-3.5 bg-red-50 border border-red-200/70 rounded-xl flex items-start gap-2.5 text-red-700 text-xs font-semibold leading-relaxed">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                {successMessage && (
                  <div className="p-3.5 bg-emerald-50 border border-emerald-200/70 rounded-xl flex items-center gap-2 text-emerald-700 text-xs font-semibold">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{successMessage}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-indigo-700 transition shadow-xl shadow-indigo-100 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 mt-2"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Signing in...</span>
                    </>
                  ) : (
                    <>
                      <span>
                        {isLogin
                          ? `Sign In as ${selectedRole === UserRole.AGENT ? 'Agent' : 'Buyer / Seller'}`
                          : `Sign Up as ${selectedRole === UserRole.AGENT ? 'Agent' : 'Buyer / Seller'}`}
                      </span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </form>
            </div>
          )}
        </motion.div>
      </div>
    </div>
  );
}
