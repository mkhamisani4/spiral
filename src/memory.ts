import { existsSync, readFileSync, writeFileSync, mkdirSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, "..", "data");
const MEMORY_FILE = join(DATA_DIR, "memory.json");

export type SpiralType =
  | "anxiety"
  | "relationship"
  | "career"
  | "existential"
  | "health"
  | "money"
  | "family"
  | "social"
  | "unknown";

export type SpiralVerdict = "real" | "overblown" | "drama" | "valid-spiral" | "crisis";

export interface Spiral {
  id: string;
  timestamp: string; // ISO
  dayOfWeek: number; // 0 = Sunday
  hour: number; // 0-23
  message: string;
  spiralType: SpiralType;
  verdict: SpiralVerdict;
  realityScore: number; // 1-10, how legit the concern is
  response: string;
  followedUp: boolean;
  followUpSent: boolean;
}

export interface UserProfile {
  name: string | null;
  phoneNumber: string;
  onboarded: boolean;
  onboardingStep: number; // 0 = not started, 1-5 = in progress, 6 = done
  onboardingAnswers: string[];
  topTriggers: string[]; // derived from spiral history
  calmingThings: string | null; // what the user said calms them
  mainAnxietyTopic: string | null;
  roastConsent: boolean; // do they want to be roasted when being dramatic
}

export interface Memory {
  user: UserProfile;
  spirals: Spiral[];
  lastSpiralId: string | null;
  totalSpiralCount: number;
  weeklyReportSentAt: string | null;
}

function ensureDataDir() {
  if (!existsSync(DATA_DIR)) {
    mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadMemory(phoneNumber: string): Memory {
  ensureDataDir();
  if (!existsSync(MEMORY_FILE)) {
    return createFreshMemory(phoneNumber);
  }
  const raw = readFileSync(MEMORY_FILE, "utf-8");
  try {
    const parsed = JSON.parse(raw) as Memory;
    // backfill missing fields gracefully
    if (!parsed.user.onboardingAnswers) parsed.user.onboardingAnswers = [];
    if (parsed.user.roastConsent === undefined) parsed.user.roastConsent = true;
    return parsed;
  } catch {
    return createFreshMemory(phoneNumber);
  }
}

export function saveMemory(memory: Memory): void {
  ensureDataDir();
  writeFileSync(MEMORY_FILE, JSON.stringify(memory, null, 2), "utf-8");
}

function createFreshMemory(phoneNumber: string): Memory {
  return {
    user: {
      name: null,
      phoneNumber,
      onboarded: false,
      onboardingStep: 0,
      onboardingAnswers: [],
      topTriggers: [],
      calmingThings: null,
      mainAnxietyTopic: null,
      roastConsent: true,
    },
    spirals: [],
    lastSpiralId: null,
    totalSpiralCount: 0,
    weeklyReportSentAt: null,
  };
}

export function addSpiral(memory: Memory, spiral: Omit<Spiral, "id">): Spiral {
  const id = `spiral_${Date.now()}`;
  const full: Spiral = { ...spiral, id };
  memory.spirals.push(full);
  memory.lastSpiralId = id;
  memory.totalSpiralCount++;
  // keep last 200 spirals only
  if (memory.spirals.length > 200) {
    memory.spirals = memory.spirals.slice(-200);
  }
  return full;
}

export function getRecentSpirals(memory: Memory, count = 10): Spiral[] {
  return memory.spirals.slice(-count);
}

/** Returns spirals about the same topic in the last 30 days */
export function getRelatedSpirals(memory: Memory, spiralType: SpiralType): Spiral[] {
  const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
  return memory.spirals.filter(
    (s) =>
      s.spiralType === spiralType &&
      new Date(s.timestamp).getTime() > thirtyDaysAgo
  );
}

/** Get spirals from the last 24h that need a follow-up */
export function getSpiralsPendingFollowup(memory: Memory): Spiral[] {
  const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
  return memory.spirals.filter(
    (s) =>
      !s.followUpSent &&
      s.verdict !== "drama" &&
      new Date(s.timestamp).getTime() > oneDayAgo &&
      new Date(s.timestamp).getTime() < oneDayAgo + 12 * 60 * 60 * 1000
  );
}

/** Build a human-readable pattern summary for Claude to use */
export function buildPatternSummary(memory: Memory): string {
  const spirals = memory.spirals;
  if (spirals.length === 0) return "No spiral history yet.";

  // day-of-week frequency
  const dayCount: Record<number, number> = {};
  const hourCount: Record<number, number> = {};
  const typeCount: Record<string, number> = {};

  for (const s of spirals) {
    dayCount[s.dayOfWeek] = (dayCount[s.dayOfWeek] ?? 0) + 1;
    hourCount[s.hour] = (hourCount[s.hour] ?? 0) + 1;
    typeCount[s.spiralType] = (typeCount[s.spiralType] ?? 0) + 1;
  }

  const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const topDay = days[Number(Object.entries(dayCount).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0)];
  const topHour = Number(Object.entries(hourCount).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0);
  const topType = Object.entries(typeCount).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "unknown";
  const dramaRatio = spirals.filter((s) => s.verdict === "drama").length / spirals.length;

  const timeLabel = topHour < 6 ? "late night" : topHour < 12 ? "morning" : topHour < 18 ? "afternoon" : "evening";

  return [
    `Total spirals: ${spirals.length}`,
    `Most common type: ${topType}`,
    `Most common day: ${topDay}`,
    `Most common time: ${timeLabel} (around ${topHour}:00)`,
    `Drama ratio: ${Math.round(dramaRatio * 100)}% of spirals were overblown`,
    memory.user.calmingThings ? `User says this calms them: ${memory.user.calmingThings}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
