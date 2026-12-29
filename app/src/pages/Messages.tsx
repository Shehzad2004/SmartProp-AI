import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Search,
  Send,
  CheckCheck,
  Sparkles,
  Briefcase,
  MessageSquare,
  Loader2,
  Building2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  ensureChatThread,
  markChatThreadRead,
  sendChatMessage,
  subscribeAgentChats,
  subscribeAvailableAgents,
  subscribeChatMessages,
  subscribeClientChats,
} from '../services/agentService';
import { chatWithAssistant } from '../services/geminiService';
import { AgentProfile, ChatThread, Message, UserRole } from '../types';

interface AIMessage {
  id: string;
  sender: 'me' | 'ai';
  text: string;
  time: string;
}

export default function Messaging() {
  const { user, profile, isAgent } = useAuth();
  const [searchParams] = useSearchParams();

  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [agents, setAgents] = useState<AgentProfile[]>([]);
  const [selectedMode, setSelectedMode] = useState<'ai' | 'thread'>('ai');
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [msgInput, setMsgInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sending, setSending] = useState(false);
  const [mobileShowChat, setMobileShowChat] = useState(false);

  // Real Gemini AI Advisor state
  const [aiMessages, setAiMessages] = useState<AIMessage[]>([
    {
      id: 'ai-welcome',
      sender: 'ai',
      text: 'Hello! I am the SmartProp AI Market Advisor. Ask me about property valuations, neighborhoods, or pick a Verified Agent on the left to message directly.',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Load real-time chats and registered agents from Firestore
  useEffect(() => {
    if (!user) return;

    const unsubChats = isAgent
      ? subscribeAgentChats(user.uid, (list) => {
          setThreads(list);
          if (list.length > 0 && !selectedThreadId) {
            setSelectedThreadId(list[0].id);
            setSelectedMode('thread');
          }
        })
      : subscribeClientChats(user.uid, (list) => {
          setThreads(list);
          if (list.length > 0 && !selectedThreadId) {
            setSelectedThreadId(list[0].id);
            setSelectedMode('thread');
          }
        });

    const unsubAgents = subscribeAvailableAgents(
      (list) => setAgents(list.filter((a) => a.uid !== user.uid)),
      (err) => console.warn('Could not load agent directory:', err)
    );

    return () => {
      unsubChats();
      unsubAgents();
    };
  }, [user, isAgent]);

  // Handle deep-link from PropertyDetail (?agentId=...&propertyId=...&propertyTitle=...)
  useEffect(() => {
    const targetAgentId = searchParams.get('agentId');
    const propId = searchParams.get('propertyId') || 'general';
    const propTitle = searchParams.get('propertyTitle') || 'Property Inquiry';

    if (!user || !targetAgentId || targetAgentId === user.uid || isAgent) return;
    const matchedAgent = agents.find((a) => a.uid === targetAgentId);
    const agentName = matchedAgent?.displayName || searchParams.get('agentName') || 'Property Agent';

    ensureChatThread({
      clientId: user.uid,
      clientName: profile?.displayName || user.displayName || 'Buyer / Seller',
      agentId: targetAgentId,
      agentName,
      propertyId: propId,
      propertyTitle: propTitle,
      initialMessage: `Interested in ${propTitle}`,
      senderId: user.uid,
    })
      .then((thread) => {
        setSelectedThreadId(thread.id);
        setSelectedMode('thread');
      })
      .catch((err) => console.warn('Deep-link chat init failed:', err));
  }, [user, isAgent, agents, searchParams]);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === selectedThreadId) || null,
    [threads, selectedThreadId]
  );

  // Subscribe to messages for the active Firestore chat thread
  useEffect(() => {
    if (!user || selectedMode !== 'thread' || !activeThread) {
      setMessages([]);
      return;
    }

    const viewerField: 'agentId' | 'clientId' =
      activeThread.agentId === user.uid ? 'agentId' : 'clientId';

    const unsub = subscribeChatMessages(activeThread.id, viewerField, user.uid, setMessages);

    if (viewerField === 'agentId' && activeThread.unreadByAgent > 0) {
      markChatThreadRead(activeThread.id, 'agent').catch(() => {});
    } else if (viewerField === 'clientId' && activeThread.unreadByClient > 0) {
      markChatThreadRead(activeThread.id, 'client').catch(() => {});
    }

    return () => unsub();
  }, [user, selectedMode, activeThread?.id]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, aiMessages.length]);

  const handleStartAgentChat = async (agent: AgentProfile) => {
    if (!user) return;
    setSending(true);
    try {
      const thread = await ensureChatThread({
        clientId: user.uid,
        clientName: profile?.displayName || user.displayName || 'Buyer / Seller',
        agentId: agent.uid,
        agentName: agent.displayName,
        propertyId: 'general',
        propertyTitle: `${agent.agencyName} Consultation`,
        initialMessage: 'Conversation started',
        senderId: user.uid,
      });
      setSelectedThreadId(thread.id);
      setSelectedMode('thread');
    } catch (err) {
      console.error('Failed opening agent chat:', err);
    } finally {
      setSending(false);
    }
  };

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend ?? msgInput).trim();
    if (!text || !user) return;

    if (selectedMode === 'ai') {
      const userEntry: AIMessage = {
        id: 'ai-u-' + Date.now(),
        sender: 'me',
        text,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setAiMessages((prev) => [...prev, userEntry]);
      if (!textToSend) setMsgInput('');
      setSending(true);
      try {
        const history = aiMessages.map((m) => ({
          role: m.sender === 'me' ? 'user' : 'model',
          parts: [{ text: m.text }],
        }));
        const reply = await chatWithAssistant(text, history);
        setAiMessages((prev) => [
          ...prev,
          {
            id: 'ai-m-' + Date.now(),
            sender: 'ai',
            text: reply,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
      } catch (err) {
        setAiMessages((prev) => [
          ...prev,
          {
            id: 'ai-err-' + Date.now(),
            sender: 'ai',
            text: err instanceof Error ? err.message : 'Unable to reach AI advisor right now.',
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
      } finally {
        setSending(false);
      }
      return;
    }

    if (!activeThread) return;
    setSending(true);
    try {
      await sendChatMessage({
        thread: activeThread,
        senderId: user.uid,
        senderName: profile?.displayName || user.displayName || 'SmartProp User',
        senderRole: profile?.role || UserRole.BUYER_SELLER,
        text,
      });
      if (!textToSend) setMsgInput('');
    } catch (err) {
      console.error('Error sending chat message:', err);
    } finally {
      setSending(false);
    }
  };

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter(
      (t) =>
        t.agentName.toLowerCase().includes(q) ||
        t.clientName.toLowerCase().includes(q) ||
        t.propertyTitle.toLowerCase().includes(q)
    );
  }, [threads, searchQuery]);

  const filteredAgents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return agents;
    return agents.filter(
      (a) =>
        a.displayName.toLowerCase().includes(q) ||
        a.agencyName.toLowerCase().includes(q) ||
        a.city.toLowerCase().includes(q)
    );
  }, [agents, searchQuery]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 h-[calc(100vh-110px)]">
      <div className="bg-white h-full rounded-[2.5rem] border border-gray-100 shadow-2xl flex overflow-hidden">
        {/* Sidebar: Chats & Agents Directory */}
        <div
          className={`${
            mobileShowChat ? 'hidden md:flex' : 'flex'
          } w-full md:w-96 border-r border-slate-100 flex-col shrink-0`}
        >
          <div className="p-6 border-b border-slate-100 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl font-black text-slate-950 tracking-tight">Messaging</h2>
              {isAgent && (
                <Link
                  to="/agent?tab=messages"
                  className="text-[10px] font-black uppercase tracking-wider text-indigo-600 hover:underline"
                >
                  Agent Desk
                </Link>
              )}
            </div>
            <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                placeholder="Search chats or agents..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-11 pr-4 py-3 bg-slate-50 border border-slate-100 rounded-2xl text-xs font-semibold focus:border-indigo-600 focus:bg-white transition"
              />
            </div>
          </div>

          <div className="flex-grow overflow-y-auto divide-y divide-slate-50">
            {/* SmartProp AI Advisor */}
            <button
              type="button"
              onClick={() => {
                setSelectedMode('ai');
                setMobileShowChat(true);
              }}
              className={`w-full p-5 flex items-center gap-4 text-left transition cursor-pointer ${
                selectedMode === 'ai' ? 'bg-indigo-50/60' : 'hover:bg-slate-50'
              }`}
            >
              <div className="w-12 h-12 rounded-2xl bg-slate-950 text-white flex items-center justify-center shrink-0">
                <Sparkles className="h-5 w-5 text-amber-400" />
              </div>
              <div className="flex-grow min-w-0">
                <p className="text-sm font-black text-slate-950">SmartProp AI Advisor</p>
                <p className="text-xs text-slate-500 truncate">
                  Real-time market &amp; valuation assistant
                </p>
              </div>
            </button>

            {/* Active Firestore Threads */}
            {filteredThreads.length > 0 && (
              <div className="px-5 pt-4 pb-2">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                  Direct Conversations ({filteredThreads.length})
                </p>
              </div>
            )}

            {filteredThreads.map((t) => {
              const peerName = t.agentId === user?.uid ? t.clientName : t.agentName;
              const unread = t.agentId === user?.uid ? t.unreadByAgent : t.unreadByClient;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setSelectedThreadId(t.id);
                    setSelectedMode('thread');
                    setMobileShowChat(true);
                  }}
                  className={`w-full p-5 flex items-center gap-4 text-left transition cursor-pointer ${
                    selectedMode === 'thread' && activeThread?.id === t.id
                      ? 'bg-indigo-50/60'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="w-12 h-12 rounded-2xl bg-indigo-100 text-indigo-900 font-black flex items-center justify-center shrink-0">
                    {peerName.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="flex-grow min-w-0">
                    <div className="flex justify-between items-center gap-2">
                      <p className="text-sm font-black text-slate-950 truncate">{peerName}</p>
                      <span className="text-[10px] text-slate-400 font-semibold shrink-0">
                        {new Date(t.updatedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-[10px] font-bold text-indigo-600 truncate">
                      {t.propertyTitle}
                    </p>
                    <p className="text-xs text-slate-500 truncate mt-0.5">{t.lastMessage}</p>
                  </div>
                  {unread > 0 && (
                    <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[10px] font-black flex items-center justify-center shrink-0">
                      {unread}
                    </span>
                  )}
                </button>
              );
            })}

            {/* Certified Agents Directory */}
            {!isAgent && (
              <>
                <div className="px-5 pt-5 pb-2">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                    Certified Agents ({filteredAgents.length})
                  </p>
                </div>
                {filteredAgents.length === 0 ? (
                  <div className="p-5 text-xs text-slate-400 text-center">
                    No other agent accounts are registered yet. Sign up an Agent account to message them directly in real time.
                  </div>
                ) : (
                  filteredAgents.map((ag) => (
                    <button
                      key={ag.uid}
                      type="button"
                      onClick={() => {
                        handleStartAgentChat(ag);
                        setMobileShowChat(true);
                      }}
                      className="w-full p-4 flex items-center gap-3.5 text-left hover:bg-slate-50 transition cursor-pointer"
                    >
                      <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center shrink-0">
                        <Briefcase className="h-4 w-4" />
                      </div>
                      <div className="flex-grow min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-black text-slate-950 truncate">
                            {ag.displayName}
                          </p>
                          {ag.isOnline && (
                            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 truncate flex items-center gap-1">
                          <Building2 className="h-3 w-3 shrink-0" />
                          {ag.agencyName} &bull; {ag.city}
                        </p>
                      </div>
                      <span className="text-[10px] font-black uppercase text-indigo-600 shrink-0">
                        Message
                      </span>
                    </button>
                  ))
                )}
              </>
            )}
          </div>
        </div>

        {/* Chat Window */}
        <div
          className={`${
            mobileShowChat ? 'flex' : 'hidden md:flex'
          } flex-grow flex-col min-w-0`}
        >
          {selectedMode === 'ai' ? (
            <>
              <div className="p-6 border-b border-gray-100 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMobileShowChat(false)}
                  className="md:hidden p-2 rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer shrink-0"
                  aria-label="Back to conversations"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div className="w-12 h-12 rounded-xl bg-slate-950 text-amber-400 flex items-center justify-center shrink-0">
                  <Sparkles className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="font-black text-gray-900">SmartProp AI Advisor</h3>
                  <p className="text-xs text-emerald-600 font-bold">Live Gemini Assistant</p>
                </div>
              </div>

              <div className="flex-grow overflow-y-auto p-6 space-y-4 bg-slate-50/30">
                {aiMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex ${m.sender === 'me' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-lg px-5 py-4 rounded-3xl text-sm leading-relaxed ${
                        m.sender === 'me'
                          ? 'bg-indigo-600 text-white rounded-br-sm shadow-lg'
                          : 'bg-white text-slate-900 border border-slate-100 rounded-bl-sm shadow-sm'
                      }`}
                    >
                      <p className="font-medium whitespace-pre-wrap">{m.text}</p>
                      <span className="block text-[9px] opacity-60 font-bold mt-2 text-right">
                        {m.time}
                      </span>
                    </div>
                  </div>
                ))}
                <div ref={messagesEndRef} />
              </div>
            </>
          ) : activeThread ? (
            <>
              <div className="p-6 border-b border-gray-100 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setMobileShowChat(false)}
                    className="md:hidden p-2 rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer shrink-0"
                    aria-label="Back to conversations"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-900 flex items-center justify-center font-black shrink-0">
                    {(activeThread.agentId === user?.uid
                      ? activeThread.clientName
                      : activeThread.agentName
                    )
                      .slice(0, 2)
                      .toUpperCase()}
                  </div>
                  <div>
                    <h3 className="font-black text-gray-900">
                      {activeThread.agentId === user?.uid
                        ? activeThread.clientName
                        : activeThread.agentName}
                    </h3>
                    <p className="text-xs text-indigo-600 font-bold">{activeThread.propertyTitle}</p>
                  </div>
                </div>
                {activeThread.propertyId && activeThread.propertyId !== 'general' && (
                  <Link
                    to={`/property/${activeThread.propertyId}`}
                    className="text-xs font-black uppercase tracking-widest text-indigo-600 hover:underline"
                  >
                    View Listing
                  </Link>
                )}
              </div>

              <div className="flex-grow overflow-y-auto p-6 space-y-4 bg-slate-50/30">
                {messages.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-400">
                    Send your first message below — your Agent receives an instant real-time notification.
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isMe = msg.senderId === user?.uid;
                    return (
                      <div
                        key={msg.id}
                        className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-md px-5 py-4 rounded-3xl text-sm leading-relaxed ${
                            isMe
                              ? 'bg-indigo-600 text-white rounded-br-sm shadow-lg'
                              : 'bg-white text-slate-950 border border-slate-100 rounded-bl-sm shadow-sm'
                          }`}
                        >
                          <p className="font-medium">{msg.text}</p>
                          <div className="mt-2 flex items-center justify-end gap-1.5 opacity-60 text-[9px] font-black">
                            <span>
                              {new Date(msg.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {isMe && <CheckCheck className="h-3.5 w-3.5" />}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>
            </>
          ) : (
            <div className="flex-grow flex flex-col items-center justify-center text-center p-10 space-y-3">
              <MessageSquare className="h-10 w-10 text-slate-300" />
              <p className="text-base font-black text-slate-900">Select an Agent or Thread</p>
              <p className="text-xs text-slate-500 max-w-sm">
                Pick a conversation or choose a Certified Agent from the directory to start messaging in real time.
              </p>
            </div>
          )}

          {/* Compose Input */}
          <div className="p-5 border-t border-slate-100 bg-white space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              className="bg-slate-50 rounded-2xl p-2 flex items-center gap-3 border border-slate-100 focus-within:border-indigo-600 focus-within:bg-white transition"
            >
              <input
                type="text"
                placeholder={
                  selectedMode === 'ai'
                    ? 'Ask SmartProp AI about pricing or areas...'
                    : 'Write a real-time message to this agent...'
                }
                className="flex-grow bg-transparent border-none text-sm font-semibold focus:ring-0 px-4 py-2"
                value={msgInput}
                onChange={(e) => setMsgInput(e.target.value)}
              />
              <button
                type="submit"
                disabled={sending || !msgInput.trim()}
                className="w-11 h-11 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 transition flex items-center justify-center disabled:opacity-50 cursor-pointer"
              >
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </button>
            </form>

            {selectedMode === 'thread' && activeThread && (
              <div className="flex gap-2 flex-wrap">
                {[
                  'Is the property still available for viewing?',
                  'Can we schedule an on-site visit this weekend?',
                  'Please share payment terms and transfer timeline.',
                ].map((quick) => (
                  <button
                    key={quick}
                    type="button"
                    onClick={() => handleSendMessage(quick)}
                    className="text-[10px] font-bold border border-gray-200 px-3 py-1.5 rounded-lg text-gray-500 hover:border-indigo-600 hover:text-indigo-600 transition cursor-pointer"
                  >
                    {quick}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
