import {
  AlertCircle,
  AlertOctagon,
  AlertTriangle,
  BadgeCheck,
  Cloud,
  Gem,
  MinusCircle,
  PackageCheck,
  Sparkles,
  ThumbsUp,
  type LucideIcon,
} from 'lucide-react';

/**
 * Exact icon mapping by legacy condition ID (1–7) so ES and EN always render
 * the exact same icon regardless of localized label wording.
 */
const CONDITION_ICON_BY_ID: Record<number, LucideIcon> = {
  1: PackageCheck, // Nuevo (precintado) / Brand New (Sealed)
  2: Gem, // Como nuevo / Like New (Mint)
  3: BadgeCheck, // Muy bien / Very Good
  4: ThumbsUp, // Bien / Good
  5: MinusCircle, // Regular / Fair
  6: AlertTriangle, // Mal / Poor
  7: AlertOctagon, // Muy mal / Very Poor
};

const CONDITION_ICON_RULES: Array<{ keywords: string[]; icon: LucideIcon }> = [
  { keywords: ['precintad', 'sealed', 'brand new'], icon: PackageCheck },
  { keywords: ['como nuevo', 'like new', 'mint', 'impecable', 'nuevo', 'new'], icon: Gem },
  { keywords: ['muy bien', 'muy buen', 'very good', 'excellent', 'excelente'], icon: BadgeCheck },
  { keywords: ['bien', 'buen', 'good'], icon: ThumbsUp },
  { keywords: ['regular', 'fair', 'aceptable', 'acceptable', 'decent', 'usado'], icon: MinusCircle },
  { keywords: ['muy mal', 'very poor'], icon: AlertOctagon },
  { keywords: ['mal', 'poor', 'bad', 'damaged', 'roto', 'dañad'], icon: AlertTriangle },
  { keywords: ['incompleto', 'incomplete', 'sin caja', 'sin manual', 'loose'], icon: AlertCircle },
  { keywords: ['digital'], icon: Cloud },
];

export function getConditionIcon(
  conditionId?: number | null,
  label?: string | null
): LucideIcon | null {
  if (conditionId && CONDITION_ICON_BY_ID[conditionId]) {
    return CONDITION_ICON_BY_ID[conditionId];
  }
  if (!label) return null;
  const normalized = label.trim().toLowerCase();
  if (!normalized) return null;

  for (const rule of CONDITION_ICON_RULES) {
    if (rule.keywords.some((kw) => normalized.includes(kw))) {
      return rule.icon;
    }
  }
  return Sparkles;
}
