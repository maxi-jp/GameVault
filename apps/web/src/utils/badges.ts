import React from 'react';

export interface BadgeVisualStyle {
  bg: string;
  text: string;
  border: string;
  dot?: string;
}

/**
 * Official hardware color palette for all 38 platforms in Videojuegos.accdb
 */
const PLATFORM_STYLE_BY_ABBR: Record<string, BadgeVisualStyle> = {
  // Xbox Family -> Official Xbox Greens
  X360: {
    bg: '#107C10',
    text: '#ECFDF5',
    border: '#5DC21E',
    dot: '#84CC16',
  },
  XBOX: {
    bg: '#0E4D12',
    text: '#D9F99D',
    border: '#4ADE80',
    dot: '#65A30D',
  },
  XONE: {
    bg: '#14532D',
    text: '#DCFCE7',
    border: '#22C55E',
    dot: '#4ADE80',
  },
  XS: {
    bg: '#065F46',
    text: '#ECFDF5',
    border: '#10B981',
    dot: '#34D399',
  },

  // Nintendo Handhelds & Consoles -> Official Hardware Colors
  NDS: {
    // Nintendo DS Metallic Silver / Grey
    bg: '#4B5563',
    text: '#F3F4F6',
    border: '#9CA3AF',
    dot: '#D1D5DB',
  },
  '3DS': {
    // Nintendo 3DS Aqua / Crimson Red-White official branding
    bg: '#B91C1C',
    text: '#FEF2F2',
    border: '#F87171',
    dot: '#FCA5A5',
  },
  NGC: {
    // Nintendo GameCube Official Indigo Purple
    bg: '#5B21B6',
    text: '#F5F3FF',
    border: '#A78BFA',
    dot: '#C4B5FD',
  },
  NES: {
    // NES Classic Control Deck Grey + Red
    bg: '#374151',
    text: '#F9FAFB',
    border: '#EF4444',
    dot: '#EF4444',
  },
  SNES: {
    // Super Nintendo Classic Grey + Purple/Lavender
    bg: '#4C1D95',
    text: '#EDE9FE',
    border: '#8B5CF6',
    dot: '#A78BFA',
  },
  N64: {
    // Nintendo 64 Charcoal + Emerald/Gold
    bg: '#1F2937',
    text: '#FEF08A',
    border: '#10B981',
    dot: '#F59E0B',
  },
  WII: {
    // Wii Official White / Sky Blue accent
    bg: '#E0F2FE',
    text: '#0369A1',
    border: '#38BDF8',
    dot: '#0284C7',
  },
  WIIU: {
    // Wii U Official Cerulean Cyan
    bg: '#0284C7',
    text: '#F0F9FF',
    border: '#7DD3FC',
    dot: '#BAE6FD',
  },
  NS: {
    // Nintendo Switch Official Neon Red
    bg: '#E60012',
    text: '#FFFFFF',
    border: '#FCA5A5',
    dot: '#FFFFFF',
  },
  NS2: {
    // Nintendo Switch 2 Deep Crimson / Coral
    bg: '#991B1B',
    text: '#FFF1F2',
    border: '#FB7185',
    dot: '#FDA4AF',
  },
  GB: {
    // Original Game Boy DMG Olive / Grey-Green
    bg: '#3F6212',
    text: '#ECFCCB',
    border: '#84CC16',
    dot: '#A3E635',
  },
  GBC: {
    // Game Boy Color Atomic Purple / Teal
    bg: '#6B21A8',
    text: '#FAF5FF',
    border: '#D8B4FE',
    dot: '#E879F9',
  },
  GBA: {
    // Game Boy Advance Glacier / Indigo
    bg: '#4338CA',
    text: '#EEF2FF',
    border: '#818CF8',
    dot: '#A5B4FC',
  },

  // PlayStation Family -> Official Hardware Colors
  PSP: {
    // PlayStation Portable Piano Black
    bg: '#090A0F',
    text: '#F9FAFB',
    border: '#6B7280',
    dot: '#E5E7EB',
  },
  PSX: {
    // Original PlayStation Classic Light Grey
    bg: '#64748B',
    text: '#F8FAFC',
    border: '#CBD5E1',
    dot: '#E2E8F0',
  },
  PS2: {
    // PlayStation 2 Deep Midnight Royal Blue
    bg: '#1E3A8A',
    text: '#EFF6FF',
    border: '#3B82F6',
    dot: '#60A5FA',
  },
  PS3: {
    // PlayStation 3 Gloss Piano Black + Silver/Red
    bg: '#111827',
    text: '#F3F4F6',
    border: '#4B5563',
    dot: '#9CA3AF',
  },
  PS4: {
    // PlayStation 4 Official Cobalt Blue
    bg: '#003791',
    text: '#EFF6FF',
    border: '#60A5FA',
    dot: '#93C5FD',
  },
  PS5: {
    // PlayStation 5 Two-Tone White & Blue Accent
    bg: '#F8FAFC',
    text: '#0F172A',
    border: '#2563EB',
    dot: '#1D4ED8',
  },
  'PS VITA': {
    // PS Vita Deep Sapphire Blue
    bg: '#1D4ED8',
    text: '#EFF6FF',
    border: '#93C5FD',
    dot: '#BFDBFE',
  },

  // SEGA Family
  SMS: {
    // Master System Black & Red
    bg: '#7F1D1D',
    text: '#FEF2F2',
    border: '#EF4444',
    dot: '#F87171',
  },
  SMD: {
    // Mega Drive Black & Gold
    bg: '#1C1917',
    text: '#FEF3C7',
    border: '#D97706',
    dot: '#F59E0B',
  },
  SS: {
    // Sega Saturn Deep Blue / Charcoal
    bg: '#1E293B',
    text: '#E2E8F0',
    border: '#38BDF8',
    dot: '#38BDF8',
  },
  DC: {
    // Dreamcast Swirl Orange
    bg: '#EA580C',
    text: '#FFF7ED',
    border: '#FDBA74',
    dot: '#FFEDD5',
  },
  GG: {
    // Game Gear Dark Slate
    bg: '#27272A',
    text: '#F4F4F5',
    border: '#71717A',
    dot: '#38BDF8',
  },

  // Atari, Neo Geo, PC, Evercade, Nokia
  PC: {
    bg: '#0F766E',
    text: '#F0FDFA',
    border: '#2DD4BF',
    dot: '#5EEAD4',
  },
  NG: {
    // Neo Geo Black & Gold
    bg: '#422006',
    text: '#FEF08A',
    border: '#EAB308',
    dot: '#FACC15',
  },
  AJ: {
    // Atari Jaguar Black & Red
    bg: '#450A0A',
    text: '#FECACA',
    border: '#DC2626',
    dot: '#EF4444',
  },
  A2600: {
    // Atari 2600 Woodgrain Brown/Amber
    bg: '#78350F',
    text: '#FEF3C7',
    border: '#D97706',
    dot: '#F59E0B',
  },
  A5200: {
    bg: '#713F12',
    text: '#FEF9C3',
    border: '#CA8A04',
    dot: '#EAB308',
  },
  A7800: {
    bg: '#831843',
    text: '#FCE7F3',
    border: '#EC4899',
    dot: '#F472B6',
  },
  'N-GAGE': {
    bg: '#334155',
    text: '#F1F5F9',
    border: '#F97316',
    dot: '#FB923C',
  },
  EC: {
    // Evercade Red & White
    bg: '#BE123C',
    text: '#FFF1F2',
    border: '#FB7185',
    dot: '#FDA4AF',
  },
  ANDROID: {
    // Android Official Green
    bg: '#166534',
    text: '#ECFDF5',
    border: '#3DDC84',
    dot: '#3DDC84',
  },
  AND: {
    // Android Official Green
    bg: '#166534',
    text: '#ECFDF5',
    border: '#3DDC84',
    dot: '#3DDC84',
  },
  MULTI: {
    bg: '#312E81',
    text: '#E0E7FF',
    border: '#6366F1',
    dot: '#818CF8',
  },
};

