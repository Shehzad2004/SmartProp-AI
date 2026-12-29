import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { handleFirestoreError } from '../lib/utils';
import {
  OperationType,
  Property,
  PropertyVisit,
  PropertyVisitSlot,
  VisitStatus,
  VisitType,
} from '../types';
import { createClientNotification, sanitizeId } from './agentService';

export const VISIT_TIME_SLOTS = [
  '09:30 AM',
  '11:00 AM',
  '01:00 PM',
  '03:00 PM',
  '04:30 PM',
  '06:00 PM',
] as const;

export interface UpcomingVisitDate {
  dateStr: string;
  weekday: string;
  dayNumber: string;
  monthLabel: string;
  isToday: boolean;
}

export function getUpcomingVisitDates(days = 14): UpcomingVisitDate[] {
  const result: UpcomingVisitDate[] = [];
  const now = new Date();

  for (let i = 0; i < days; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    result.push({
      dateStr: `${yyyy}-${mm}-${dd}`,
      weekday: d.toLocaleDateString('en-US', { weekday: 'short' }),
      dayNumber: dd,
      monthLabel: d.toLocaleDateString('en-US', { month: 'short' }),
      isToday: i === 0,
    });
  }

  return result;
}

function parseSlotMinutes(slotLabel: string): number {
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(slotLabel.trim());
  if (!match) return 0;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const period = match[3].toUpperCase();
  if (period === 'PM' && hours !== 12) hours += 12;
  if (period === 'AM' && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

export function isTimeSlotInPast(dateStr: string, slotLabel: string): boolean {
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  if (dateStr !== todayStr) return false;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  return parseSlotMinutes(slotLabel) <= nowMinutes + 30;
}

export function formatVisitDateDisplay(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function subscribePropertyOccupiedSlots(
  propertyId: string,
  onData: (slots: PropertyVisitSlot[]) => void,
  onError?: (err: unknown) => void
) {
  const safePropId = sanitizeId(propertyId, '1');
  const path = 'propertyVisitSlots';
  const q = query(collection(db, path), where('propertyId', '==', safePropId));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: PropertyVisitSlot[] = [];
      snapshot.forEach((docSnap) => {
        const slot = { id: docSnap.id, ...docSnap.data() } as PropertyVisitSlot;
        if (slot.status === VisitStatus.PENDING || slot.status === VisitStatus.ACCEPTED) {
          list.push(slot);
        }
      });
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

export function subscribeBuyerVisits(
  buyerId: string,
  onData: (visits: PropertyVisit[]) => void
) {
  const path = 'visits';
  const q = query(collection(db, path), where('buyerId', '==', buyerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: PropertyVisit[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() } as PropertyVisit);
      });
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeSellerVisits(
  sellerId: string,
  onData: (visits: PropertyVisit[]) => void
) {
  const path = 'visits';
  const q = query(collection(db, path), where('sellerId', '==', sellerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: PropertyVisit[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() } as PropertyVisit);
      });
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createPropertyVisitRequest(params: {
  property: Property;
  buyerId: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  sellerId: string;
  visitDate: string;
  visitTime: string;
  visitType: VisitType;
  notes?: string;
}): Promise<PropertyVisit> {
  const safeBuyerId = sanitizeId(params.buyerId);
  const safeSellerId = sanitizeId(params.sellerId, 'u1');
  if (safeBuyerId === safeSellerId) {
    throw new Error('You cannot schedule a property visit on your own listing.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.visitDate)) {
    throw new Error('Please select a valid visit date.');
  }
  const cleanPhone = params.buyerPhone.trim().slice(0, 32);
  if (cleanPhone.length < 5) {
    throw new Error('Please enter a valid contact phone number.');
  }

  const visitId = `VISIT-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date().toISOString();
  const safePropId = sanitizeId(params.property.id, '1');
  const safeImage =
    params.property.images?.[0] &&
    (params.property.images[0].startsWith('http://') ||
      params.property.images[0].startsWith('https://'))
      ? params.property.images[0].slice(0, 2000)
      : undefined;

  const cleanNotes = params.notes?.trim().slice(0, 500);

  const visitDoc: PropertyVisit = {
    id: visitId,
    propertyId: safePropId,
    propertyTitle: params.property.title.trim().slice(0, 200) || 'Property Viewing',
    propertyLocation: `${params.property.location}, ${params.property.city}`
      .trim()
      .slice(0, 200),
    ...(safeImage ? { propertyImage: safeImage } : {}),
    buyerId: safeBuyerId,
    buyerName: params.buyerName.trim().slice(0, 100) || 'Prospective Buyer',
    buyerEmail: params.buyerEmail.trim().slice(0, 256) || 'buyer@smartprop.ai',
    buyerPhone: cleanPhone,
    sellerId: safeSellerId,
    visitDate: params.visitDate,
    visitTime: params.visitTime.trim().slice(0, 20),
    visitType: params.visitType,
    status: VisitStatus.PENDING,
    ...(cleanNotes ? { notes: cleanNotes } : {}),
    createdAt: now,
    updatedAt: now,
  };

  const slotDoc: PropertyVisitSlot = {
    id: visitId,
    propertyId: safePropId,
    buyerId: safeBuyerId,
    sellerId: safeSellerId,
    visitDate: params.visitDate,
    visitTime: params.visitTime.trim().slice(0, 20),
    status: VisitStatus.PENDING,
    createdAt: now,
    updatedAt: now,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'visits', visitId), visitDoc);
    batch.set(doc(db, 'propertyVisitSlots', visitId), slotDoc);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `visits/${visitId}`);
    throw error;
  }

  // Notify real agent/seller in real time when host is a registered user UID
  if (!/^u\d+$/.test(safeSellerId)) {
    await createClientNotification({
      agentId: safeSellerId,
      clientId: safeBuyerId,
      clientName: visitDoc.buyerName,
      type: 'viewing',
      title: `Visit Request: ${formatVisitDateDisplay(visitDoc.visitDate)} · ${visitDoc.visitTime}`,
      body: `${visitDoc.buyerName} requested a ${
        visitDoc.visitType === 'virtual' ? 'live virtual' : 'in-person'
      } visit for ${visitDoc.propertyTitle}.`,
      propertyId: visitDoc.propertyId,
      propertyTitle: visitDoc.propertyTitle,
    }).catch((err) => {
      console.warn('Viewing notification skipped:', err);
    });
  }

  return visitDoc;
}

export async function updateVisitStatusBySeller(
  visitId: string,
  decision: VisitStatus.ACCEPTED | VisitStatus.REJECTED,
  sellerNote?: string
): Promise<void> {
  const safeId = sanitizeId(visitId);
  const now = new Date().toISOString();
  const cleanNote = sellerNote?.trim().slice(0, 500);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'visits', safeId), {
      status: decision,
      ...(cleanNote !== undefined && cleanNote.length > 0 ? { sellerNote: cleanNote } : {}),
      updatedAt: now,
    });
    batch.update(doc(db, 'propertyVisitSlots', safeId), {
      status: decision,
      updatedAt: now,
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `visits/${safeId}`);
  }
}

export async function cancelVisitByBuyer(visitId: string): Promise<void> {
  const safeId = sanitizeId(visitId);
  const now = new Date().toISOString();

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'visits', safeId), {
      status: VisitStatus.CANCELLED,
      updatedAt: now,
    });
    batch.update(doc(db, 'propertyVisitSlots', safeId), {
      status: VisitStatus.CANCELLED,
      updatedAt: now,
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `visits/${safeId}`);
  }
}
