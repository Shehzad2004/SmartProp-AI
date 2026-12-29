import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import { db } from '../lib/firebase';
import { handleFirestoreError } from '../lib/utils';
import {
  AgentProfile,
  ChatThread,
  ClientNotification,
  ClientNotificationType,
  Message,
  Offer,
  OfferStatus,
  OperationType,
  Property,
  User,
  UserRole,
} from '../types';

export function sanitizeId(raw: string, fallback = 'item'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return cleaned || fallback;
}

export function buildChatId(clientId: string, agentId: string, propertyId = 'general'): string {
  const c = sanitizeId(clientId, 'client').slice(0, 36);
  const a = sanitizeId(agentId, 'agent').slice(0, 36);
  const p = sanitizeId(propertyId, 'general').slice(0, 36);
  return `CHAT-${c}-${a}-${p}`.slice(0, 128);
}

export async function upsertUserProfile(
  firebaseUser: FirebaseUser,
  selectedRole: UserRole.BUYER_SELLER | UserRole.AGENT,
  options?: {
    displayName?: string;
    agencyName?: string;
    specialty?: string;
    city?: string;
  }
): Promise<User> {
  const uid = sanitizeId(firebaseUser.uid);
  const userPath = `users/${uid}`;
  const now = new Date().toISOString();

  const resolvedName = (
    options?.displayName ||
    firebaseUser.displayName ||
    firebaseUser.email?.split('@')[0] ||
    'SmartProp Member'
  )
    .trim()
    .slice(0, 100);

  const resolvedEmail = (
    firebaseUser.email || `${uid.slice(0, 12)}@smartprop.ai`
  )
    .trim()
    .slice(0, 256);

  const resolvedPhoto = (firebaseUser.photoURL || '').slice(0, 2000);
  const resolvedAgency = (options?.agencyName || 'SmartProp Certified Brokerage').trim().slice(0, 120);

  let savedUser: User;

  try {
    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);

    if (!snap.exists()) {
      savedUser = {
        uid,
        email: resolvedEmail,
        displayName: resolvedName,
        ...(resolvedPhoto ? { photoURL: resolvedPhoto } : {}),
        role: selectedRole,
        ...(selectedRole === UserRole.AGENT ? { agencyName: resolvedAgency } : {}),
        isVerified: true,
        createdAt: now,
      };
      await setDoc(userRef, savedUser);
    } else {
      const existingData = snap.data() as User;
      const updatePayload: Record<string, unknown> = {
        displayName: resolvedName || existingData.displayName,
        role: selectedRole,
        isVerified: true,
      };
      if (resolvedPhoto) {
        updatePayload.photoURL = resolvedPhoto;
      }
      if (selectedRole === UserRole.AGENT) {
        updatePayload.agencyName = existingData.agencyName || resolvedAgency;
      }
      await updateDoc(userRef, updatePayload);
      savedUser = {
        ...existingData,
        ...updatePayload,
      } as User;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
    throw error;
  }

  // Keep public non-PII agent directory synced
  const agentRef = doc(db, 'agents', uid);
  const agentPath = `agents/${uid}`;
  try {
    if (selectedRole === UserRole.AGENT) {
      const existingAgent = await getDoc(agentRef);
      if (!existingAgent.exists()) {
        const agentDoc: AgentProfile = {
          uid,
          displayName: savedUser.displayName,
          agencyName: savedUser.agencyName || resolvedAgency,
          specialty: (options?.specialty || 'Residential & Investment Advisory').slice(0, 120),
          city: (options?.city || 'Islamabad').slice(0, 60),
          isOnline: true,
          createdAt: now,
        };
        await setDoc(agentRef, agentDoc);
      } else {
        await updateDoc(agentRef, {
          displayName: savedUser.displayName,
          agencyName: savedUser.agencyName || resolvedAgency,
          isOnline: true,
        });
      }
    } else {
      const existingAgent = await getDoc(agentRef);
      if (existingAgent.exists()) {
        await updateDoc(agentRef, { isOnline: false });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, agentPath);
  }

  return savedUser;
}

export function subscribeAvailableAgents(
  onData: (agents: AgentProfile[]) => void,
  onError?: (error: unknown) => void
) {
  const path = 'agents';
  const q = query(collection(db, path), where('isOnline', 'in', [true, false]));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: AgentProfile[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as AgentProfile);
      });
      list.sort((a, b) => Number(b.isOnline) - Number(a.isOnline));
      onData(list);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }
  );
}

