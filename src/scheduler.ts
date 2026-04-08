/**
 * Lightweight in-process scheduler.
 * Checks every minute for pending follow-ups and weekly reports.
 */
import type { IMessageSDK } from "@photon-ai/imessage-kit";
import { loadMemory, saveMemory, getSpiralsPendingFollowup } from "./memory.js";
import { generateFollowUp, generateWeeklyReport } from "./claude.js";

const TICK_MS = 60_000; // every minute

export function startScheduler(sdk: IMessageSDK, myPhone: string): NodeJS.Timeout {
  return setInterval(async () => {
    const now = new Date();
    const hour = now.getHours();
    const minute = now.getMinutes();

    // Only run follow-ups between 9am and 11am
    if (hour < 9 || hour > 11) return;

    const memory = loadMemory(myPhone);
    if (!memory.user.onboarded) return;

    // Morning follow-ups
    const pending = getSpiralsPendingFollowup(memory);
    for (const spiral of pending) {
      try {
        const msg = await generateFollowUp(
          { message: spiral.message, spiralType: spiral.spiralType, verdict: spiral.verdict },
          memory.user.name ?? "hey"
        );
        await sdk.send(memory.user.phoneNumber, msg);
        spiral.followUpSent = true;
        console.log(`[scheduler] Sent follow-up for spiral ${spiral.id}`);
      } catch (err) {
        console.error("[scheduler] Follow-up failed:", err);
      }
    }

    // Weekly report — send on Sunday at 10am
    const isSunday = now.getDay() === 0;
    const isReportTime = isSunday && hour === 10 && minute < 2;
    const sentThisWeek =
      memory.weeklyReportSentAt &&
      Date.now() - new Date(memory.weeklyReportSentAt).getTime() < 6 * 24 * 60 * 60 * 1000;

    if (isReportTime && !sentThisWeek && memory.spirals.length >= 3) {
      try {
        const report = await generateWeeklyReport(memory);
        await sdk.send(memory.user.phoneNumber, `📊 your weekly spiral report:\n\n${report}`);
        memory.weeklyReportSentAt = new Date().toISOString();
        console.log("[scheduler] Weekly report sent.");
      } catch (err) {
        console.error("[scheduler] Weekly report failed:", err);
      }
    }

    saveMemory(memory);
  }, TICK_MS);
}
