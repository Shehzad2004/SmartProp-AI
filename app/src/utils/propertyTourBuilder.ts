import { Property, PropertyType } from '../types';
import type { PanoramaHotspot } from '../components/Panorama360Viewer';

export interface TourRoomNode {
  id: string;
  name: string;
  subtitle?: string;
  image: string;
  secondaryImage?: string;
  isEquirectangular?: boolean;
  aspectRatio: number;
  aiAnalysis: {
    ceilingHeight: string;
    lighting: string;
    materials: string[];
    features: string[];
    description: string;
  };
  hotspots: Array<{
    title: string;
    angle: number;
    pitch?: number;
    y?: number;
    targetRoomId: string;
  }>;
  narration: string;
}

const FALLBACK_IMAGES = [
  'https://images.unsplash.com/photo-1613490493576-7fde63acd811?auto=format&fit=crop&q=80&w=1600',
  'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&q=80&w=1600',
  'https://images.unsplash.com/photo-1616594039964-ae9021a400a0?auto=format&fit=crop&q=80&w=1600',
];

function getSpaceTemplates(property: Property) {
  switch (property.type) {
    case PropertyType.APARTMENT:
      return [
        {
          id: 'exterior',
          name: 'Tower & Arrival Terrace',
          subtitle: `${property.location}, ${property.city}`,
          ceilingHeight: '11.5 ft Lobby & Balcony Clear',
          lighting: 'Elevated panoramic daylight exposure',
          materials: ['Architectural Glass', 'Brushed Aluminum', 'Porcelain Tile'],
          features: ['Dedicated Elevator Access', '24/7 Concierge Desk', 'Covered Parking'],
        },
        {
          id: 'living',
          name: 'Open-Plan Living Salon',
          subtitle: `${property.bedrooms || 2} Bed Layout · ${property.area} ${property.areaUnit}`,
          ceilingHeight: '10.5 ft Recessed Coffer',
          lighting: 'Floor-to-ceiling natural glazing',
          materials: ['Engineered Oak', 'Quartz Countertops', 'Matte Plaster'],
          features: ['Smart Climate Control', 'Integrated Kitchen Island', 'Acoustic Glazing'],
        },
        {
          id: 'bedroom',
          name: 'Primary Suite & Lounge',
          subtitle: `${property.bathrooms || 2} Baths · Private Balcony`,
          ceilingHeight: '10.0 ft Acoustic Ceiling',
          lighting: 'Warm cove LED & daylight louvers',
          materials: ['Walnut Millwork', 'Imported Marble', 'Linen Drapery'],
          features: ['Walk-in Wardrobe', 'En-suite Rain Shower', 'Smart Blackout Blinds'],
        },
      ];
    case PropertyType.COMMERCIAL:
      return [
        {
          id: 'facade',
          name: 'Main Boulevard Frontage',
          subtitle: `${property.location}, ${property.city}`,
          ceilingHeight: '16.0 ft Double-Height Atrium',
          lighting: 'Curtain-wall daylight façade',
          materials: ['Low-E Tempered Glass', 'Granite Cladding', 'Steel Mullions'],
          features: ['High-Visibility Signage', 'Customer Parking Apron', 'Dual Entry Access'],
        },
        {
          id: 'floorplate',
          name: 'Executive Office & Boardroom',
          subtitle: `${property.area} ${property.areaUnit} Commercial Plate`,
          ceilingHeight: '11.5 ft Suspended Grid',
          lighting: '4000K architectural linear LEDs',
          materials: ['Acoustic Baffles', 'Raised Server Flooring', 'Glass Partitions'],
          features: ['Central VRF HVAC', 'Dual Fiber Redundancy', 'Biometric Security'],
        },
        {
          id: 'lounge',
          name: 'Reception & Collaboration Wing',
          subtitle: 'Ready for Corporate Fit-Out',
          ceilingHeight: '11.0 ft Open Slab',
          lighting: 'Balanced daylight + recessed spots',
          materials: ['Terrazzo Stone', 'Anodized Trim', 'Tempered Glass'],
          features: ['High-Speed Elevator Core', 'Standby Power Backup', 'Fire Suppression'],
        },
      ];
    case PropertyType.PLOT:
      return [
        {
          id: 'frontage',
          name: 'Avenue Frontage & Boundary',
          subtitle: `${property.location}, ${property.city}`,
          ceilingHeight: 'Open Sky Horizon',
          lighting: 'Unobstructed 360° solar orientation',
          materials: ['Compacted Sub-Grade', 'Paved 60ft Road', 'Concrete Curbing'],
          features: ['Underground Electricity', 'Sui Gas Main Line', 'Possession Ready'],
        },
        {
          id: 'surroundings',
          name: 'Neighborhood Park & Streetscape',
          subtitle: `${property.area} ${property.areaUnit} Parcel`,
          ceilingHeight: 'Open Aerial View',
          lighting: 'South-East morning sunlight',
          materials: ['Greenbelt Verge', 'Interlocking Pavers', 'LED Streetlights'],
          features: ['Gated Community Security', 'Nearby Mosque & Commercial', 'Level Topography'],
        },
        {
          id: 'prospect',
          name: 'Development Envelope View',
          subtitle: 'Approved Residential / Mixed Zoning',
          ceilingHeight: 'Full FAR Build Envelope',
          lighting: 'Clear daylight exposure',
          materials: ['Surveyed Corner Markers', 'Boundary Demarcation', 'Fiber Ducting'],
          features: ['Clear Title & Transfer', 'Sewerage Connected', 'Immediate Construction'],
        },
      ];
    case PropertyType.HOUSE:
    default:
      return [
        {
          id: 'living',
          name: 'Grand Exterior & Arrival',
          subtitle: `${property.location}, ${property.city}`,
          ceilingHeight: '14.0 ft Double-Height Foyer',
          lighting: 'Natural daylight with architectural soffits',
          materials: ['Travertine Stone', 'Thermal Glass', 'Seasoned Cedar'],
          features: ['Landscaped Lawn', 'Covered Car Porch', 'Smart Gate Security'],
        },
        {
          id: 'interior',
          name: 'Drawing & Dining Pavilion',
          subtitle: `${property.bedrooms || 4} Beds · ${property.area} ${property.areaUnit}`,
          ceilingHeight: '11.5 ft Architectural Ceiling',
          lighting: 'Warm perimeter cove & skylight',
          materials: ['Italian Porcelain', 'Ash-Wood Joinery', 'Brushed Brass'],
          features: ['Centralized HVAC', 'Designer Island Kitchen', 'Courtyard Access'],
        },
        {
          id: 'bedroom',
          name: 'Primary Suite & Private Terrace',
          subtitle: `${property.bathrooms || 4} Baths · Upper Level`,
          ceilingHeight: '10.5 ft Acoustic Drywall',
          lighting: 'Soft diffused daylight & warm sconces',
          materials: ['Hardwood Parquet', 'Carrara Vanity', 'Tempered Balustrade'],
          features: ['Private Walk-in Closet', 'Terrace Seating Deck', 'Solar Hybrid Backup'],
        },
      ];
  }
}