export function subscribeAgentChats(
  agentId: string,
  onData: (chats: ChatThread[]) => void
) {
  const path = 'chats';
  const q = query(collection(db, path), where('agentId', '==', agentId));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: ChatThread[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() } as ChatThread);
      });
      list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeClientChats(
  clientId: string,
  onData: (chats: ChatThread[]) => void
) {
  const path = 'chats';
  const q = query(collection(db, path), where('clientId', '==', clientId));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: ChatThread[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() } as ChatThread);
      });
      list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeChatMessages(
  chatId: string,
  viewerField: 'agentId' | 'clientId',
  viewerUid: string,
  onData: (messages: Message[]) => void
) {
  const path = `chats/${chatId}/messages`;
  const q = query(collection(db, path), where(viewerField, '==', viewerUid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: Message[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() } as Message);
      });
      list.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function ensureChatThread(params: {
  clientId: string;
  clientName: string;
  agentId: string;
  agentName: string;
  propertyId?: string;
  propertyTitle?: string;
  initialMessage?: string;
  senderId: string;
}): Promise<ChatThread> {
  const safeClientId = sanitizeId(params.clientId);
  const safeAgentId = sanitizeId(params.agentId);
  const safePropId = sanitizeId(params.propertyId || 'general', 'general');
  const chatId = buildChatId(safeClientId, safeAgentId, safePropId);
  const chatPath = `chats/${chatId}`;
  const now = new Date().toISOString();

  try {
    const chatRef = doc(db, 'chats', chatId);
    const existingSnap = await getDoc(chatRef);
    if (existingSnap.exists()) {
      return { id: existingSnap.id, ...existingSnap.data() } as ChatThread;
    }

    const newThread: ChatThread = {
      id: chatId,
      clientId: safeClientId,
      clientName: params.clientName.trim().slice(0, 100) || 'SmartProp Client',
      agentId: safeAgentId,
      agentName: params.agentName.trim().slice(0, 100) || 'Property Agent',
      propertyId: safePropId,
      propertyTitle: (params.propertyTitle || 'General Property Consultation').trim().slice(0, 200),
      lastMessage: (params.initialMessage || 'Conversation started').trim().slice(0, 500),
      lastMessageSenderId: sanitizeId(params.senderId),
      unreadByAgent: params.senderId === safeClientId ? 1 : 0,
      unreadByClient: params.senderId === safeAgentId ? 1 : 0,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };

    await setDoc(chatRef, newThread);
    return newThread;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, chatPath);
    throw error;
  }
}

