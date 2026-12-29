export enum UserRole {
  BUYER_SELLER = 'buyer_seller',
  BUYER = 'buyer',
  SELLER = 'seller',
  AGENT = 'agent',
  ADMIN = 'admin',
}

export enum PropertyType {
  HOUSE = 'house',
  APARTMENT = 'apartment',
  PLOT = 'plot',
  COMMERCIAL = 'commercial',
}

export enum ListingType {
  SELL = 'sell',
  RENT = 'rent',
}

export enum PropertyStatus {
  ACTIVE = 'active',
  SOLD = 'sold',
  RENTED = 'rented',
  PENDING = 'pending',
}

export interface User {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  phoneNumber?: string;
  agencyName?: string;
  isVerified: boolean;
  createdAt: string;
}

export interface AgentProfile {
  uid: string;
  displayName: string;
  agencyName: string;
  specialty: string;
  city: string;
  isOnline: boolean;
  createdAt: string;
}

export interface Property {
  id: string;
  title: string;
  description: string;
  price: number;
  location: string;
  city: string;
  type: PropertyType;
  bedrooms: number;
  bathrooms: number;
  area: number;
  areaUnit: 'marla' | 'kanal' | 'sqft';
  images: string[];
  ownerId: string;
  agentId?: string;
  status: PropertyStatus;
  listingType: ListingType;
  isAIPredicted?: boolean;
  aiEstimatedPrice?: number;
  aiConfidenceScore?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ChatThread {
  id: string;
  clientId: string;
  clientName: string;
  agentId: string;
  agentName: string;
  propertyId: string;
  propertyTitle: string;
  lastMessage: string;
  lastMessageSenderId: string;
  unreadByAgent: number;
  unreadByClient: number;
  status: 'active' | 'archived';
  createdAt: string;
  updatedAt: string;
}

export interface Message {
  id: string;
  chatId: string;
  clientId: string;
  agentId: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  text: string;
  createdAt: string;
}

export type ClientNotificationType = 'message' | 'inquiry' | 'offer' | 'viewing';

export interface ClientNotification {
  id: string;
  agentId: string;
  clientId: string;
  clientName: string;
  type: ClientNotificationType;
  title: string;
  body: string;
  propertyId?: string;
  propertyTitle?: string;
  chatId?: string;
  read: boolean;
  createdAt: string;
}

export interface Inquiry {
  id: string;
  propertyId: string;
  senderId: string;
  receiverId: string;
  message: string;
  status: 'new' | 'replied' | 'closed';
  createdAt: string;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export enum OfferStatus {
  PENDING = 'pending',
  ACCEPTED = 'accepted',
  REJECTED = 'rejected',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
}

export interface Offer {
  id: string;
  propertyId: string;
  propertyTitle: string;
  propertyPrice: number;
  propertyImage?: string;
  propertyLocation?: string;
  buyerId: string;
  buyerName: string;
  buyerEmail: string;
  sellerId: string;
  offeredPrice: number;
  paymentMethod: 'cash' | 'mortgage' | 'installments';
  status: OfferStatus;
  tokenAmountPaid?: number;
  transactionId?: string;
  notes?: string;
  digitalSignature?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SavedSearch {
  id: string;
  userId: string;
  name: string;
  queryText: string;
  city: string;
  propertyType: 'all' | 'house' | 'apartment' | 'plot' | 'commercial';
  listingType: 'all' | 'sell' | 'rent';
  maxPrice: number;
  minBedrooms: number;
  isActive: boolean;
  createdAt: string;
}

export interface PropertyNotification {
  id: string;
  userId: string;
  searchId: string;
  searchName: string;
  propertyId: string;
  propertyTitle: string;
  propertyLocation: string;
  propertyPrice: number;
  propertyImage?: string;
  read: boolean;
  createdAt: string;
}

export enum VisitStatus {
  PENDING = 'pending',
  ACCEPTED = 'accepted',
  REJECTED = 'rejected',
  CANCELLED = 'cancelled',
}

export type VisitType = 'in_person' | 'virtual';

export interface PropertyVisit {
  id: string;
  propertyId: string;
  propertyTitle: string;
  propertyLocation: string;
  propertyImage?: string;
  buyerId: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  sellerId: string;
  visitDate: string; // YYYY-MM-DD
  visitTime: string; // e.g. 11:00 AM
  visitType: VisitType;
  status: VisitStatus;
  notes?: string;
  sellerNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PropertyVisitSlot {
  id: string;
  propertyId: string;
  buyerId: string;
  sellerId: string;
  visitDate: string;
  visitTime: string;
  status: VisitStatus;
  createdAt: string;
  updatedAt: string;
}

