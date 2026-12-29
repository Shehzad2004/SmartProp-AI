import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bell,
  Briefcase,
  Building2,
  Calendar,
  Check,
  CheckCheck,
  CheckCircle2,
  DollarSign,
  Loader2,
  MapPin,
  MessageSquare,
  PlusCircle,
  Search,
  Send,
  Sparkles,
  Trash2,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../contexts/AuthContext';
import SellerVisitRequestsPanel from '../components/SellerVisitRequestsPanel';
import { subscribeSellerVisits } from '../services/visitService';
import {
  deleteClientNotification,
  ensureChatThread,
  markAllClientNotificationsRead,
  markChatThreadRead,
  markClientNotificationRead,
  sendChatMessage,
  subscribeAgentChats,
  subscribeAgentListings,
  subscribeAgentNotifications,
  subscribeAgentOffers,
  subscribeChatMessages,
  updateOfferStatusByAgent,
  upsertUserProfile,
} from '../services/agentService';
import {
  ChatThread,
  ClientNotification,
  Message,
  Offer,
  OfferStatus,
  Property,
  PropertyVisit,
  UserRole,
  VisitStatus,
} from '../types';

type AgentModuleTab = 'overview' | 'messages' | 'notifications' | 'visits' | 'offers';
type NotificationFilter = 'all' | 'unread' | 'message' | 'inquiry' | 'offer';

