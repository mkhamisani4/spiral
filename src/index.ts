import "dotenv/config";
import { IMessageSDK } from "@photon-ai/imessage-kit";
import {
  loadMemory,
  saveMemory,
  addSpiral,
  getRelatedSpirals,
} from "./memory.js";
import {
  analyzeSpiralAndRespond,
  handleOnboarding,
} from "./claude.js";
import { startScheduler } from "./scheduler.js";

// ─── Config ───────────────────────────────────────────────────────────────────
const MY_PHONE = process.env.MY_PHONE_NUMBER;
if (!MY_PHONE) {
  console.error("❌  Set MY_PHONE_NUMBER in .env (your iMessage phone number or email)");
  process.exit(1);
}

if (!process.env.OPENAI_API_KEY) {
  console.error("❌  Set OPENAI_API_KEY in .env");
  process.exit(1);
}

// ─── Special commands ────────────────────────────────────────────────────────
const COMMANDS: Record<string, (memory: ReturnType<typeof loadMemory>) => string> = {
  "/stats": (mem) => {
    if (mem.spirals.length === 0) return "no spirals yet. you're doing great or you haven't found me yet 😌";
    const dramaCount = mem.spirals.filter((s) => s.verdict === "drama").length;
    const crisisCount = mem.spirals.filter((s) => s.verdict === "crisis").length;
    const avgScore = (mem.spirals.reduce((a, b) => a + b.realityScore, 0) / mem.spirals.length).toFixed(1);
    return `📊 your spiral stats:\n\ntotal spirals: ${mem.spirals.length}\ndrama moments: ${dramaCount}\nactual crises: ${crisisCount}\navg reality score: ${avgScore}/10\n\n${dramaCount > mem.spirals.length / 2 ? "bestie you spiral a lot for no reason 💀" : "honestly? you're pretty grounded."}`;
  },
  "/report": (mem) => {
    if (mem.spirals.length < 3) return "not enough data yet. keep spiraling and i'll build your profile 😭";
    const types = mem.spirals.reduce((acc, s) => {
      acc[s.spiralType] = (acc[s.spiralType] ?? 0) + 1;
      return acc;
    }, {} as Record<string, number>);
    const sorted = Object.entries(types).sort((a, b) => b[1] - a[1]);
    const top = sorted[0];
    return `your #1 spiral topic is: ${top[0]} (${top[1]}x)\n\n${sorted.map(([k, v]) => `${k}: ${v}`).join("\n")}`;
  },
  "/reset": () => "to fully reset, delete the data/memory.json file and restart me.",
  "/help": () =>
    "commands:\n/stats — your spiral stats\n/report — breakdown by topic\n/help — this\n\nor just... text me what's in your head.",
};

// ─── Main message handler ────────────────────────────────────────────────────
async function handleMessage(sender: string, text: string): Promise<string> {
  const trimmed = text.trim();
  const memory = loadMemory(sender);
  memory.user.phoneNumber = sender;

  // Special commands
  const cmd = trimmed.toLowerCase();
  if (cmd in COMMANDS) {
    saveMemory(memory);
    return COMMANDS[cmd](memory);
  }

  // ── Onboarding ─────────────────────────────────────────────────────────────
  if (!memory.user.onboarded) {
    const step = memory.user.onboardingStep;

    if (step === 0) {
      // First ever message — kick off onboarding
      memory.user.onboardingStep = 1;
      saveMemory(memory);
      const { question } = await handleOnboarding(0, "", []);
      return question;
    }

    // They're answering an onboarding question
    memory.user.onboardingAnswers.push(trimmed);
    const { question, isDone, extractedName, extractedCalm, extractedTopic } =
      await handleOnboarding(step, trimmed, memory.user.onboardingAnswers);

    if (extractedName) memory.user.name = extractedName;
    if (extractedCalm) memory.user.calmingThings = extractedCalm;
    if (extractedTopic) memory.user.mainAnxietyTopic = extractedTopic;

    if (isDone) {
      // last answer = roast consent
      memory.user.roastConsent = /yes|roast|honest|sure|go|yeah|yep|ok|bring/i.test(trimmed);
      memory.user.onboarded = true;
      memory.user.onboardingStep = 6;
    } else {
      memory.user.onboardingStep = step + 1;
    }

    saveMemory(memory);
    return question;
  }

  // ── Main spiral analysis ───────────────────────────────────────────────────
  const now = new Date();
  const hour = now.getHours();

  let analysis;
  try {
    analysis = await analyzeSpiralAndRespond(trimmed, memory, hour);
  } catch (err) {
    console.error("[spiral] Claude error:", err);
    return "my brain glitched. try again in a sec 😵";
  }

  // Warn about repeat patterns
  const related = getRelatedSpirals(memory, analysis.spiralType);
  let prefix = "";
  if (related.length >= 3 && memory.user.roastConsent) {
    prefix = `(this is spiral #${related.length + 1} about ${analysis.spiralType} in the last 30 days btw)\n\n`;
  }

  // Save to memory
  addSpiral(memory, {
    timestamp: now.toISOString(),
    dayOfWeek: now.getDay(),
    hour,
    message: trimmed,
    spiralType: analysis.spiralType,
    verdict: analysis.verdict,
    realityScore: analysis.realityScore,
    response: analysis.response,
    followedUp: analysis.needsFollowUp,
    followUpSent: false,
  });

  saveMemory(memory);

  // Reality score footer (only if not crisis)
  const scoreFooter =
    analysis.verdict !== "crisis"
      ? `\n\n— reality score: ${analysis.realityScore}/10`
      : "";

  return `${prefix}${analysis.response}${scoreFooter}`;
}

// ─── Boot ────────────────────────────────────────────────────────────────────
async function main() {
  const sdk = new IMessageSDK({ watcher: { excludeOwnMessages: false } });
  console.log("🌀 SPIRAL is running. Watching for messages...");

  startScheduler(sdk, MY_PHONE!);

  await sdk.startWatching({
    onDirectMessage: async (msg) => {
      console.log(`[debug] msg received — isFromMe:${msg.isFromMe} sender:${msg.sender} text:"${msg.text?.slice(0, 40)}"`);

      const sender = msg.sender;
      const text = msg.text?.trim();
      if (!text) return;

      console.log(`[${new Date().toLocaleTimeString()}] message from ${sender}: "${text.slice(0, 60)}"`);

      try {
        const reply = await handleMessage(sender, text);
        await sdk.send(sender, reply);
        console.log(`[${new Date().toLocaleTimeString()}] replied.`);
      } catch (err) {
        console.error("[index] Handler failed:", err);
        await sdk.send(sender, "something broke on my end. try again 😬").catch(() => {});
      }
    },
  });

  // Graceful shutdown
  const shutdown = async () => {
    console.log("\n🌀 SPIRAL shutting down...");
    await sdk.stopWatching();
    await sdk.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