export function getPlatformBadgeStyle(abbreviation?: string | null): React.CSSProperties {
  if (!abbreviation) {
    return {
      backgroundColor: '#1E293B',
      color: '#CBD5E1',
      borderColor: '#475569',
    };
  }
  const key = abbreviation.trim().toUpperCase();
  const match = PLATFORM_STYLE_BY_ABBR[key];
  if (!match) {
    return {
      backgroundColor: '#1E293B',
      color: '#E2E8F0',
      borderColor: '#475569',
    };
  }
  return {
    backgroundColor: match.bg,
    color: match.text,
    borderColor: match.border,
  };
}

export function getPlatformDotColor(abbreviation?: string | null): string {
  if (!abbreviation) return '#94A3B8';
  const key = abbreviation.trim().toUpperCase();
  return PLATFORM_STYLE_BY_ABBR[key]?.dot ?? '#94A3B8';
}

/**
 * Semantic condition color scheme for the 7 legacy Estado grades:
 * 1: Nuevo (precintado) / Brand New (Sealed) -> Teal/Emerald Sealed highlight
 * 2: Como nuevo / Like New (Mint) -> Vibrant Emerald Green
 * 3: Muy bien / Very Good -> Green
 * 4: Bien / Good -> Yellow / Amber
 * 5: Regular / Fair -> Orange
 * 6: Mal / Poor -> Red
 * 7: Muy mal / Very Poor -> Dark Crimson Red
 */