export async function sendChatMessage(params: {
  thread: ChatThread;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  text: string;
}): Promise<Message> {
  const cleanText = params.text.trim().slice(0, 2000);
  if (!cleanText) {
    throw new Error('Message text cannot be empty.');
  }

  const now = new Date().toISOString();
  const msgId = `MSG-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const msgPath = `chats/${params.thread.id}/messages/${msgId}`;
  const chatPath = `chats/${params.thread.id}`;

  const messageDoc: Message = {
    id: msgId,
    chatId: params.thread.id,
    clientId: params.thread.clientId,
    agentId: params.thread.agentId,
    senderId: sanitizeId(params.senderId),
    senderName: params.senderName.trim().slice(0, 100) || 'SmartProp User',
    senderRole:
      params.senderRole === UserRole.ADMIN ? UserRole.AGENT : params.senderRole,
    text: cleanText,
    createdAt: now,
  };

  try {
    await setDoc(doc(db, 'chats', params.thread.id, 'messages', msgId), messageDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, msgPath);
    throw error;
  }

  const isFromAgent = params.senderId === params.thread.agentId && params.senderRole === UserRole.AGENT;

  try {
    await updateDoc(doc(db, 'chats', params.thread.id), {
      lastMessage: cleanText.slice(0, 500),
      lastMessageSenderId: sanitizeId(params.senderId),
      unreadByAgent: isFromAgent ? 0 : Math.min(10000, (params.thread.unreadByAgent || 0) + 1),
      unreadByClient: isFromAgent ? Math.min(10000, (params.thread.unreadByClient || 0) + 1) : 0,
      updatedAt: now,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, chatPath);
  }

  // When a client sends a message to an agent, also emit a real-time client notification
  if (!isFromAgent && params.thread.clientId === params.senderId) {
    await createClientNotification({
      agentId: params.thread.agentId,
      clientId: params.thread.clientId,
      clientName: params.senderName,
      type: 'message',
      title: `New message from ${params.senderName.slice(0, 60)}`,
      body: cleanText.slice(0, 400),
      propertyId: params.thread.propertyId,
      propertyTitle: params.thread.propertyTitle,
      chatId: params.thread.id,
    }).catch((err) => {
      console.warn('Client notification skipped:', err);
    });
  }

  return messageDoc;
}

export async function markChatThreadRead(
  chatId: string,
  readerRole: 'agent' | 'client'
): Promise<void> {
  const chatPath = `chats/${chatId}`;
  try {
    await updateDoc(doc(db, 'chats', chatId), {
      ...(readerRole === 'agent' ? { unreadByAgent: 0 } : { unreadByClient: 0 }),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, chatPath);
  }
}

export async function createClientNotification(params: {
  agentId: string;
  clientId: string;
  clientName: string;
  type: ClientNotificationType;
  title: string;
  body: string;
  propertyId?: string;
  propertyTitle?: string;
  chatId?: string;
}): Promise<ClientNotification> {
  const id = `CNOTIF-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const path = `clientNotifications/${id}`;
  const payload: ClientNotification = {
    id,
    agentId: sanitizeId(params.agentId),
    clientId: sanitizeId(params.clientId),
    clientName: params.clientName.trim().slice(0, 100) || 'Client',
    type: params.type,
    title: params.title.trim().slice(0, 160) || 'New Client Activity',
    body: params.body.trim().slice(0, 500) || 'A client interacted with your listing.',
    ...(params.propertyId ? { propertyId: params.propertyId.slice(0, 128) } : {}),
    ...(params.propertyTitle ? { propertyTitle: params.propertyTitle.slice(0, 200) } : {}),
    ...(params.chatId ? { chatId: params.chatId.slice(0, 128) } : {}),
    read: false,
    createdAt: new Date().toISOString(),
  };

  try {
    await setDoc(doc(db, 'clientNotifications', id), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
    throw error;
  }
}

export function subscribeAgentNotifications(
  agentId: string,
  onData: (notifications: ClientNotification[]) => void
) {
  const path = 'clientNotifications';
  const q = query(collection(db, path), where('agentId', '==', agentId));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: ClientNotification[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() } as ClientNotification);
      });
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function markClientNotificationRead(notificationId: string): Promise<void> {
  const path = `clientNotifications/${notificationId}`;
  try {
    await updateDoc(doc(db, 'clientNotifications', notificationId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markAllClientNotificationsRead(
  notifications: ClientNotification[]
): Promise<void> {
  const unread = notifications.filter((n) => !n.read);
  await Promise.all(unread.map((n) => markClientNotificationRead(n.id)));
}

export async function deleteClientNotification(notificationId: string): Promise<void> {
  const path = `clientNotifications/${notificationId}`;
  try {
    await deleteDoc(doc(db, 'clientNotifications', notificationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeAgentOffers(
  agentId: string,
  onData: (offers: Offer[]) => void
) {
  const path = 'offers';
  const q = query(collection(db, path), where('sellerId', '==', agentId));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: Offer[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() } as Offer);
      });
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function updateOfferStatusByAgent(
  offerId: string,
  status: OfferStatus.ACCEPTED | OfferStatus.REJECTED
): Promise<void> {
  const path = `offers/${offerId}`;
  try {
    await updateDoc(doc(db, 'offers', offerId), {
      status,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeAgentListings(
  agentId: string,
  onData: (properties: Property[]) => void
) {
  const path = 'properties';
  const q = query(collection(db, path), where('ownerId', '==', agentId));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: Property[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() } as Property);
      });
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}
