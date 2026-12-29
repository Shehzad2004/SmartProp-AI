import React, { useEffect, useState } from 'react';
import {
  Home,
  Search,
  PlusCircle,
  MessageSquare,
  LayoutDashboard,
  Calculator,
  Menu,
  X,
  LogOut,
  Sparkles,
  FileText,
  Briefcase,
  Bell,
  UserCheck,
  Calendar,
} from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { auth } from '../lib/firebase';
import { signOut } from 'firebase/auth';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '../lib/utils';
import { useAuth } from '../contexts/AuthContext';
import { subscribeAgentNotifications } from '../services/agentService';
import FloatingChatbot from './FloatingChatbot';
import NotificationCenter from './NotificationCenter';

export default function Layout({ children }: { children: React.ReactNode }) {
  const { user, profile, isAgent } = useAuth();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [agentUnreadAlerts, setAgentUnreadAlerts] = useState(0);
  const location = useLocation();

  useEffect(() => {
    if (!user || !isAgent) {
      setAgentUnreadAlerts(0);
      return;
    }
    const unsub = subscribeAgentNotifications(user.uid, (list) => {
      setAgentUnreadAlerts(list.filter((n) => !n.read).length);
    });
    return () => unsub();
  }, [user, isAgent]);

  const buyerNavigation = [
    { name: 'Home', href: '/', icon: Home },
    { name: 'Buy', href: '/search', icon: Search },
    { name: 'AI Predictor', href: '/predict', icon: Sparkles },
    { name: 'Mortgage', href: '/calculator', icon: Calculator },
  ];

  const agentNavigation = [
    { name: 'Agent Portal', href: '/agent', icon: Briefcase },
    { name: 'Client Messages', href: '/agent?tab=messages', icon: MessageSquare },
    { name: 'Client Alerts', href: '/agent?tab=notifications', icon: Bell },
    { name: 'Visit Bookings', href: '/agent?tab=visits', icon: Calendar },
    { name: 'Listings', href: '/my-properties', icon: LayoutDashboard },
  ];

  const navigation = isAgent ? agentNavigation : buyerNavigation;

  const authNavigation = isAgent
    ? []
    : [
        { name: 'My Visits', href: '/buyer-dashboard?tab=visits', icon: Calendar },
        { name: 'My Listings', href: '/my-properties', icon: LayoutDashboard },
        { name: 'My Offers', href: '/buyer-dashboard', icon: FileText },
        { name: 'Messages', href: '/messages', icon: MessageSquare },
      ];

  const isNavItemActive = (href: string) => {
    const [path, query] = href.split('?');
    if (!query) {
      return location.pathname === path && !location.search;
    }
    return location.pathname === path && location.search === `?${query}`;
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col font-sans">
      <nav className="bg-white border-b border-gray-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16">
            <div className="flex items-center">
              <Link to={isAgent ? '/agent' : '/'} className="flex items-center space-x-2">
                <div className="bg-indigo-600 p-2 rounded-lg">
                  <Home className="h-6 w-6 text-white" />
                </div>
                <span className="text-xl font-bold text-slate-950 tracking-tight">SmartProp AI</span>
              </Link>
              <div className="hidden md:ml-8 md:flex md:space-x-2">
                {navigation.map((item) => (
                  <Link
                    key={item.name}
                    to={item.href}
                    className={cn(
                      'px-3 py-2 rounded-md text-sm font-medium transition-colors flex items-center gap-1.5',
                      isNavItemActive(item.href)
                        ? 'bg-indigo-50 text-indigo-700 font-bold'
                        : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                    )}
                  >
                    <span>{item.name}</span>
                    {item.href === '/agent?tab=notifications' && agentUnreadAlerts > 0 && (
                      <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center">
                        {agentUnreadAlerts > 9 ? '9+' : agentUnreadAlerts}
                      </span>
                    )}
                  </Link>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-4">
              {user ? (
                <>
                  <Link
                    to="/my-properties"
                    className="hidden md:flex bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-indigo-700 transition items-center gap-2"
                  >
                    <PlusCircle className="h-4 w-4" />
                    List Property
                  </Link>
                  <div className="flex items-center space-x-2 md:pl-4 md:border-l md:border-slate-200">
                    {isAgent ? (
                      <Link
                        to="/agent?tab=notifications"
                        title="Client Notifications"
                        className="relative p-2 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition"
                      >
                        <Bell className="h-5 w-5" />
                        {agentUnreadAlerts > 0 && (
                          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center shadow-sm">
                            {agentUnreadAlerts > 9 ? '9+' : agentUnreadAlerts}
                          </span>
                        )}
                      </Link>
                    ) : (
                      <NotificationCenter user={user} />
                    )}

                    <div className="hidden md:flex items-center space-x-2">
                      {authNavigation.map((item) => (
                        <Link
                          key={item.name}
                          to={item.href}
                          title={item.name}
                          className={cn(
                            'p-2 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition',
                            location.pathname === item.href && 'text-indigo-600 bg-indigo-50'
                          )}
                        >
                          <item.icon className="h-5 w-5" />
                        </Link>
                      ))}

                      <Link
                        to="/login"
                        title="Account & Role"
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 text-xs font-bold flex items-center gap-1.5 transition"
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        <span>{isAgent ? 'Agent' : 'Buyer/Seller'}</span>
                      </Link>

                      <button
                        onClick={() => signOut(auth)}
                        title="Sign Out"
                        className="p-2 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 transition cursor-pointer"
                      >
                        <LogOut className="h-5 w-5" />
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="hidden md:flex items-center gap-2">
                  <Link
                    to="/login"
                    className="bg-slate-900 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-slate-800 transition"
                  >
                    Sign In
                  </Link>
                </div>
              )}

              <div className="flex md:hidden items-center">
                <button
                  onClick={() => setIsMenuOpen(!isMenuOpen)}
                  className="p-2 rounded-md text-gray-400 hover:text-gray-500 hover:bg-gray-100 focus:outline-none"
                  aria-label="Toggle navigation menu"
                >
                  {isMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
                </button>
              </div>
            </div>
          </div>
        </div>

        <AnimatePresence>
          {isMenuOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="md:hidden bg-white border-t border-gray-200 overflow-hidden"
            >
              <div className="px-2 pt-2 pb-3 space-y-1">
                {[...navigation, ...authNavigation].map((item) => (
                  <Link
                    key={item.name}
                    to={item.href}
                    onClick={() => setIsMenuOpen(false)}
                    className={cn(
                      'block px-3 py-2 rounded-md text-base font-medium flex items-center space-x-3',
                      isNavItemActive(item.href)
                        ? 'bg-indigo-50 text-indigo-700'
                        : 'text-gray-500 hover:text-gray-900 hover:bg-gray-100'
                    )}
                  >
                    <item.icon className="h-5 w-5" />
                    <span>{item.name}</span>
                  </Link>
                ))}
                <Link
                  to="/login"
                  onClick={() => setIsMenuOpen(false)}
                  className="block px-3 py-2 rounded-md text-base font-medium flex items-center space-x-3 text-indigo-600 hover:bg-indigo-50"
                >
                  <UserCheck className="h-5 w-5" />
                  <span>Account ({profile?.displayName || 'Switch Role'})</span>
                </Link>
              </div>
              <div className="pt-4 pb-3 border-t border-gray-200 px-5">
                {user && (
                  <button
                    onClick={() => {
                      signOut(auth);
                      setIsMenuOpen(false);
                    }}
                    className="w-full flex items-center space-x-3 text-red-500 font-medium py-2"
                  >
                    <LogOut className="h-5 w-5" />
                    <span>Sign Out</span>
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </nav>

      <main className="flex-grow">{children}</main>

      <FloatingChatbot />

      <footer className="bg-indigo-950 text-white py-16 px-4 shadow-sm">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-4 gap-12">
          <div className="col-span-1 md:col-span-2">
            <div className="flex items-center space-x-2 mb-6">
              <div className="bg-amber-500 p-1.5 rounded-lg">
                <Home className="h-5 w-5 text-indigo-950" />
              </div>
              <span className="text-xl font-bold text-white">SmartProp AI</span>
            </div>
            <p className="text-indigo-200 max-w-sm mb-4">
              The next generation real-estate platform with built-in AI for accurate valuations, market insights, and predictive analytics.
            </p>
          </div>
          <div>
            <h4 className="font-semibold text-white mb-6 uppercase tracking-widest text-xs">
              Platform
            </h4>
            <ul className="space-y-3 text-indigo-300 text-sm">
              <li>
                <Link to="/search" className="hover:text-amber-400 transition-colors">
                  Listing Search
                </Link>
              </li>
              <li>
                <Link to="/predict" className="hover:text-amber-400 transition-colors">
                  Price Predictor
                </Link>
              </li>
              <li>
                <Link to="/calculator" className="hover:text-amber-400 transition-colors">
                  Mortgage Calculator
                </Link>
              </li>
              <li>
                <Link
                  to={isAgent ? '/agent' : '/buyer-dashboard'}
                  className="hover:text-amber-400 transition-colors"
                >
                  {isAgent ? 'Agent Command Desk' : 'Buyer Escrow & Biyana'}
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold text-white mb-6 uppercase tracking-widest text-xs">
              Support
            </h4>
            <ul className="space-y-3 text-indigo-300 text-sm">
              <li>
                <Link to="/buyer-dashboard" className="hover:text-amber-400 transition-colors">
                  Legal Due Diligence
                </Link>
              </li>
              <li>
                <Link
                  to={isAgent ? '/agent?tab=messages' : '/messages'}
                  className="hover:text-amber-400 transition-colors"
                >
                  Agent Direct Chat
                </Link>
              </li>
              <li>
                <Link to="/calculator" className="hover:text-amber-400 transition-colors">
                  Mortgage Guide
                </Link>
              </li>
              <li>
                <Link to="/login" className="hover:text-amber-400 transition-colors">
                  Switch Workspace Role
                </Link>
              </li>
            </ul>
          </div>
        </div>
        <div className="max-w-7xl mx-auto mt-16 pt-8 border-t border-indigo-900 flex flex-col md:flex-row justify-between items-center bg-transparent">
          <p className="text-sm text-indigo-400">
            &copy; 2026 SmartProp AI. Built for Smart Property Intelligence.
          </p>
          <div className="flex space-x-6 mt-6 md:mt-0">
            <span className="text-[10px] text-amber-500 font-black uppercase tracking-widest">
              Innovation &bull; Trust &bull; Efficiency
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
