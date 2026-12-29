import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { handleFirestoreError } from '../lib/utils';
import {
  ListingType,
  OperationType,
  Property,
  PropertyNotification,
  PropertyStatus,
  PropertyType,
  SavedSearch,
} from '../types';

export const SHOWCASE_PROPERTIES: Property[] = [
  {
    id: '1',
    title: 'Modern Villa with Smart Features',
    description:
      'Architectural smart villa in Sector F-7 featuring double-glazed floor-to-ceiling windows, automated climate control, biometric entry, designer Italian kitchen, landscaped lawn, and rooftop terrace overlooking the Margalla Hills.',
    price: 45000000,
    location: 'Sector F-7',
    city: 'Islamabad',
    type: PropertyType.HOUSE,
    bedrooms: 4,
    bathrooms: 5,
    area: 10,
    areaUnit: 'marla',
    images: [
      'https://images.unsplash.com/photo-1613490493576-7fde63acd811?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?auto=format&fit=crop&q=80&w=1200',
    ],
    ownerId: 'u1',
    status: PropertyStatus.ACTIVE,
    listingType: ListingType.SELL,
    isAIPredicted: true,
    aiEstimatedPrice: 43500000,
    aiConfidenceScore: 0.92,
    createdAt: '2026-12-03T10:00:00.000Z',
    updatedAt: '2026-12-03T10:00:00.000Z',
  },
  {
    id: '2',
    title: 'Luxury Apartment in Bahria Town',
    description:
      'High-floor executive apartment in Phase 7 with panoramic city views, 24/7 standby power generation, underground reserved parking, smart intercom access, and direct walking access to cafes and fitness centers.',
    price: 12000000,
    location: 'Phase 7',
    city: 'Rawalpindi',
    type: PropertyType.APARTMENT,
    bedrooms: 2,
    bathrooms: 2,
    area: 5,
    areaUnit: 'marla',
    images: [
      'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1616594039964-ae9021a400a0?auto=format&fit=crop&q=80&w=1200',
    ],
    ownerId: 'u2',
    status: PropertyStatus.ACTIVE,
    listingType: ListingType.SELL,
    isAIPredicted: true,
    aiEstimatedPrice: 11800000,
    aiConfidenceScore: 0.89,
    createdAt: '2026-12-02T14:00:00.000Z',
    updatedAt: '2026-12-02T14:00:00.000Z',
  },
  {
    id: '3',
    title: 'Commercial Plaza near Metro',
    description:
      'Corner 1-kanal commercial building in the heart of Gulberg with dual-street frontage, high-speed elevator shaft, basement parking for 18 vehicles, and strong corporate tenant yield potential.',
    price: 85000000,
    location: 'Gulberg',
    city: 'Lahore',
    type: PropertyType.COMMERCIAL,
    bedrooms: 0,
    bathrooms: 4,
    area: 1,
    areaUnit: 'kanal',
    images: [
      'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1497366811353-6870744d04b2?auto=format&fit=crop&q=80&w=1200',
    ],
    ownerId: 'u3',
    status: PropertyStatus.ACTIVE,
    listingType: ListingType.SELL,
    isAIPredicted: true,
    aiEstimatedPrice: 82000000,
    aiConfidenceScore: 0.91,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  },
  {
    id: '4',
    title: 'Elegant Family House',
    description:
      'Sunlit 8-marla family residence in DHA Phase 6 featuring solid ash-wood doors, imported porcelain flooring, separate drawing/dining lounge, dirty kitchen, and proximity to Raya Golf & Country Club.',
    price: 32000000,
    location: 'DHA Phase 6',
    city: 'Lahore',
    type: PropertyType.HOUSE,
    bedrooms: 3,
    bathrooms: 3,
    area: 8,
    areaUnit: 'marla',
    images: [
      'https://images.unsplash.com/photo-1570129477492-45c003edd2be?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&q=80&w=1200',
    ],
    ownerId: 'u4',
    status: PropertyStatus.ACTIVE,
    listingType: ListingType.SELL,
    isAIPredicted: true,
    aiEstimatedPrice: 31000000,
    aiConfidenceScore: 0.90,
    createdAt: '2026-11-30T11:00:00.000Z',
    updatedAt: '2026-11-30T11:00:00.000Z',
  },
  {
    id: '5',
    title: 'Designer Courtyard Residence',
    description:
      'Brand-new 1-kanal contemporary home in Sector E-11 with double-height foyer, central atrium courtyard, 5 en-suite bedrooms, home cinema lounge, solar hybrid backup, and wide paved approach road.',
    price: 58000000,
    location: 'Sector E-11',
    city: 'Islamabad',
    type: PropertyType.HOUSE,
    bedrooms: 5,
    bathrooms: 6,
    area: 1,
    areaUnit: 'kanal',
    images: [
      'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1600566753376-12c8ab7fb75b?auto=format&fit=crop&q=80&w=1200',
    ],
    ownerId: 'u5',
    status: PropertyStatus.ACTIVE,
    listingType: ListingType.SELL,
    isAIPredicted: true,
    aiEstimatedPrice: 56500000,
    aiConfidenceScore: 0.93,
    createdAt: '2026-11-29T09:30:00.000Z',
    updatedAt: '2026-11-29T09:30:00.000Z',
  },
  {
    id: '6',
    title: 'Contemporary 2-Kanal Bungalow',
    description:
      'Ultra-luxury bungalow in DHA Phase 8 Karachi boasting a heated plunge pool, landscaped pergolas, German Poggenpohl kitchen cabinetry, servant quarters, and full perimeter CCTV automation.',
    price: 115000000,
    location: 'DHA Phase 8',
    city: 'Karachi',
    type: PropertyType.HOUSE,
    bedrooms: 6,
    bathrooms: 7,
    area: 2,
    areaUnit: 'kanal',
    images: [
      'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1600585154526-990dced4db0d?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&q=80&w=1200',
    ],
    ownerId: 'u6',
    status: PropertyStatus.ACTIVE,
    listingType: ListingType.SELL,
    isAIPredicted: true,
    aiEstimatedPrice: 112000000,
    aiConfidenceScore: 0.94,
    createdAt: '2026-11-28T16:15:00.000Z',
    updatedAt: '2026-11-28T16:15:00.000Z',
  },
  {
    id: '7',
    title: 'Minimalist Corner Villa',
    description:
      'Corner 10-marla designer villa in Bahria Town Phase 8 Rawalpindi with lush side garden, matte-black aluminum facades, modular wardrobes, and easy access to GT Road and Ring Road interchange.',
    price: 26500000,
    location: 'Bahria Town Phase 8',
    city: 'Rawalpindi',
    type: PropertyType.HOUSE,
    bedrooms: 4,
    bathrooms: 4,
    area: 10,
    areaUnit: 'marla',
    images: [
      'https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1616594039964-ae9021a400a0?auto=format&fit=crop&q=80&w=1200',
    ],
    ownerId: 'u7',
    status: PropertyStatus.ACTIVE,
    listingType: ListingType.SELL,
    isAIPredicted: true,
    aiEstimatedPrice: 25900000,
    aiConfidenceScore: 0.91,
    createdAt: '2026-11-27T12:00:00.000Z',
    updatedAt: '2026-11-27T12:00:00.000Z',
  },
  {
    id: '8',
    title: 'Clifton Sea-Facing Penthouse',
    description:
      'Expansive 3,200 sq ft penthouse in Clifton Block 2 offering unobstructed Arabian Sea views, private wrap-around sun deck, concierge lobby, dual elevators, and resort-style rooftop gym access.',
    price: 68000000,
    location: 'Clifton Block 2',
    city: 'Karachi',
    type: PropertyType.APARTMENT,
    bedrooms: 4,
    bathrooms: 4,
    area: 3200,
    areaUnit: 'sqft',
    images: [
      'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&q=80&w=1200',
    ],
    ownerId: 'u8',
    status: PropertyStatus.ACTIVE,
    listingType: ListingType.SELL,
    isAIPredicted: true,
    aiEstimatedPrice: 66000000,
    aiConfidenceScore: 0.90,
    createdAt: '2026-11-26T10:30:00.000Z',
    updatedAt: '2026-11-26T10:30:00.000Z',
  },
  {
    id: '9',
    title: 'Smart Margalla View Estate',
    description:
      'Prestigious 2-kanal diplomatic-enclave grade estate in Sector F-6 featuring marble-clad reception halls, landscaped orchard terrace, indoor heated pool, basement gym, and 4-car covered garage.',
    price: 145000000,
    location: 'Sector F-6',
    city: 'Islamabad',
    type: PropertyType.HOUSE,
    bedrooms: 6,
    bathrooms: 7,
    area: 2,
    areaUnit: 'kanal',
    images: [
      'https://images.unsplash.com/photo-1564013799919-ab600027ffc6?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1600573472592-401b489a3cdc?auto=format&fit=crop&q=80&w=1200',
    ],
    ownerId: 'u9',
    status: PropertyStatus.ACTIVE,
    listingType: ListingType.SELL,
    isAIPredicted: true,
    aiEstimatedPrice: 141000000,
    aiConfidenceScore: 0.95,
    createdAt: '2026-11-25T15:00:00.000Z',
    updatedAt: '2026-11-25T15:00:00.000Z',
  },
  {
    id: '10',
    title: 'Gulberg Heights Sky Suite',
    description:
      'Bright 2,100 sq ft three-bedroom luxury apartment off MM Alam Road with oak parquet floors, open island kitchen, smart curtains, valet parking, and walking distance to Liberty and Main Boulevard.',
    price: 29500000,
    location: 'Gulberg III',
    city: 'Lahore',
    type: PropertyType.APARTMENT,
    bedrooms: 3,
    bathrooms: 3,
    area: 2100,
    areaUnit: 'sqft',
    images: [
      'https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&q=80&w=1200',
    ],
    ownerId: 'u10',
    status: PropertyStatus.ACTIVE,
    listingType: ListingType.SELL,
    isAIPredicted: true,
    aiEstimatedPrice: 28800000,
    aiConfidenceScore: 0.88,
    createdAt: '2026-11-24T13:20:00.000Z',
    updatedAt: '2026-11-24T13:20:00.000Z',
  },
  {
    id: '11',
    title: 'Spanish Elevation Residence',
    description:
      'Stately 10-marla Spanish-style villa in Hayatabad Phase 3 featuring arched sandstone balconies, double kitchen layout, solar water heating, security guard cabin, and quiet cul-de-sac street.',
    price: 34500000,
    location: 'Hayatabad Phase 3',
    city: 'Peshawar',
    type: PropertyType.HOUSE,
    bedrooms: 5,
    bathrooms: 5,
    area: 10,
    areaUnit: 'marla',
    images: [
      'https://images.unsplash.com/photo-1580587771525-78b9dba3b914?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&q=80&w=1200',
    ],
    ownerId: 'u11',
    status: PropertyStatus.ACTIVE,
    listingType: ListingType.SELL,
    isAIPredicted: true,
    aiEstimatedPrice: 33400000,
    aiConfidenceScore: 0.89,
    createdAt: '2026-11-23T11:45:00.000Z',
    updatedAt: '2026-11-23T11:45:00.000Z',
  },
  {
    id: '12',
    title: 'Blue Area Corporate Tower Floor',
    description:
      'Full 4,200 sq ft Grade-A office floor along Jinnah Avenue in Blue Area with glass boardrooms, raised server flooring, central VRF HVAC, dedicated Metrobus access, and high corporate rental demand.',
    price: 95000000,
    location: 'Blue Area',
    city: 'Islamabad',
    type: PropertyType.COMMERCIAL,
    bedrooms: 0,
    bathrooms: 3,
    area: 4200,
    areaUnit: 'sqft',
    images: [
      'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1497366811353-6870744d04b2?auto=format&fit=crop&q=80&w=1200',
    ],
    ownerId: 'u12',
    status: PropertyStatus.ACTIVE,
    listingType: ListingType.SELL,
    isAIPredicted: true,
    aiEstimatedPrice: 92500000,
    aiConfidenceScore: 0.92,
    createdAt: '2026-11-22T09:00:00.000Z',
    updatedAt: '2026-11-22T09:00:00.000Z',
  },
  {
    id: '13',
    title: 'Model Town Garden Residence',
    description:
      'Elegant 12-marla single-unit residence in Model Town Link Road vicinity offering a mature front orchard, vaulted living room ceiling, study nook, and walking distance to Model Town Circular Park.',
    price: 42000000,
    location: 'Model Town',
    city: 'Lahore',
    type: PropertyType.HOUSE,
    bedrooms: 4,
    bathrooms: 5,
    area: 12,
    areaUnit: 'marla',
    images: [
      'https://images.unsplash.com/photo-1600573472592-401b489a3cdc?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1600566753376-12c8ab7fb75b?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?auto=format&fit=crop&q=80&w=1200',
    ],
    ownerId: 'u13',
    status: PropertyStatus.ACTIVE,
    listingType: ListingType.SELL,
    isAIPredicted: true,
    aiEstimatedPrice: 40800000,
    aiConfidenceScore: 0.91,
    createdAt: '2026-11-21T14:10:00.000Z',
    updatedAt: '2026-11-21T14:10:00.000Z',
  },
  {
    id: '14',
    title: 'F-8 Centaurus Executive Suite',
    description:
      'Turnkey 2,400 sq ft residence in Sector F-8 overlooking Centaurus Mall skyline with smart lighting automation, marble baths, fitness club membership, and 24-hour reception concierge.',
    price: 38000000,
    location: 'Sector F-8',
    city: 'Islamabad',
    type: PropertyType.APARTMENT,
    bedrooms: 3,
    bathrooms: 3,
    area: 2400,
    areaUnit: 'sqft',
    images: [
      'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1616594039964-ae9021a400a0?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&q=80&w=1200',
    ],
    ownerId: 'u14',
    status: PropertyStatus.ACTIVE,
    listingType: ListingType.SELL,
    isAIPredicted: true,
    aiEstimatedPrice: 36900000,
    aiConfidenceScore: 0.90,
    createdAt: '2026-11-20T16:40:00.000Z',
    updatedAt: '2026-11-20T16:40:00.000Z',
  },
  {
    id: '15',
    title: 'Shahrah-e-Faisal Tech Hub Floor',
    description:
      'Modern 2,800 sq ft commercial workspace in PECHS Block 6 just off Shahrah-e-Faisal featuring acoustic conference pods, dual fiber conduits, biometric access, and 6 dedicated parking bays.',
    price: 54000000,
    location: 'PECHS Block 6',
    city: 'Karachi',
    type: PropertyType.COMMERCIAL,
    bedrooms: 0,
    bathrooms: 2,
    area: 2800,
    areaUnit: 'sqft',
    images: [
      'https://images.unsplash.com/photo-1497366811353-6870744d04b2?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&q=80&w=1200',
    ],
    ownerId: 'u15',
    status: PropertyStatus.ACTIVE,
    listingType: ListingType.SELL,
    isAIPredicted: true,
    aiEstimatedPrice: 52500000,
    aiConfidenceScore: 0.88,
    createdAt: '2026-11-19T12:15:00.000Z',
    updatedAt: '2026-11-19T12:15:00.000Z',
  },
  {
    id: '16',
    title: 'Prime Corner 1-Kanal Plot',
    description:
      'Possession-ready, level 1-kanal residential plot on a 60-foot main avenue in DHA Phase 2 Islamabad with underground electricity, Sui gas network, and immediate construction approval.',
    price: 36000000,
    location: 'DHA Phase 2',
    city: 'Islamabad',
    type: PropertyType.PLOT,
    bedrooms: 0,
    bathrooms: 0,
    area: 1,
    areaUnit: 'kanal',
    images: [
      'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1556995378-4704c33dc8e0?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1523844203081-56a85e95590c?auto=format&fit=crop&q=80&w=1200',
    ],
    ownerId: 'u16',
    status: PropertyStatus.ACTIVE,
    listingType: ListingType.SELL,
    isAIPredicted: true,
    aiEstimatedPrice: 35200000,
    aiConfidenceScore: 0.93,
    createdAt: '2026-11-18T08:30:00.000Z',
    updatedAt: '2026-11-18T08:30:00.000Z',
  },
  {
    id: '17',
    title: 'Creek Vista Terrace Apartment',
    description:
      'Generously proportioned 1,850 sq ft apartment in DHA Phase 8 Karachi with sea-breeze terrace, maids quarter, standby generator, community mosque, and gated 24/7 security patrol.',
    price: 24000000,
    location: 'DHA Phase 8',
    city: 'Karachi',
    type: PropertyType.APARTMENT,
    bedrooms: 3,
    bathrooms: 3,
    area: 1850,
    areaUnit: 'sqft',
    images: [
      'https://images.unsplash.com/photo-1616594039964-ae9021a400a0?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&q=80&w=1200',
    ],
    ownerId: 'u17',
    status: PropertyStatus.ACTIVE,
    listingType: ListingType.SELL,
    isAIPredicted: true,
    aiEstimatedPrice: 23500000,
    aiConfidenceScore: 0.87,
    createdAt: '2026-11-17T17:00:00.000Z',
    updatedAt: '2026-11-17T17:00:00.000Z',
  },
  {
    id: '18',
    title: 'Saddar Flagship Retail Showroom',
    description:
      'High-visibility 6-marla triple-story commercial building on main Saddar Bank Road with glass curtain storefront, warehouse mezzanine, and ideal layout for banks, flagship retail, or clinics.',
    price: 48000000,
    location: 'Saddar Bank Road',
    city: 'Rawalpindi',
    type: PropertyType.COMMERCIAL,
    bedrooms: 0,
    bathrooms: 2,
    area: 6,
    areaUnit: 'marla',
    images: [
      'https://images.unsplash.com/photo-1591049433264-618fa2f4558f?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&q=80&w=1200',
    ],
    ownerId: 'u18',
    status: PropertyStatus.ACTIVE,
    listingType: ListingType.SELL,
    isAIPredicted: true,
    aiEstimatedPrice: 46800000,
    aiConfidenceScore: 0.89,
    createdAt: '2026-11-16T10:00:00.000Z',
    updatedAt: '2026-11-16T10:00:00.000Z',
  },
  {
    id: '19',
    title: 'Park-Facing 10-Marla Residential Plot',
    description:
      'Solid-ground 10-marla residential plot in DHA Multan Sector M directly opposite a 4-kanal community park, clear all-dues transfer file, and rapid neighborhood construction growth.',
    price: 14500000,
    location: 'DHA Sector M',
    city: 'Multan',
    type: PropertyType.PLOT,
    bedrooms: 0,
    bathrooms: 0,
    area: 10,
    areaUnit: 'marla',
    images: [
      'https://images.unsplash.com/photo-1556995378-4704c33dc8e0?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1656646404483-7cc29484e6d8?auto=format&fit=crop&q=80&w=1200',
    ],
    ownerId: 'u19',
    status: PropertyStatus.ACTIVE,
    listingType: ListingType.SELL,
    isAIPredicted: true,
    aiEstimatedPrice: 14200000,
    aiConfidenceScore: 0.90,
    createdAt: '2026-11-15T11:30:00.000Z',
    updatedAt: '2026-11-15T11:30:00.000Z',
  },
  {
    id: '20',
    title: 'Main Boulevard Commercial Plot',
    description:
      'Prime 8-marla commercial plot on Canal Express Road in Citi Housing Faisalabad with wide customer parking apron, high daily commuter traffic, and approved multi-story plaza zoning.',
    price: 28000000,
    location: 'Canal Road',
    city: 'Faisalabad',
    type: PropertyType.PLOT,
    bedrooms: 0,
    bathrooms: 0,
    area: 8,
    areaUnit: 'marla',
    images: [
      'https://images.unsplash.com/photo-1656646404483-7cc29484e6d8?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1523844203081-56a85e95590c?auto=format&fit=crop&q=80&w=1200',
      'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&q=80&w=1200',
    ],
    ownerId: 'u20',
    status: PropertyStatus.ACTIVE,
    listingType: ListingType.SELL,
    isAIPredicted: true,
    aiEstimatedPrice: 27400000,
    aiConfidenceScore: 0.88,
    createdAt: '2026-11-14T09:00:00.000Z',
    updatedAt: '2026-11-14T09:00:00.000Z',
  },
];

