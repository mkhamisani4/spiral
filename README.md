# 🌀 SPIRAL

> *Text it when you're in your head. It tells you if it's real — or if you need to go to sleep.*

SPIRAL is a personal iMessage agent that lives in your phone as a contact. When you're spiraling at 2AM, you text it. It reads your message, figures out if your concern is legitimate or if you're being dramatic, and responds with the kind of honesty your friends are too polite to give you. Over time, it learns your patterns.

---

## What it does

- **Reality-checks your spirals** — rates your concern 1-10, tells you if it's valid or overdramatic
- **Remembers your patterns** — "this is your 4th anxiety spiral about work this month"
- **Morning follow-ups** — checks in the next day on anything that was actually serious
- **Weekly reports** — every Sunday at 10am, a rundown of your spiral trends
- **Commands**: `/stats`, `/report`, `/help`

## The 5 verdicts

| Verdict | What it means |
|---|---|
| `crisis` | Actually serious. Full care mode, no jokes. |
| `valid-spiral` | Real anxiety, understandable, helped through it. |
| `real` | Legitimate problem. Practical advice. |
| `overblown` | Real feeling, but way out of proportion. Gentle reality check. |
| `drama` | Objectively fine. Lovingly roasted. |

---

## Setup

### Requirements
- macOS
- [Bun](https://bun.sh) installed
- Full Disk Access granted to Terminal/your IDE (System Settings → Privacy & Security → Full Disk Access)
- An Anthropic API key ([console.anthropic.com](https://console.anthropic.com))

### Install

```bash
cd spiral
cp .env.example .env
# fill in your ANTHROPIC_API_KEY and MY_PHONE_NUMBER in .env

bun install
bun start
```

### Add yourself as a contact

Save SPIRAL's number (your own Mac's iMessage address) in your phone as **"SPIRAL 🌀"** so you always know where to text when things get bad.

---

## Example conversation

```
You:     i think my coworker hates me, she didn't respond to my slack for 3 hours

SPIRAL:  she probably has a life lol. 3 hours isn't a thing.

         also you've spiraled about work relationships 3 times this month — 
         all three times the person was just... busy.

         go drink some water.

         — reality score: 2/10


You:     ok but what if she's building a case against me to hr

SPIRAL:  why would she be doing that

You:     idk she just seemed weird at standup

SPIRAL:  "seemed weird at standup" is not evidence of an HR campaign against you.
         you're tired. this is what exhaustion does to your brain.

         — reality score: 1/10
```

---

## Architecture

```
src/
  index.ts      — iMessage watcher, message routing, command handling
  claude.ts     — Claude API calls (analysis, follow-ups, weekly reports, onboarding)
  memory.ts     — JSON persistence, pattern analysis, spiral history
  scheduler.ts  — Morning follow-ups + Sunday weekly reports
data/
  memory.json   — auto-created, stores everything
```

One sentence for your TikTok caption: *"I built an AI that texts me back at 3am and tells me if I'm actually in crisis or if I need to go to sleep"*

---

## Privacy

Everything stays local. `data/memory.json` lives on your Mac. Nothing is sent anywhere except to the Anthropic API (your messages, processed and discarded — not stored by default).
