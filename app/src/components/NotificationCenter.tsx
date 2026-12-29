import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Check, CheckCheck, MapPin, Sparkles, Trash2, X, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  buildNotificationId,
  createMatchNotification,
  deleteNotification,
  markAllNotificationsRead,
  markNotificationRead,
  matchesSavedSearch,
  subscribeActiveProperties,
  subscribeNotifications,
  subscribeSavedSearches,
} from '../services/notificationService';
import type { Property, PropertyNotification, SavedSearch } from '../types';

function formatRelativeTime(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const diffMin = Math.max(0, Math.floor(diffMs / 60000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

function formatPricePKR(price: number): string {
  if (price >= 10_000_000) return `Rs. ${(price / 10_000_000).toFixed(2)} Cr`;
  if (price >= 100_000) return `Rs. ${(price / 100_000).toFixed(1)} Lakh`;
  return `Rs. ${price.toLocaleString()}`;
}

export default function NotificationCenter({ user }: { user: FirebaseUser }) {
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<PropertyNotification[]>([]);
  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>([]);
  const [activeProperties, setActiveProperties] = useState<Property[]>([]);
  const [notificationsReady, setNotificationsReady] = useState(false);
  const [toastAlert, setToastAlert] = useState<PropertyNotification | null>(null);

  const dropdownRef = useRef<HTMLDivElement>(null);
  const pendingAlertIdsRef = useRef<Set<string>>(new Set());
  const seenToastIdsRef = useRef<Set<string>>(new Set());
  const initialSnapshotHandledRef = useRef(false);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Subscribe to user's saved searches, notifications, and live active properties
  useEffect(() => {
    initialSnapshotHandledRef.current = false;
    seenToastIdsRef.current.clear();
    pendingAlertIdsRef.current.clear();
    setNotificationsReady(false);

    const unsubSearches = subscribeSavedSearches(user.uid, (list) => {
      setSavedSearches(list);
    });

    const unsubNotifications = subscribeNotifications(user.uid, (list) => {
      setNotifications(list);
      setNotificationsReady(true);

      if (!initialSnapshotHandledRef.current) {
        list.forEach((item) => seenToastIdsRef.current.add(item.id));
        initialSnapshotHandledRef.current = true;
        return;
      }

      const newestUnread = list.find(
        (item) => !item.read && !seenToastIdsRef.current.has(item.id)
      );
      if (newestUnread) {
        seenToastIdsRef.current.add(newestUnread.id);
        setToastAlert(newestUnread);
      }
    });

    const unsubProperties = subscribeActiveProperties(
      (list) => {
        setActiveProperties(list);
      },
      (err) => {
        console.warn('Active properties listener warning:', err);
      }
    );

    return () => {
      unsubSearches();
      unsubNotifications();
      unsubProperties();
    };
  }, [user.uid]);

  // Auto-dismiss live toast after 7 seconds
  useEffect(() => {
    if (!toastAlert) return;
    const timer = setTimeout(() => {
      setToastAlert(null);
    }, 7000);
    return () => clearTimeout(timer);
  }, [toastAlert]);

  // Real-time matcher: evaluate active saved searches against live active Firestore properties
  useEffect(() => {
    if (!notificationsReady || savedSearches.length === 0 || activeProperties.length === 0) {
      return;
    }

    const existingIds = new Set(notifications.map((n) => n.id));
    const activeSearches = savedSearches.filter((s) => s.isActive);

    activeSearches.forEach((search) => {
      activeProperties.forEach((property) => {
        if (!matchesSavedSearch(property, search)) return;

        const alertId = buildNotificationId(search.id, property.id);
        if (existingIds.has(alertId) || pendingAlertIdsRef.current.has(alertId)) {
          return;
        }

        pendingAlertIdsRef.current.add(alertId);
        createMatchNotification(user.uid, search, property).catch((err) => {
          pendingAlertIdsRef.current.delete(alertId);
          console.error('Failed to persist property alert:', err);
        });
      });
    });
  }, [user.uid, notificationsReady, savedSearches, activeProperties, notifications]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const handleOpenNotification = async (item: PropertyNotification) => {
    setIsOpen(false);
    if (!item.read) {
      await markNotificationRead(user.uid, item.id).catch((err) =>
        console.error('Failed marking notification read:', err)
      );
    }
  };

  const handleMarkAllRead = async () => {
    await markAllNotificationsRead(user.uid, notifications).catch((err) =>
      console.error('Failed marking all notifications read:', err)
    );
  };

  const handleDelete = async (e: React.MouseEvent, notificationId: string) => {
    e.preventDefault();
    e.stopPropagation();
    await deleteNotification(user.uid, notificationId).catch((err) =>
      console.error('Failed deleting notification:', err)
    );
  };

  return (
    <>
      <div className="relative" ref={dropdownRef}>
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          title="Property Alerts"
          aria-label="Property Alerts"
          className={`relative p-2 rounded-lg transition cursor-pointer ${
            isOpen
              ? 'text-indigo-600 bg-indigo-50'
              : 'text-slate-500 hover:text-indigo-600 hover:bg-indigo-50'
          }`}
        >
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center shadow-sm">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>

        <AnimatePresence>
          {isOpen && (
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.15 }}
              className="fixed left-4 right-4 top-20 sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-3 sm:w-96 bg-white rounded-3xl border border-slate-100 shadow-2xl z-[90] overflow-hidden"
            >
              <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
                <div>
                  <h3 className="text-sm font-black text-slate-950 uppercase tracking-wider">
                    Property Alerts
                  </h3>
                  <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                    {unreadCount > 0
                      ? `${unreadCount} new listing match${unreadCount > 1 ? 'es' : ''}`
                      : `${savedSearches.filter((s) => s.isActive).length} active saved search${
                          savedSearches.filter((s) => s.isActive).length === 1 ? '' : 'es'
                        }`}
                  </p>
                </div>

                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-indigo-600 hover:text-indigo-800 px-2.5 py-1.5 rounded-xl hover:bg-indigo-50 transition cursor-pointer"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Mark all read
                  </button>
                )}
              </div>

              <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
                {notifications.length === 0 ? (
                  <div className="py-12 px-6 text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
                      <Bell className="h-6 w-6" />
                    </div>
                    <p className="text-sm font-black text-slate-900">No Alerts Yet</p>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Save your search filters on the Buy page to get real-time alerts as soon as matching properties are listed.
                    </p>
                  </div>
                ) : (
                  notifications.map((item) => (
                    <Link
                      key={item.id}
                      to={`/property/${item.propertyId}`}
                      onClick={() => handleOpenNotification(item)}
                      className={`p-4 flex items-start gap-3.5 transition hover:bg-slate-50 group ${
                        !item.read ? 'bg-indigo-50/40' : 'bg-white'
                      }`}
                    >
                      <div className="w-14 h-14 rounded-2xl overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                        <img
                          src={
                            item.propertyImage ||
                            'https://images.unsplash.com/photo-1613490493576-7fde63acd811?auto=format&fit=crop&q=80&w=300'
                          }
                          alt={item.propertyTitle}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      </div>

                      <div className="flex-grow min-w-0">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md truncate max-w-[180px]">
                            <Sparkles className="h-2.5 w-2.5 shrink-0" />
                            {item.searchName}
                          </span>
                          <span className="text-[10px] text-slate-400 font-semibold shrink-0">
                            {formatRelativeTime(item.createdAt)}
                          </span>
                        </div>

                        <p className="text-xs font-black text-slate-900 truncate">
                          {item.propertyTitle}
                        </p>
                        <p className="text-[11px] text-slate-500 font-medium flex items-center gap-1 truncate mt-0.5">
                          <MapPin className="h-3 w-3 text-indigo-500 shrink-0" />
                          {item.propertyLocation}
                        </p>
                        <p className="text-xs font-black text-indigo-600 mt-1">
                          {formatPricePKR(item.propertyPrice)}
                        </p>
                      </div>

                      <div className="flex flex-col items-end gap-2 shrink-0">
                        {!item.read && (
                          <span className="w-2.5 h-2.5 rounded-full bg-indigo-600 mt-1" />
                        )}
                        <button
                          type="button"
                          onClick={(e) => handleDelete(e, item.id)}
                          title="Dismiss alert"
                          className="p-1.5 text-slate-300 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition opacity-0 group-hover:opacity-100 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </Link>
                  ))
                )}
              </div>

              <div className="p-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
                <Link
                  to="/search?saved=1"
                  onClick={() => setIsOpen(false)}
                  className="w-full py-2.5 text-center rounded-xl bg-slate-950 text-white text-[11px] font-black uppercase tracking-widest hover:bg-slate-800 transition flex items-center justify-center gap-2"
                >
                  <span>Manage Saved Searches</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Live Real-Time Match Toast */}
      <AnimatePresence>
        {toastAlert && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.96 }}
            className="fixed bottom-6 left-6 z-[95] max-w-sm w-[calc(100vw-3rem)] bg-slate-950 text-white rounded-3xl border border-white/15 shadow-2xl p-4"
          >
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-2xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
                <Bell className="h-5 w-5" />
              </div>
              <div className="flex-grow min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase tracking-widest text-amber-400">
                    New Match: {toastAlert.searchName}
                  </span>
                  <button
                    type="button"
                    onClick={() => setToastAlert(null)}
                    className="text-slate-400 hover:text-white cursor-pointer"
                    aria-label="Close alert toast"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <p className="text-sm font-black text-white truncate mt-1">
                  {toastAlert.propertyTitle}
                </p>
                <p className="text-xs text-slate-300 truncate">
                  {toastAlert.propertyLocation} &bull; {formatPricePKR(toastAlert.propertyPrice)}
                </p>
                <div className="mt-3 flex items-center gap-3">
                  <Link
                    to={`/property/${toastAlert.propertyId}`}
                    onClick={() => {
                      markNotificationRead(user.uid, toastAlert.id).catch(() => {});
                      setToastAlert(null);
                    }}
                    className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-[10px] font-black uppercase tracking-widest px-3.5 py-2 rounded-xl transition"
                  >
                    <span>View Listing</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      markNotificationRead(user.uid, toastAlert.id).catch(() => {});
                      setToastAlert(null);
                    }}
                    className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-400 hover:text-white cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Mark read
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