export function matchesSavedSearch(property: Property, search: SavedSearch): boolean {
  if (!search.isActive) return false;
  if (property.status && property.status !== PropertyStatus.ACTIVE) return false;

  if (search.city && search.city !== 'all') {
    const cityLower = search.city.toLowerCase();
    const matchesCity =
      property.city.toLowerCase() === cityLower ||
      property.location.toLowerCase().includes(cityLower);
    if (!matchesCity) return false;
  }

  if (search.propertyType && search.propertyType !== 'all') {
    if (String(property.type).toLowerCase() !== search.propertyType.toLowerCase()) {
      return false;
    }
  }

  if (search.listingType && search.listingType !== 'all') {
    if (String(property.listingType).toLowerCase() !== search.listingType.toLowerCase()) {
      return false;
    }
  }

  if (search.maxPrice > 0 && property.price > search.maxPrice) {
    return false;
  }

  if (search.minBedrooms > 0 && (property.bedrooms || 0) < search.minBedrooms) {
    return false;
  }

  const trimmedQuery = search.queryText.trim().toLowerCase();
  if (trimmedQuery) {
    const haystack = `${property.title} ${property.location} ${property.city} ${property.description || ''}`.toLowerCase();
    const tokens = trimmedQuery.split(/\s+/).filter(Boolean);
    const allTokensMatch = tokens.every((token) => haystack.includes(token));
    if (!allTokensMatch) return false;
  }

  return true;
}

