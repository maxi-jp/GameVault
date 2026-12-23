import {
  Brain,
  Building2,
  Car,
  Compass,
  Crosshair,
  Dice5,
  EyeOff,
  Flame,
  Footprints,
  Joystick,
  MousePointerClick,
  Music,
  Puzzle,
  Skull,
  Sword,
  Swords,
  Tag,
  Trophy,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

interface GenreIconRule {
  keywords: string[];
  icon: LucideIcon;
}

const GENRE_ICON_RULES: GenreIconRule[] = [
  { keywords: ['fps', 'tps', 'shooter', 'rail', 'shoot'], icon: Crosshair },
  { keywords: ['jrpg', 'hack', 'slash', 'rpg', 'rol'], icon: Swords },
  { keywords: ['lucha', 'fighting', 'fight', 'beat'], icon: Sword },
  { keywords: ['aventura gráfica', 'point & click', 'point and click', 'graphic'], icon: MousePointerClick },
  { keywords: ['plataforma', 'platform', 'scroll', 'side-scroller'], icon: Footprints },
  { keywords: ['infiltración', 'infiltracion', 'stealth'], icon: EyeOff },
  { keywords: ['construcción', 'construccion', 'construction', 'management', 'city'], icon: Building2 },
  { keywords: ['conducción', 'conduccion', 'racing', 'rally', 'driving', 'carreras'], icon: Car },
  { keywords: ['estrategia', 'strategy', 'rts', 'tbs', 'tactic'], icon: Brain },
  { keywords: ['musical', 'music', 'rhythm', 'ritmo'], icon: Music },
  { keywords: ['puzzle', 'puzle'], icon: Puzzle },
  { keywords: ['deporte', 'sport'], icon: Trophy },
  { keywords: ['minijuego', 'minigame', 'party'], icon: Dice5 },
  { keywords: ['terror', 'horror', 'survival'], icon: Skull },
  { keywords: ['arcade'], icon: Joystick },
  { keywords: ['simulación', 'simulacion', 'simulation', 'sim'], icon: Wrench },
  { keywords: ['aventura', 'adventure'], icon: Compass },
  { keywords: ['acción', 'accion', 'action'], icon: Flame },
];

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

export function getGenreIcon(
  ...candidates: Array<string | null | undefined>
): LucideIcon {
  const haystack = candidates
    .filter((c): c is string => Boolean(c && c.trim()))
    .map(normalize)
    .join(' ');

  if (!haystack) return Tag;

  for (const rule of GENRE_ICON_RULES) {
    if (rule.keywords.some((kw) => haystack.includes(kw))) {
      return rule.icon;
    }
  }

  return Tag;
}