const CONDITION_STYLE_BY_ID: Record<number, BadgeVisualStyle> = {
  1: {
    // Nuevo (precintado)
    bg: '#064E3B',
    text: '#6EE7B7',
    border: '#10B981',
    dot: '#34D399',
  },
  2: {
    // Como nuevo
    bg: '#065F46',
    text: '#A7F3D0',
    border: '#34D399',
    dot: '#10B981',
  },
  3: {
    // Muy bien
    bg: '#14532D',
    text: '#BBF7D0',
    border: '#22C55E',
    dot: '#4ADE80',
  },
  4: {
    // Bien
    bg: '#713F12',
    text: '#FEF08A',
    border: '#EAB308',
    dot: '#FACC15',
  },
  5: {
    // Regular
    bg: '#7C2D12',
    text: '#FED7AA',
    border: '#F97316',
    dot: '#FB923C',
  },
  6: {
    // Mal
    bg: '#7F1D1D',
    text: '#FECACA',
    border: '#EF4444',
    dot: '#F87171',
  },
  7: {
    // Muy mal
    bg: '#450A0A',
    text: '#FCA5A5',
    border: '#DC2626',
    dot: '#EF4444',
  },
};

export function getConditionBadgeStyle(conditionId?: number | null): React.CSSProperties {
  const match = conditionId ? CONDITION_STYLE_BY_ID[conditionId] : undefined;
  if (!match) {
    return {
      backgroundColor: '#1E293B',
      color: '#94A3B8',
      borderColor: '#334155',
    };
  }
  return {
    backgroundColor: match.bg,
    color: match.text,
    borderColor: match.border,
  };
}

export function getConditionDotColor(conditionId?: number | null): string {
  if (!conditionId) return '#64748B';
  return CONDITION_STYLE_BY_ID[conditionId]?.dot ?? '#64748B';
}

/**
 * National / Regional Flag Gradient Color Schemes for the 9 Mercado values:
 * PAL-ESP, PAL-UK, USA, JP, PAL-FR, PAL-otro, Asia, PAL-IT, PAL-DE
 */
const MARKET_STYLE_BY_CODE: Record<
  string,
  { backgroundImage: string; color: string; borderColor: string; textShadow?: string }