export function buildNotificationId(searchId: string, propertyId: string): string {
  const safeSearch = searchId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 56);
  const safeProp = propertyId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 56);
  return `ALERT-${safeSearch}-${safeProp}`.slice(0, 128);
}

export function subscribeActiveProperties(
  onData: (properties: Property[]) => void,
  onError?: (err: unknown) => void
) {
  const path = 'properties';
  const q = query(collection(db, path), where('status', '==', 'active'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: Property[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() } as Property);
      });
      list.sort(
        (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
      );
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

export function subscribeSavedSearches(
  userId: string,
  onData: (searches: SavedSearch[]) => void
) {
  const path = `users/${userId}/savedSearches`;
  const q = query(collection(db, path), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: SavedSearch[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() } as SavedSearch);
      });
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeNotifications(
  userId: string,
  onData: (notifications: PropertyNotification[]) => void
) {
  const path = `users/${userId}/notifications`;
  const q = query(collection(db, path), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: PropertyNotification[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() } as PropertyNotification);
      });
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createSavedSearch(
  userId: string,
  input: Omit<SavedSearch, 'id' | 'userId' | 'createdAt' | 'isActive'>
): Promise<SavedSearch> {
  const id = `SRCH-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const path = `users/${userId}/savedSearches`;
  const payload: SavedSearch = {
    id,
    userId,
    name: input.name.trim().slice(0, 120) || 'Saved Property Alert',
    queryText: input.queryText.trim().slice(0, 120),
    city: (input.city.trim() || 'all').slice(0, 60),
    propertyType: input.propertyType || 'all',
    listingType: input.listingType || 'all',
    maxPrice: Math.max(0, Number(input.maxPrice) || 0),
    minBedrooms: Math.max(0, Math.min(50, Math.floor(Number(input.minBedrooms) || 0))),
    isActive: true,
    createdAt: new Date().toISOString(),
  };

  try {
    await setDoc(doc(db, path, id), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${path}/${id}`);
    throw error;
  }
}