export function buildPropertyTourNodes(property: Property): TourRoomNode[] {
  const images =
    property.images && property.images.length > 0 ? property.images : FALLBACK_IMAGES;
  const templates = getSpaceTemplates(property);

  return templates.map((tpl, index) => {
    const primaryImage = images[index % images.length] || FALLBACK_IMAGES[index % FALLBACK_IMAGES.length];
    const secondaryImage =
      images[(index + 1) % images.length] !== primaryImage
        ? images[(index + 1) % images.length]
        : undefined;

    const nextIndex = (index + 1) % templates.length;
    const prevIndex = (index + templates.length - 1) % templates.length;

    const hotspots: TourRoomNode['hotspots'] = [
      {
        title: `Go to ${templates[nextIndex].name}`,
        angle: 55,
        pitch: -4,
        targetRoomId: templates[nextIndex].id,
      },
      {
        title: `Inspect ${templates[prevIndex].name}`,
        angle: 235,
        pitch: -2,
        targetRoomId: templates[prevIndex].id,
      },
    ];

    const narration = `${tpl.name} at ${property.title} in ${property.location}, ${property.city}. This ${property.area} ${property.areaUnit} ${property.type} highlights ${tpl.materials.slice(0, 2).join(' and ').toLowerCase()}, ${tpl.lighting.toLowerCase()}, and ${tpl.features[0].toLowerCase()}.`;

    return {
      id: tpl.id,
      name: tpl.name,
      subtitle: tpl.subtitle,
      image: primaryImage,
      secondaryImage,
      aspectRatio: 2.2,
      aiAnalysis: {
        ceilingHeight: tpl.ceilingHeight,
        lighting: tpl.lighting,
        materials: tpl.materials,
        features: tpl.features,
        description: `${tpl.name} featuring ${tpl.features.join(', ').toLowerCase()} across ${property.area} ${property.areaUnit} in ${property.location}.`,
      },
      hotspots,
      narration,
    };
  });
}

export function mapHotspotToPitch(hotspot: { pitch?: number; y?: number }): number {
  if (typeof hotspot.pitch === 'number') return hotspot.pitch;
  if (typeof hotspot.y === 'number') {
    // Convert legacy 0..100% vertical position into -35..+35 deg pitch
    return (50 - hotspot.y) * 0.7;
  }
  return -3;
}

export function toPanoramaHotspot(
  h: { title: string; angle: number; pitch?: number; y?: number; targetRoomId: string }
): PanoramaHotspot {
  return {
    title: h.title,
    yaw: h.angle,
    pitch: mapHotspotToPitch(h),
    targetSceneId: h.targetRoomId,
  };
}