> = {
  'PAL-ESP': {
    // Spanish Flag: Red - Yellow - Red gradient
    backgroundImage:
      'linear-gradient(135deg, #AA151B 0%, #AA151B 26%, #B45309 42%, #D97706 50%, #B45309 58%, #AA151B 74%, #AA151B 100%)',
    color: '#FEF9C3',
    borderColor: '#FACC15',
    textShadow: '0 1px 2px rgba(0,0,0,0.75)',
  },
  'PAL-UK': {
    // UK Union Jack: Royal Navy Blue - White accent - Crimson Red
    backgroundImage:
      'linear-gradient(135deg, #012169 0%, #1E3A8A 42%, #991B1B 75%, #C8102E 100%)',
    color: '#F8FAFC',
    borderColor: '#60A5FA',
    textShadow: '0 1px 2px rgba(0,0,0,0.75)',
  },
  USA: {
    // USA Stars & Stripes: Deep Navy Blue -> Crimson Red
    backgroundImage:
      'linear-gradient(135deg, #1E3A8A 0%, #1D4ED8 45%, #B91C1C 85%, #991B1B 100%)',
    color: '#FFFFFF',
    borderColor: '#93C5FD',
    textShadow: '0 1px 2px rgba(0,0,0,0.75)',
  },
  JP: {
    // Japan Rising Sun: Crisp White/Rose edge with Crimson Sun center
    backgroundImage:
      'radial-gradient(circle at 50% 50%, #DC2626 0%, #991B1B 38%, #F8FAFC 75%, #E2E8F0 100%)',
    color: '#FFFFFF',
    borderColor: '#F87171',
    textShadow: '0 1px 3px rgba(0,0,0,0.9)',
  },
  'PAL-FR': {
    // French Tricolore: Blue - Slate/White - Red
    backgroundImage:
      'linear-gradient(135deg, #002395 0%, #1D4ED8 36%, #475569 50%, #DC2626 70%, #ED2939 100%)',
    color: '#FFFFFF',
    borderColor: '#93C5FD',
    textShadow: '0 1px 2px rgba(0,0,0,0.75)',
  },
  'PAL-IT': {
    // Italian Tricolore: Emerald Green - Neutral - Crimson Red
    backgroundImage:
      'linear-gradient(135deg, #15803D 0%, #16A34A 36%, #475569 50%, #DC2626 72%, #B91C1C 100%)',
    color: '#FFFFFF',
    borderColor: '#4ADE80',
    textShadow: '0 1px 2px rgba(0,0,0,0.75)',
  },
  'PAL-DE': {
    // German Flag: Black - Crimson Red - Gold
    backgroundImage:
      'linear-gradient(135deg, #090A0F 0%, #18181B 32%, #B91C1C 58%, #CA8A04 88%, #EAB308 100%)',
    color: '#FEF08A',
    borderColor: '#FACC15',
    textShadow: '0 1px 2px rgba(0,0,0,0.8)',
  },
  'PAL-OTRO': {
    // European Union Blue & Gold Stars
    backgroundImage:
      'linear-gradient(135deg, #003399 0%, #1E40AF 65%, #CA8A04 100%)',
    color: '#FEF08A',
    borderColor: '#FACC15',
    textShadow: '0 1px 2px rgba(0,0,0,0.75)',
  },
  ASIA: {
    // Asia Region: Imperial Purple & Gold
    backgroundImage:
      'linear-gradient(135deg, #4C1D95 0%, #6D28D9 55%, #B45309 100%)',
    color: '#FEF3C7',
    borderColor: '#C084FC',
    textShadow: '0 1px 2px rgba(0,0,0,0.75)',
  },
};

export function getMarketBadgeStyle(marketCode?: string | null): React.CSSProperties {
  if (!marketCode) {
    return {
      backgroundColor: '#1E293B',
      color: '#CBD5E1',
      borderColor: '#475569',
    };
  }
  const key = marketCode.trim().toUpperCase();
  const match = MARKET_STYLE_BY_CODE[key];
  if (!match) {
    return {
      backgroundColor: '#1E293B',
      color: '#E2E8F0',
      borderColor: '#475569',
    };
  }
  return {
    backgroundImage: match.backgroundImage,
    color: match.color,
    borderColor: match.borderColor,
    textShadow: match.textShadow,
  };
}