export async function toggleSavedSearchActive(userId: string, search: SavedSearch): Promise<void> {
  const path = `users/${userId}/savedSearches/${search.id}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'savedSearches', search.id), {
      isActive: !search.isActive,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSavedSearch(userId: string, searchId: string): Promise<void> {
  const path = `users/${userId}/savedSearches/${searchId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'savedSearches', searchId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createMatchNotification(
  userId: string,
  search: SavedSearch,
  property: Property
): Promise<PropertyNotification> {
  const id = buildNotificationId(search.id, property.id);
  const path = `users/${userId}/notifications`;
  const safeImage =
    property.images?.[0] &&
    (property.images[0].startsWith('http://') || property.images[0].startsWith('https://'))
      ? property.images[0].slice(0, 2000)
      : undefined;

  const payload: PropertyNotification = {
    id,
    userId,
    searchId: search.id,
    searchName: search.name.slice(0, 120),
    propertyId: property.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || '1',
    propertyTitle: property.title.slice(0, 200) || 'Matching Property',
    propertyLocation: `${property.location}, ${property.city}`.slice(0, 200),
    propertyPrice: Math.max(0, Number(property.price) || 0),
    ...(safeImage ? { propertyImage: safeImage } : {}),
    read: false,
    createdAt: new Date().toISOString(),
  };

  try {
    await setDoc(doc(db, path, id), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${path}/${id}`);
    throw error;
  }
}

export async function markNotificationRead(userId: string, notificationId: string): Promise<void> {
  const path = `users/${userId}/notifications/${notificationId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'notifications', notificationId), {
      read: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markAllNotificationsRead(
  userId: string,
  notifications: PropertyNotification[]
): Promise<void> {
  const unread = notifications.filter((n) => !n.read);
  await Promise.all(unread.map((n) => markNotificationRead(userId, n.id)));
}

export async function deleteNotification(userId: string, notificationId: string): Promise<void> {
  const path = `users/${userId}/notifications/${notificationId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'notifications', notificationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