function formatRelativeTime(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const diffMin = Math.max(0, Math.floor(diffMs / 60000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export default function AgentDashboard() {
  const { user, profile, profileLoading, isAgent } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab = (searchParams.get('tab') as AgentModuleTab) || 'overview';
  const [activeTab, setActiveTab] = useState<AgentModuleTab>(
    ['overview', 'messages', 'notifications', 'visits', 'offers'].includes(initialTab)
      ? initialTab
      : 'overview'
  );

  // Real-time Firestore state
  const [chats, setChats] = useState<ChatThread[]>([]);
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [chatSearch, setChatSearch] = useState('');
  const [messageInput, setMessageInput] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [mobileShowChat, setMobileShowChat] = useState(false);

  const [notifications, setNotifications] = useState<ClientNotification[]>([]);
  const [notifFilter, setNotifFilter] = useState<NotificationFilter>('all');
  const [liveToast, setLiveToast] = useState<ClientNotification | null>(null);

  const [offers, setOffers] = useState<Offer[]>([]);
  const [listings, setListings] = useState<Property[]>([]);
  const [sellerVisits, setSellerVisits] = useState<PropertyVisit[]>([]);
  const [visitsLoading, setVisitsLoading] = useState(true);
  const [switchingRole, setSwitchingRole] = useState(false);

  const initialNotifLoadRef = useRef(false);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Sync URL tab param cleanly
  useEffect(() => {
    const paramTab = searchParams.get('tab') as AgentModuleTab | null;
    if (paramTab && ['overview', 'messages', 'notifications', 'visits', 'offers'].includes(paramTab)) {
      setActiveTab(paramTab);
    }
  }, [searchParams]);

  const handleSelectTab = (tab: AgentModuleTab) => {
    setActiveTab(tab);
    setSearchParams(tab === 'overview' ? {} : { tab });
  };

  // Subscribe to Agent's Firestore chats, client notifications, offers, and listings
  useEffect(() => {
    if (!user || !isAgent) return;

    initialNotifLoadRef.current = false;
    seenNotifIdsRef.current.clear();

    const unsubChats = subscribeAgentChats(user.uid, (list) => {
      setChats(list);
      setSelectedChatId((prev) => {
        if (prev && list.some((c) => c.id === prev)) return prev;
        return list[0]?.id || null;
      });
    });

    const unsubNotifs = subscribeAgentNotifications(user.uid, (list) => {
      setNotifications(list);
      if (!initialNotifLoadRef.current) {
        list.forEach((n) => seenNotifIdsRef.current.add(n.id));
        initialNotifLoadRef.current = true;
        return;
      }
      const newestUnread = list.find(
        (n) => !n.read && !seenNotifIdsRef.current.has(n.id)
      );
      if (newestUnread) {
        seenNotifIdsRef.current.add(newestUnread.id);
        setLiveToast(newestUnread);
      }
    });

    setVisitsLoading(true);
    const unsubOffers = subscribeAgentOffers(user.uid, setOffers);
    const unsubListings = subscribeAgentListings(user.uid, setListings);
    const unsubVisits = subscribeSellerVisits(user.uid, (list) => {
      setSellerVisits(list);
      setVisitsLoading(false);
    });

    return () => {
      unsubChats();
      unsubNotifs();
      unsubOffers();
      unsubListings();
      unsubVisits();
    };
  }, [user, isAgent]);

  // Auto-dismiss live notification toast
  useEffect(() => {
    if (!liveToast) return;
    const timer = setTimeout(() => setLiveToast(null), 6500);
    return () => clearTimeout(timer);
  }, [liveToast]);

  const activeChat = useMemo(
    () => chats.find((c) => c.id === selectedChatId) || null,
    [chats, selectedChatId]
  );

  // Subscribe to messages for the active client chat thread
  useEffect(() => {
    if (!user || !isAgent || !activeChat) {
      setMessages([]);
      return;
    }

    const unsubMsgs = subscribeChatMessages(
      activeChat.id,
      'agentId',
      user.uid,
      (list) => {
        setMessages(list);
      }
    );

    if (activeChat.unreadByAgent > 0) {
      markChatThreadRead(activeChat.id, 'agent').catch((err) =>
        console.warn('Could not mark chat read:', err)
      );
    }

    return () => unsubMsgs();
  }, [user, isAgent, activeChat?.id]);

  // Auto-scroll messages view when messages update
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const filteredChats = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter(
      (c) =>
        c.clientName.toLowerCase().includes(q) ||
        c.propertyTitle.toLowerCase().includes(q) ||
        c.lastMessage.toLowerCase().includes(q)
    );
  }, [chats, chatSearch]);

  const filteredNotifications = useMemo(() => {
    return notifications.filter((n) => {
      if (notifFilter === 'unread') return !n.read;
      if (notifFilter === 'message') return n.type === 'message';
      if (notifFilter === 'inquiry') return n.type === 'inquiry' || n.type === 'viewing';
      if (notifFilter === 'offer') return n.type === 'offer';
      return true;
    });
  }, [notifications, notifFilter]);

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const unreadChatsCount = useMemo(
    () => chats.reduce((sum, c) => sum + (c.unreadByAgent || 0), 0),
    [chats]
  );

  const pendingOffersCount = useMemo(
    () => offers.filter((o) => o.status === OfferStatus.PENDING).length,
    [offers]
  );

  const pendingVisitsCount = useMemo(
    () => sellerVisits.filter((v) => v.status === VisitStatus.PENDING).length,
    [sellerVisits]
  );

  const handleSendReply = async (presetText?: string) => {
    if (!user || !activeChat) return;
    const text = (presetText ?? messageInput).trim();
    if (!text) return;

    setSendingMsg(true);
    try {
      await sendChatMessage({
        thread: activeChat,
        senderId: user.uid,
        senderName: profile?.displayName || user.displayName || 'Verified Agent',
        senderRole: UserRole.AGENT,
        text,
      });
      if (!presetText) {
        setMessageInput('');
      }
    } catch (err) {
      console.error('Failed sending agent reply:', err);
    } finally {
      setSendingMsg(false);
    }
  };

  const handleOpenNotificationChat = async (notif: ClientNotification) => {
    if (!user) return;
    if (!notif.read) {
      markClientNotificationRead(notif.id).catch(() => {});
    }

    if (notif.chatId && chats.some((c) => c.id === notif.chatId)) {
      setSelectedChatId(notif.chatId);
    } else {
      const thread = await ensureChatThread({
        clientId: notif.clientId,
        clientName: notif.clientName,
        agentId: user.uid,
        agentName: profile?.displayName || user.displayName || 'Property Agent',
        propertyId: notif.propertyId || 'general',
        propertyTitle: notif.propertyTitle || 'Client Inquiry',
        initialMessage: notif.body,
        senderId: notif.clientId,
      });
      setSelectedChatId(thread.id);
    }

    if (activeTab === 'notifications') {
      handleSelectTab('messages');
    }
  };

  const handleOfferDecision = async (
    offerId: string,
    decision: OfferStatus.ACCEPTED | OfferStatus.REJECTED
  ) => {
    try {
      await updateOfferStatusByAgent(offerId, decision);
    } catch (err) {
      console.error('Failed updating offer status:', err);
    }
  };

  const handleActivateAgentMode = async () => {
    if (!user) return;
    setSwitchingRole(true);
    try {
      await upsertUserProfile(user, UserRole.AGENT);
    } finally {
      setSwitchingRole(false);
    }
  };

  if (profileLoading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="h-8 w-8 text-indigo-600 animate-spin" />
      </div>
    );
  }

  if (!isAgent) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20">
        <div className="bg-white rounded-[2.5rem] border border-slate-100 shadow-2xl p-10 text-center space-y-6">
          <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
            <Briefcase className="h-8 w-8" />
          </div>
          <div>
            <h1 className="text-3xl font-black text-slate-950">Agent Portal Access</h1>
            <p className="text-sm text-slate-500 font-medium mt-2 max-w-md mx-auto leading-relaxed">
              Your account is currently signed in as a <strong>Buyer / Seller</strong>. Switch to{' '}
              <strong>Agent</strong> mode to access Client Messaging, Client Notifications, and Agent Offer Management.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
            <button
              type="button"
              onClick={handleActivateAgentMode}
              disabled={switchingRole}
              className="px-6 py-4 rounded-2xl bg-indigo-600 text-white text-xs font-black uppercase tracking-widest hover:bg-indigo-700 transition cursor-pointer disabled:opacity-50"
            >
              {switchingRole ? 'Switching...' : 'Switch to Agent Mode'}
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="px-6 py-4 rounded-2xl border border-slate-200 text-slate-700 text-xs font-black uppercase tracking-widest hover:bg-slate-50 transition cursor-pointer"
            >
              Back to Buyer / Seller Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Agent Header */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6">
        <div>
          <div className="inline-flex items-center gap-2 bg-indigo-50 text-indigo-700 px-3.5 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-[0.2em] mb-3">
            <Briefcase className="h-3.5 w-3.5" />
            <span>Certified Agent Workspace</span>
          </div>
          <h1 className="text-4xl lg:text-5xl font-black text-slate-950 tracking-tight leading-none">
            Agent <span className="text-indigo-600">Command Desk</span>
          </h1>
          <p className="text-slate-500 font-medium mt-2 text-sm">
            Welcome back, <span className="text-slate-900 font-bold">{profile?.displayName}</span>
            {profile?.agencyName ? ` • ${profile.agencyName}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/my-properties"
            className="inline-flex items-center gap-2 bg-indigo-600 text-white px-5 py-3.5 rounded-2xl text-xs font-black uppercase tracking-widest hover:bg-indigo-700 transition shadow-lg shadow-indigo-100"
          >
            <PlusCircle className="h-4 w-4" />
            Publish Property Listing
          </Link>
        </div>
      </div>

      {/* Executive KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Client Notifications',
            value: unreadNotificationsCount,
            sub: `${notifications.length} total alerts`,
            icon: Bell,
            color: 'text-rose-600',
            bg: 'bg-rose-50',
            tab: 'notifications' as AgentModuleTab,
          },
          {
            label: 'Unread Client Messages',
            value: unreadChatsCount,
            sub: `${chats.length} active threads`,
            icon: MessageSquare,
            color: 'text-indigo-600',
            bg: 'bg-indigo-50',
            tab: 'messages' as AgentModuleTab,
          },
          {
            label: 'Pending Client Offers',
            value: pendingOffersCount,
            sub: `${offers.length} total offers`,
            icon: DollarSign,
            color: 'text-amber-600',
            bg: 'bg-amber-50',
            tab: 'offers' as AgentModuleTab,
          },
          {
            label: 'Visit Requests',
            value: pendingVisitsCount,
            sub: `${sellerVisits.length} total bookings`,
            icon: Calendar,
            color: 'text-emerald-600',
            bg: 'bg-emerald-50',
            tab: 'visits' as AgentModuleTab,
          },
        ].map((kpi, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => handleSelectTab(kpi.tab)}
            className="bg-white border border-slate-100 rounded-3xl p-5 shadow-sm hover:shadow-md transition text-left cursor-pointer"
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                {kpi.label}
              </span>
              <div className={`p-2 rounded-xl ${kpi.bg} ${kpi.color}`}>
                <kpi.icon className="h-4 w-4" />
              </div>
            </div>
            <p className={`text-3xl font-black ${kpi.color} tabular-nums`}>{kpi.value}</p>
            <p className="text-xs text-slate-500 font-medium mt-1">{kpi.sub}</p>
          </button>
        ))}
      </div>

      {/* Module Navigation Tabs */}
      <div className="flex flex-wrap gap-2 bg-white border border-slate-100 p-2 rounded-2xl shadow-sm">
        {[
          { id: 'overview' as AgentModuleTab, label: 'All Modules Overview', icon: Sparkles },
          {
            id: 'messages' as AgentModuleTab,
            label: `Messaging with Clients (${chats.length})`,
            icon: MessageSquare,
          },
          {
            id: 'notifications' as AgentModuleTab,
            label: `Client Notifications (${unreadNotificationsCount} unread)`,
            icon: Bell,
          },
          {
            id: 'visits' as AgentModuleTab,
            label: `Visit Bookings (${pendingVisitsCount} pending)`,
            icon: Calendar,
          },
          {
            id: 'offers' as AgentModuleTab,
            label: `Client Offers & Listings (${offers.length})`,
            icon: DollarSign,
          },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => handleSelectTab(tab.id)}
            className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === tab.id
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <tab.icon className="h-4 w-4" />
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* MODULE 1 & 2: OVERVIEW SPLIT OR FOCUSED MODULE */}
      {(activeTab === 'overview' || activeTab === 'messages' || activeTab === 'notifications') && (
        <div
          className={`grid gap-6 ${
            activeTab === 'overview' ? 'grid-cols-1 xl:grid-cols-12' : 'grid-cols-1'
          }`}
        >
          {/* MODULE A: MESSAGING WITH CLIENTS */}
          {(activeTab === 'overview' || activeTab === 'messages') && (
            <section
              className={`${
                activeTab === 'overview' ? 'xl:col-span-7' : ''
              } bg-white rounded-[2rem] border border-slate-100 shadow-xl overflow-hidden flex flex-col h-[620px]`}
            >
              <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/60">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-indigo-600 text-white">
                    <MessageSquare className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-black text-slate-950 tracking-tight">
                      Messaging with Clients
                    </h2>
                    <p className="text-xs text-slate-500 font-medium">
                      Real-time client inquiries &amp; direct negotiations
                    </p>
                  </div>
                </div>
                {unreadChatsCount > 0 && (
                  <span className="bg-indigo-600 text-white text-[10px] font-black uppercase tracking-wider px-3 py-1 rounded-md">
                    {unreadChatsCount} unread
                  </span>
                )}
              </div>

              <div className="flex-grow flex min-h-0">
                {/* Thread Sidebar */}
                <div
                  className={`${
                    mobileShowChat ? 'hidden sm:flex' : 'flex'
                  } w-full sm:w-64 md:w-72 border-r border-slate-100 flex-col shrink-0`}
                >
                  <div className="p-3.5 border-b border-slate-100">
                    <div className="relative">
                      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Filter client chats..."
                        value={chatSearch}
                        onChange={(e) => setChatSearch(e.target.value)}
                        className="w-full pl-9 pr-3 py-2.5 bg-slate-50 rounded-xl text-xs font-semibold border border-slate-100 focus:border-indigo-500 focus:bg-white transition"
                      />
                    </div>
                  </div>

                  <div className="flex-grow overflow-y-auto divide-y divide-slate-50">
                    {filteredChats.length === 0 ? (
                      <div className="p-6 text-center space-y-2">
                        <MessageSquare className="h-8 w-8 text-slate-300 mx-auto" />
                        <p className="text-xs font-black text-slate-700">No Client Chats Yet</p>
                        <p className="text-[11px] text-slate-400 leading-relaxed">
                          When a Buyer or Seller messages you from a property listing or the Messaging Hub, their thread appears here live.
                        </p>
                      </div>
                    ) : (
                      filteredChats.map((chat) => (
                        <button
                          key={chat.id}
                          type="button"
                          onClick={() => {
                            setSelectedChatId(chat.id);
                            setMobileShowChat(true);
                          }}
                          className={`w-full p-4 flex items-start gap-3 text-left transition cursor-pointer ${
                            activeChat?.id === chat.id
                              ? 'bg-indigo-50/70'
                              : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-800 font-black text-xs flex items-center justify-center shrink-0">
                            {getInitials(chat.clientName)}
                          </div>
                          <div className="flex-grow min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-black text-slate-950 truncate">
                                {chat.clientName}
                              </p>
                              <span className="text-[10px] text-slate-400 font-semibold shrink-0">
                                {formatRelativeTime(chat.updatedAt)}
                              </span>
                            </div>
                            <p className="text-[10px] font-bold text-indigo-600 truncate mt-0.5">
                              {chat.propertyTitle}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate mt-0.5">
                              {chat.lastMessage}
                            </p>
                          </div>
                          {chat.unreadByAgent > 0 && (
                            <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-indigo-600 text-white text-[10px] font-black flex items-center justify-center shrink-0">
                              {chat.unreadByAgent}
                            </span>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                </div>

                {/* Conversation Area */}
                <div
                  className={`${
                    mobileShowChat ? 'flex' : 'hidden sm:flex'
                  } flex-grow flex-col min-w-0 bg-slate-50/40`}
                >
                  {activeChat ? (
                    <>
                      <div className="px-5 py-3.5 bg-white border-b border-slate-100 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => setMobileShowChat(false)}
                            className="sm:hidden p-1.5 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer shrink-0"
                            aria-label="Back to client threads"
                          >
                            <ArrowLeft className="h-4 w-4" />
                          </button>
                          <div className="min-w-0">
                            <p className="text-sm font-black text-slate-950 truncate">
                              {activeChat.clientName}
                            </p>
                            <p className="text-[11px] text-indigo-600 font-bold truncate">
                              Property: {activeChat.propertyTitle}
                            </p>
                          </div>
                        </div>
                        {activeChat.propertyId && activeChat.propertyId !== 'general' && (
                          <Link
                            to={`/property/${activeChat.propertyId}`}
                            className="text-[10px] font-black uppercase tracking-widest text-indigo-600 hover:underline shrink-0"
                          >
                            View Property
                          </Link>
                        )}
                      </div>

                      <div className="flex-grow overflow-y-auto p-5 space-y-3">
                        {messages.length === 0 ? (
                          <p className="text-center text-xs text-slate-400 py-8">
                            Start the conversation with {activeChat.clientName}.
                          </p>
                        ) : (
                          messages.map((m) => {
                            const isMe = m.senderId === user?.uid && m.senderRole === UserRole.AGENT;
                            return (
                              <div
                                key={m.id}
                                className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}
                              >
                                <div
                                  className={`max-w-[80%] px-4 py-3 rounded-2xl text-xs leading-relaxed ${
                                    isMe
                                      ? 'bg-indigo-600 text-white rounded-br-sm shadow-md'
                                      : 'bg-white text-slate-900 border border-slate-100 rounded-bl-sm shadow-sm'
                                  }`}
                                >
                                  <p className="font-medium">{m.text}</p>
                                  <div className="mt-1.5 flex items-center justify-end gap-1 opacity-70 text-[9px] font-bold">
                                    <span>
                                      {new Date(m.createdAt).toLocaleTimeString([], {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })}
                                    </span>
                                    {isMe && <CheckCheck className="h-3 w-3" />}
                                  </div>
                                </div>
                              </div>
                            );
                          })
                        )}
                        <div ref={messagesEndRef} />
                      </div>

                      <div className="p-4 bg-white border-t border-slate-100 space-y-2.5">
                        <div className="flex gap-2 flex-wrap">
                          {[
                            'Viewing slot confirmed for tomorrow.',
                            'Sharing verified registry & Fard documents.',
                            'Price is open to serious offers.',
                          ].map((tpl) => (
                            <button
                              key={tpl}
                              type="button"
                              onClick={() => handleSendReply(tpl)}
                              className="text-[10px] font-bold px-2.5 py-1 rounded-lg border border-slate-200 text-slate-600 hover:border-indigo-500 hover:text-indigo-600 transition cursor-pointer"
                            >
                              {tpl}
                            </button>
                          ))}
                        </div>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleSendReply();
                          }}
                          className="flex items-center gap-2"
                        >
                          <input
                            type="text"
                            placeholder={`Message ${activeChat.clientName}...`}
                            value={messageInput}
                            onChange={(e) => setMessageInput(e.target.value)}
                            className="flex-grow px-4 py-3 bg-slate-50 rounded-xl text-xs font-semibold border border-slate-100 focus:border-indigo-600 focus:bg-white transition"
                          />
                          <button
                            type="submit"
                            disabled={sendingMsg || !messageInput.trim()}
                            className="p-3 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 transition disabled:opacity-50 cursor-pointer"
                            aria-label="Send message"
                          >
                            {sendingMsg ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Send className="h-4 w-4" />
                            )}
                          </button>
                        </form>
                      </div>
                    </>
                  ) : (
                    <div className="flex-grow flex flex-col items-center justify-center p-8 text-center space-y-2">
                      <MessageSquare className="h-10 w-10 text-slate-300" />
                      <p className="text-sm font-black text-slate-800">
                        Select a client thread to reply
                      </p>
                      <p className="text-xs text-slate-500 max-w-xs">
                        All client messages sync in real time with Firestore.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* MODULE B: NOTIFICATIONS OF CLIENTS */}
          {(activeTab === 'overview' || activeTab === 'notifications') && (
            <section
              className={`${
                activeTab === 'overview' ? 'xl:col-span-5' : ''
              } bg-white rounded-[2rem] border border-slate-100 shadow-xl overflow-hidden flex flex-col h-[620px]`}
            >
              <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/60">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-amber-500 text-slate-950">
                    <Bell className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-black text-slate-950 tracking-tight">
                      Client Notifications
                    </h2>
                    <p className="text-xs text-slate-500 font-medium">
                      Live alerts for messages, inquiries &amp; bids
                    </p>
                  </div>
                </div>

                {unreadNotificationsCount > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      markAllClientNotificationsRead(notifications).catch(() => {})
                    }
                    className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-indigo-600 hover:bg-indigo-50 px-3 py-1.5 rounded-xl transition cursor-pointer"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Mark all read
                  </button>
                )}
              </div>

              {/* Filter Bar */}
              <div className="px-5 py-3 border-b border-slate-100 flex gap-2 overflow-x-auto">
                {[
                  { id: 'all' as NotificationFilter, label: 'All' },
                  { id: 'unread' as NotificationFilter, label: 'Unread' },
                  { id: 'message' as NotificationFilter, label: 'Messages' },
                  { id: 'inquiry' as NotificationFilter, label: 'Inquiries' },
                  { id: 'offer' as NotificationFilter, label: 'Offers' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setNotifFilter(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition cursor-pointer shrink-0 ${
                      notifFilter === f.id
                        ? 'bg-slate-950 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex-grow overflow-y-auto divide-y divide-slate-100">
                {filteredNotifications.length === 0 ? (
                  <div className="py-16 px-6 text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
                      <Bell className="h-6 w-6" />
                    </div>
                    <p className="text-sm font-black text-slate-900">No Client Alerts</p>
                    <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                      Client messages, viewing requests, and binding offers sent to you will appear here instantly.
                    </p>
                  </div>
                ) : (
                  filteredNotifications.map((item) => (
                    <div
                      key={item.id}
                      className={`p-4 transition hover:bg-slate-50 ${
                        !item.read ? 'bg-indigo-50/35' : 'bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                              item.type === 'offer'
                                ? 'bg-emerald-50 text-emerald-600'
                                : item.type === 'message'
                                ? 'bg-indigo-50 text-indigo-600'
                                : 'bg-amber-50 text-amber-600'
                            }`}
                          >
                            {item.type === 'offer' ? (
                              <DollarSign className="h-4 w-4" />
                            ) : item.type === 'message' ? (
                              <MessageSquare className="h-4 w-4" />
                            ) : (
                              <UserCheck className="h-4 w-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                                {item.type}
                              </span>
                              <span className="text-[10px] text-slate-400 font-semibold">
                                {formatRelativeTime(item.createdAt)}
                              </span>
                              {!item.read && (
                                <span className="w-2 h-2 rounded-full bg-indigo-600" />
                              )}
                            </div>
                            <p className="text-xs font-black text-slate-950 mt-1">
                              {item.title}
                            </p>
                            <p className="text-xs text-slate-600 mt-0.5 leading-snug">
                              {item.body}
                            </p>
                            {item.propertyTitle && (
                              <p className="text-[10px] font-bold text-indigo-600 mt-1 flex items-center gap-1">
                                <MapPin className="h-3 w-3 shrink-0" />
                                <span className="truncate">{item.propertyTitle}</span>
                              </p>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => deleteClientNotification(item.id).catch(() => {})}
                          title="Dismiss alert"
                          className="p-1.5 text-slate-300 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="mt-3 pl-12 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenNotificationChat(item)}
                          className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-[10px] font-black uppercase tracking-wider hover:bg-indigo-700 transition cursor-pointer"
                        >
                          Reply in Chat
                        </button>
                        {!item.read && (
                          <button
                            type="button"
                            onClick={() => markClientNotificationRead(item.id).catch(() => {})}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 text-[10px] font-bold hover:bg-slate-50 transition cursor-pointer"
                          >
                            <Check className="h-3 w-3" />
                            Mark read
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}
        </div>
      )}

      {/* MODULE 3: CLIENT OFFERS & MANAGED LISTINGS */}
      {(activeTab === 'overview' || activeTab === 'offers') && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Client Purchase Offers */}
          <section className="bg-white rounded-[2rem] border border-slate-100 shadow-xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-black text-slate-950">Client Purchase Offers</h2>
                <p className="text-xs text-slate-500 font-medium">
                  Review and respond to incoming client bids
                </p>
              </div>
              <span className="text-xs font-black text-amber-700 bg-amber-50 px-3 py-1 rounded-lg">
                {pendingOffersCount} Pending
              </span>
            </div>

            {offers.length === 0 ? (
              <div className="py-10 text-center space-y-2 border border-dashed border-slate-200 rounded-2xl">
                <DollarSign className="h-8 w-8 text-slate-300 mx-auto" />
                <p className="text-xs font-black text-slate-700">No Client Offers Received Yet</p>
                <p className="text-[11px] text-slate-400">
                  Offers submitted by buyers on your listings appear here for instant review.
                </p>
              </div>
            ) : (
              <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                {offers.map((offer) => (
                  <div
                    key={offer.id}
                    className="p-4 rounded-2xl border border-slate-100 bg-slate-50/50 space-y-3"
                  >
                    <div className="flex justify-between items-start gap-3">
                      <div>
                        <p className="text-sm font-black text-slate-950">{offer.propertyTitle}</p>
                        <p className="text-xs text-slate-500 font-semibold">
                          Client: {offer.buyerName} ({offer.buyerEmail})
                        </p>
                      </div>
                      <span
                        className={`text-[10px] font-black uppercase px-2.5 py-1 rounded-md ${
                          offer.status === OfferStatus.PENDING
                            ? 'bg-amber-100 text-amber-800'
                            : offer.status === OfferStatus.ACCEPTED ||
                              offer.status === OfferStatus.COMPLETED
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {offer.status}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-xs">
                      <span className="font-black text-indigo-600">
                        Offered: Rs. {offer.offeredPrice.toLocaleString()}
                      </span>
                      <span className="text-slate-400 font-semibold uppercase">
                        {offer.paymentMethod}
                      </span>
                    </div>

                    {offer.status === OfferStatus.PENDING && (
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleOfferDecision(offer.id, OfferStatus.ACCEPTED)}
                          className="flex-1 py-2 rounded-xl bg-emerald-600 text-white text-[10px] font-black uppercase tracking-wider hover:bg-emerald-700 transition flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Accept Offer
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOfferDecision(offer.id, OfferStatus.REJECTED)}
                          className="flex-1 py-2 rounded-xl border border-rose-200 text-rose-600 text-[10px] font-black uppercase tracking-wider hover:bg-rose-50 transition flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Decline
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Managed Agent Listings */}
          <section className="bg-white rounded-[2rem] border border-slate-100 shadow-xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-black text-slate-950">My Managed Listings</h2>
                <p className="text-xs text-slate-500 font-medium">
                  Active properties published under your Agent ID
                </p>
              </div>
              <Link
                to="/my-properties"
                className="text-xs font-black text-indigo-600 hover:underline uppercase tracking-wider"
              >
                Manage All
              </Link>
            </div>

            {listings.length === 0 ? (
              <div className="py-10 text-center space-y-3 border border-dashed border-slate-200 rounded-2xl">
                <Building2 className="h-8 w-8 text-slate-300 mx-auto" />
                <p className="text-xs font-black text-slate-700">No Active Listings Published</p>
                <p className="text-[11px] text-slate-400 max-w-xs mx-auto">
                  Publish a property listing so buyers can send inquiries, messages, and offers directly to your Agent Desk.
                </p>
                <Link
                  to="/my-properties"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-[10px] font-black uppercase tracking-wider hover:bg-indigo-700 transition"
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  Create Listing
                </Link>
              </div>
            ) : (
              <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                {listings.map((prop) => (
                  <Link
                    key={prop.id}
                    to={`/property/${prop.id}`}
                    className="p-3.5 rounded-2xl border border-slate-100 hover:border-indigo-200 hover:bg-indigo-50/30 transition flex items-center gap-4"
                  >
                    <img
                      src={prop.images?.[0]}
                      alt={prop.title}
                      className="w-16 h-16 rounded-xl object-cover shrink-0 bg-slate-100"
                      referrerPolicy="no-referrer"
                    />
                    <div className="flex-grow min-w-0">
                      <p className="text-sm font-black text-slate-950 truncate">{prop.title}</p>
                      <p className="text-xs text-slate-500 truncate">
                        {prop.location}, {prop.city}
                      </p>
                      <p className="text-xs font-black text-indigo-600 mt-1">
                        Rs. {prop.price.toLocaleString()}
                      </p>
                    </div>
                    <span className="text-[10px] font-black uppercase px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 shrink-0">
                      {prop.status}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* MODULE 3: PROPERTY VISIT BOOKINGS (ACCEPT / REJECT) */}
      {(activeTab === 'overview' || activeTab === 'visits') && (
        <SellerVisitRequestsPanel
          visits={sellerVisits}
          loading={visitsLoading}
          title="Property Visit Appointments"
          subtitle="Confirm or decline client visit schedules on your listings"
        />
      )}

      {/* Live Client Notification Toast */}
      <AnimatePresence>
        {liveToast && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.96 }}
            className="fixed bottom-6 right-6 z-[95] max-w-sm w-[calc(100vw-3rem)] bg-slate-950 text-white rounded-3xl border border-white/15 shadow-2xl p-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
                <Bell className="h-5 w-5" />
              </div>
              <div className="flex-grow min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase tracking-widest text-amber-400">
                    Client Alert &bull; {liveToast.type}
                  </span>
                  <button
                    type="button"
                    onClick={() => setLiveToast(null)}
                    className="text-slate-400 hover:text-white cursor-pointer"
                    aria-label="Close client toast"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <p className="text-sm font-black text-white truncate mt-1">{liveToast.title}</p>
                <p className="text-xs text-slate-300 line-clamp-2 mt-0.5">{liveToast.body}</p>
                <button
                  type="button"
                  onClick={() => {
                    handleOpenNotificationChat(liveToast);
                    setLiveToast(null);
                  }}
                  className="mt-3 inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-[10px] font-black uppercase tracking-widest px-3.5 py-2 rounded-xl transition cursor-pointer"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Open Client Chat
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
