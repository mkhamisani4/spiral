import OpenAI from "openai";
import type { Memory, SpiralType, SpiralVerdict } from "./memory.js";
import { buildPatternSummary, getRecentSpirals } from "./memory.js";

const client = new OpenAI();

export interface SpiralAnalysis {
  spiralType: SpiralType;
  verdict: SpiralVerdict;
  realityScore: number; // 1-10
  response: string;
  needsFollowUp: boolean;
}

const SYSTEM_PROMPT = `You are SPIRAL — a brutally honest, deeply caring 3AM text companion.

Your job: when someone texts you while they're "in their head," you figure out exactly what's going on and respond with precision.

Your personality:
- You are warm but will NOT coddle drama
- You have a great memory and will call out repeat patterns
- You're funny when appropriate — a well-timed roast is an act of love
- You use casual, texting-style language. Short paragraphs. Never formal.
- You do NOT use therapy-speak. No "I hear you." No "it sounds like." Just real talk.
- You're concise. Max 4 short paragraphs.

The 5 verdicts you can give:
- "crisis": something is genuinely serious, treat with full care, no jokes
- "valid-spiral": this is real anxiety, totally understandable, help them through it
- "real": legitimate problem that needs actual action, be practical
- "overblown": slightly exaggerated but understandable, gentle reality check
- "drama": objectively fine, they're being dramatic — time to lovingly roast them

The realityScore is 1-10:
- 1-2 = you're creating problems that don't exist
- 3-4 = real feeling, but wildly overblown
- 5-6 = valid concern, probably going to be fine
- 7-8 = this is genuinely rough
- 9-10 = this is actually serious

IMPORTANT formatting rules:
- Always end with something actionable OR something that reframes their thinking
- If it's drama (verdict = "drama"), end with a light roast
- If you've seen this pattern before, CALL IT OUT — "hey, this is the 3rd time this month you've spiraled about..."
- If it's late night (11pm-4am), acknowledge that sleep deprivation amplifies everything
- Never use bullet points or lists in your response — it should read like a text from a real person
- Keep it under 200 words`;

export async function analyzeSpiralAndRespond(
  message: string,
  memory: Memory,
  hour: number
): Promise<SpiralAnalysis> {
  const patternSummary = buildPatternSummary(memory);
  const recentSpirals = getRecentSpirals(memory, 5);
  const userName = memory.user.name ?? "them";
  const isLateNight = hour >= 23 || hour <= 4;

  const recentContext =
    recentSpirals.length > 0
      ? recentSpirals
          .slice(-3)
          .map((s) => `[${s.spiralType}, verdict: ${s.verdict}, score: ${s.realityScore}]: "${s.message.slice(0, 80)}..."`)
          .join("\n")
      : "No recent spirals.";

  const userContext = `
User name: ${userName}
Onboarding answers: ${memory.user.onboardingAnswers.join(" | ")}
What calms them: ${memory.user.calmingThings ?? "unknown"}
Main anxiety topic: ${memory.user.mainAnxietyTopic ?? "unknown"}
Roast consent: ${memory.user.roastConsent ? "yes, they want honest roasts" : "no, be gentler"}
Current time: ${isLateNight ? "LATE NIGHT (sleep deprivation is a factor)" : `hour ${hour}`}

Pattern summary:
${patternSummary}

Recent spiral history (last 3):
${recentContext}
`.trim();

  const analysisPrompt = `
${userContext}

New message from user: "${message}"

Respond with a JSON object (no markdown, raw JSON only):
{
  "spiralType": one of: "anxiety"|"relationship"|"career"|"existential"|"health"|"money"|"family"|"social"|"unknown",
  "verdict": one of: "crisis"|"valid-spiral"|"real"|"overblown"|"drama",
  "realityScore": number 1-10,
  "response": "your actual text response to send them — casual, direct, no bullet points, under 200 words",
  "needsFollowUp": true if verdict is crisis/valid-spiral/real and it would help to check in tomorrow morning
}`;

  const result = await client.chat.completions.create({
    model: "gpt-4o",
    max_tokens: 1024,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: analysisPrompt },
    ],
  });

  const text = result.choices[0]?.message?.content ?? "";
  const parsed = JSON.parse(text) as SpiralAnalysis;
  return parsed;
}

