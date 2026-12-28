import {
  Book,
  BoxingGlove,
  Brain,
  Building2,
  Cap,
  Car,
  CarFront,
  Castle,
  Cat,
  ChessPawn,
  CircleBounce,
  CircleQuestionMark,
  Compass,
  Crosshair,
  Dice5,
  Drama,
  EyeOff,
  FishingRod,
  Flame,
  Football,
  Footprints,
  GraduationCap,
  Helicopter,
  Joystick,
  LandPlot,
  Map,
  MapPinSearch,
  MoundShovel,
  MousePointerClick,
  Music,
  PaintGun,
  Palette,
  Panda,
  PersonEllipse,
  PersonWalking,
  PersonWalkingStick,
  Plane,
  PlayingCards,
  Puzzle,
  RectangleGoggles,
  Rocket,
  ScanBox,
  Skull,
  Swords,
  Tag,
  TentTree,
  TicTacToe,
  TowerControl,
  Tractor,
  Triangle,
  TriangleExclamationPoint,
  UserRoundGroup,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

interface GenreIconRule {
  keywords: string[];
  icon: LucideIcon;
}

/**
 * Ordered from most specific to most general so narrower sub-genres
 * (e.g. survival horror, combat flight simulator, extreme sports)
 * always match before broader words (e.g. survival, simulation, sports).
 */
const GENRE_ICON_RULES: GenreIconRule[] = [
  // Specific multi-word / compound genres first
  { keywords: ['survival horror', 'survival-horror', 'terror', 'horror'], icon: Skull },
  { keywords: ['combat flight simulator', 'combat flight'], icon: Helicopter },
  { keywords: ['arcade flight'], icon: Plane },
  { keywords: ['walking simulator'], icon: PersonWalkingStick },
  { keywords: ['farm simulation'], icon: Tractor },
  { keywords: ['simulación social', 'simulacion social', 'social sim'], icon: Panda },
  { keywords: ['simulador de vida', 'life sim'], icon: UserRoundGroup },
  { keywords: ['construcción', 'construccion', 'construction', 'management', 'city'], icon: Building2 },
  { keywords: ['conducción', 'conduccion', 'racing', 'rally', 'driving', 'carreras'], icon: Car },
  { keywords: ['vehicular combat'], icon: CarFront },
  { keywords: ['combate espacial', 'space combat'], icon: Rocket },
  { keywords: ['aventura gráfica', 'aventura grafica', 'point & click', 'point and click', 'graphic'], icon: MousePointerClick },
  { keywords: ['drama interactivo', 'interactive drama'], icon: Drama },
  { keywords: ['novela visual', 'visual novel'], icon: Book },
  { keywords: ['dungeon crawler'], icon: Swords },
  { keywords: ['run and gun'], icon: PaintGun },
  { keywords: ['tower defense'], icon: TowerControl },
  { keywords: ['extreme sports'], icon: TriangleExclamationPoint },
  { keywords: ['gestión deportiva', 'gestion deportiva', 'sports management'], icon: Cap },
  { keywords: ['cinematic platform', 'plataformas con puzzles', 'platform-adventure', 'platform adventure', 'action platformer', 'acción y plataformas', 'accion y plataformas'], icon: Footprints },
  { keywords: ['fitness game', 'fitness'], icon: PersonWalking },
  { keywords: ['god game'], icon: Triangle },
  { keywords: ['art game'], icon: Palette },
  { keywords: ['virtual pet'], icon: Cat },
  { keywords: ['realidad aumentada', 'augmented reality'], icon: ScanBox },
  { keywords: ['realidad virtual', 'virtual reality'], icon: RectangleGoggles },
  { keywords: ['estrategia en tiempo real', 'real-time strategy', 'rts'], icon: PersonEllipse },
  { keywords: ['beat \'em up', 'beat em up', 'peleas 1vs1', 'lucha', 'fighting', 'fight'], icon: BoxingGlove },

  // Shooters, RPGs & platformers
  { keywords: ['fps', 'tps', 'shooter', 'rail', 'shoot'], icon: Crosshair },
  { keywords: ['jrpg', 'hack', 'slash', 'rpg', 'rol'], icon: Swords },
  { keywords: ['plataforma', 'platform', 'scroll', 'side-scroller'], icon: Castle },
  { keywords: ['metroidvania'], icon: Map },

  // Single-word genres
  { keywords: ['cartas', 'playing card', 'card game'], icon: PlayingCards },
  { keywords: ['educativo', 'educational'], icon: GraduationCap },
  { keywords: ['exploración', 'exploracion', 'exploration'], icon: MapPinSearch },
  { keywords: ['golf'], icon: LandPlot },
  { keywords: ['deportivo', 'deporte', 'sport'], icon: Football },
  { keywords: ['lógica', 'logica', 'logic'], icon: ChessPawn },
  { keywords: ['pesca', 'fishing'], icon: FishingRod },
  { keywords: ['pinball'], icon: CircleBounce },
  { keywords: ['sandbox'], icon: MoundShovel },
  { keywords: ['supervivencia', 'survival'], icon: TentTree },
  { keywords: ['tablero', 'board game'], icon: TicTacToe },
  { keywords: ['trivia'], icon: CircleQuestionMark },
  { keywords: ['infiltración', 'infiltracion', 'stealth'], icon: EyeOff },
  { keywords: ['estrategia', 'strategy', 'tbs', 'tactic'], icon: Brain },
  { keywords: ['musical', 'music', 'rhythm', 'ritmo'], icon: Music },
  { keywords: ['puzzle', 'puzle'], icon: Puzzle },
  { keywords: ['minijuego', 'minigame', 'party'], icon: Dice5 },
  { keywords: ['arcade'], icon: Joystick },
  { keywords: ['simulación', 'simulacion', 'simulation', 'sim'], icon: Wrench },
  { keywords: ['aventura', 'adventure'], icon: Compass },
  { keywords: ['acción', 'accion', 'action'], icon: Flame },
];

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

function matchesKeyword(haystack: string, kw: string): boolean {
  // Use word boundaries for short acronyms so e.g. "rts" does not match "Sports"
  if (kw.length <= 3 && /^[a-z]+$/.test(kw)) {
    return new RegExp(`\\b${kw}\\b`).test(haystack);
  }
  return haystack.includes(kw);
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
    if (rule.keywords.some((kw) => matchesKeyword(haystack, kw))) {
      return rule.icon;
    }
  }

  return Tag;
}