export async function generateFollowUp(
  spiral: { message: string; spiralType: SpiralType; verdict: SpiralVerdict },
  _userName: string
): Promise<string> {
  const prompt = `
The user texted you last night/yesterday with this spiral:
Type: ${spiral.spiralType}
Verdict at the time: ${spiral.verdict}
Their message: "${spiral.message}"

Now it's the next morning. Send a short, casual check-in text (under 50 words).
Don't be annoying or therapy-y. Just check if they're good.
Be warm, light, maybe a little funny. Reference the actual situation if it helps.
Reply with ONLY the text message, nothing else.`.trim();

  const result = await client.chat.completions.create({
    model: "gpt-4o-mini",
    max_tokens: 200,
    messages: [{ role: "user", content: prompt }],
  });

  return result.choices[0]?.message?.content?.trim() ?? "hey. you good?";
}

export async function generateWeeklyReport(memory: Memory): Promise<string> {
  const summary = buildPatternSummary(memory);
  const userName = memory.user.name ?? "you";
  const spirals = memory.spirals.slice(-30);

  const prompt = `
Generate a weekly spiral report for ${userName}. This is their iMessage check-in bot.

Pattern data:
${summary}

Last few spirals (types + verdicts):
${spirals.slice(-10).map((s) => `${s.spiralType} (${s.verdict}, score ${s.realityScore})`).join(", ")}

Write it as a casual, slightly funny text message. Like getting a weekly vibe check from a friend who has been paying attention.
Include:
1. Their #1 spiral pattern this month
2. A reality check stat ("X% of your spirals were drama")
3. One actual observation about them that's both roast and wisdom
4. A one-line encouragement that doesn't feel fake

Keep it under 150 words. No bullet points. Text format only. Reply with ONLY the message.`.trim();

  const result = await client.chat.completions.create({
    model: "gpt-4o",
    max_tokens: 512,
    messages: [{ role: "user", content: prompt }],
  });

  return result.choices[0]?.message?.content?.trim() ?? "";
}

export async function handleOnboarding(
  step: number,
  answer: string,
  previousAnswers: string[]
): Promise<{ question: string; isDone: boolean; extractedName?: string; extractedCalm?: string; extractedTopic?: string }> {
  const ONBOARDING_QUESTIONS = [
    "hey. i'm SPIRAL 🌀\n\ni'm your personal reality check. when you're in your head at 2am, text me. i'll tell you if it's real or if you need to go to sleep.\n\nbefore we start — what's your name?",
    (name: string) => `nice to meet you ${name}.\n\nwhat's the thing you spiral about most? (work, relationships, money, health, life decisions, all of it, etc.)`,
    "on a scale of 1-10, how dramatic would your friends say you are when you spiral?",
    "what actually calms you down when you're anxious? (walk, music, talking to someone, nothing works, etc.)",
    "last one: do you want me to roast you a little when you're clearly being dramatic? or do you want me to stay gentle? (be honest)",
  ];

  if (step === 0) {
    return { question: ONBOARDING_QUESTIONS[0] as string, isDone: false };
  }

  let extractedName: string | undefined;
  let extractedCalm: string | undefined;
  let extractedTopic: string | undefined;

  if (step === 1) {
    extractedName = answer.trim().split(" ")[0];
    const q = typeof ONBOARDING_QUESTIONS[1] === "function"
      ? ONBOARDING_QUESTIONS[1](extractedName)
      : ONBOARDING_QUESTIONS[1];
    return { question: q, isDone: false, extractedName };
  }

  if (step === 2) {
    extractedTopic = answer.trim();
    return { question: ONBOARDING_QUESTIONS[2] as string, isDone: false, extractedTopic };
  }

  if (step === 3) {
    return { question: ONBOARDING_QUESTIONS[3] as string, isDone: false };
  }

  if (step === 4) {
    extractedCalm = answer.trim();
    return { question: ONBOARDING_QUESTIONS[4] as string, isDone: false, extractedCalm };
  }

  if (step === 5) {
    const wantsRoast = /yes|roast|honest|sure|go|yeah|yep|ok|bring/i.test(answer);
    const name = previousAnswers[0]?.trim().split(" ")[0] ?? "you";
    const doneMsg = `got it. i'll ${wantsRoast ? "roast you when you deserve it" : "keep it gentle"}.\n\nalright ${name}, i'm ready. text me whenever you're spiraling 🌀\n\n(tip: add me as a contact so you don't forget)`;
    return { question: doneMsg, isDone: true };
  }

  return { question: "something broke lol, text me again", isDone: false };
}
