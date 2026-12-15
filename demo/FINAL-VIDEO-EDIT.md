# Return Desk: final demo video, edit and timed script

1920x1080, 30 fps. Phone footage is the real Motorola screen recording (Solflare), sped up while loading, trimmed to the script.
Voice: clip 01 keeps Jatin's own voice (AI voice raised slightly to match its loudness). Everything after it is an AI voiceover (Kokoro TTS, voice af_heart), reading the agreed script.

**Final length: 2:30.6.** Clip 05 = `Downloads\5th check 4.mp4` (return challenge, recorded 11:34). The old `5TH VIDEO CLIP5TH.mp4` was a copy of clip 04 and is not used.

Project files (scratchpad): `hf/return-desk-demo/` (HyperFrames), `hf/cut_phone.py` (cuts and speeds), `hf/build.py` (captions and timeline).

---

## Timeline

| Time | Section | On the phone (source clip) | On-screen headline | AI voice says |
|---|---|---|---|---|
| 0:00–0:24.9 | Intro | clip 01 as recorded (opening graphic + webcam) | (built into clip 01) | Jatin's own voice |
| 0:24.9 | **01 Price the loan** | clip 02: scan PB-07 tag | *Scan the power bank* | 0:25.5 "A borrower scans the power bank's tag with their phone camera." |
| 0:29.2 | | clip 02: loading sped 4×, terms appear, freeze on Deposit / Back on return | *CoinGecko sets the deposit*, $42 target ÷ live SKR price = 5,032.39 test SKR · chip **Data provided by CoinGecko** | 0:29.2 "Return Desk asks CoinGecko for the live price of SKR, the Seeker token, and turns the desk's forty-two dollar target into SKR test tokens." |
| 0:39.8 | | clip 02: scroll to market note, freeze on "Data provided by CoinGecko" | *The same tokens come back* | 0:39.8 "The exact same tokens come back on return." |
| 0:43.0 | **02 Choose the duration** | clip 03: tap "Compare 4 h vs 24 h" | *4 hours or a full day?* | 0:43.6 "Four hours, or a full day?" |
| 0:45.4 | | clip 03: comparison loads (3×), worst-case bars | *CoinGecko hourly history*, worst drop over 8 h vs 28 h · chips CoinGecko, Hourly OHLCV | 0:45.4 "Return Desk checks CoinGecko's hourly price history for the worst drop over each loan, including time to return it." |
| 0:52.9 | | clip 03: "Both terms qualify" (held) | *Both clear the $36 minimum*, 4 h $40.66 · 24 h $39.25 | 0:52.9 "Today, both stay above the thirty-six dollar minimum." |
| 0:55.9 | | clip 03: "What if SKR drops?" → tap −10% | *What if SKR drops 10%?* · chip Simulation | 0:56.2 "Now, what if SKR drops ten percent?" |
| 0:58.3 | | clip 03: 4 h cushion $0.59 / 24 h shortfall $0.68 | *4 h clears · 24 h falls short* | 0:58.9 "Four hours still clears." 1:00.6 "A full day falls short." |
| 1:01.9 | | clip 03: "Exactly 5,032.388969 DEMO_SKR at any price" (held) | *The desk offers 4 hours* | 1:02.3 "So the desk offers four hours, and the refund stays the same in tokens." |
| 1:07.6 | **03 Connect and sign** | clip 04: terms → Review check-in | *Try it with an empty wallet* | 1:08.2 "Judges can try this with an empty wallet." |
| 1:10.0 | | clip 04: review message, Sign in wallet | *See exactly what you sign* | 1:10.8 "Return Desk connects through Solana Mobile Wallet Adapter, shows the exact item, amount and expiry, and asks for a practice check-in signature." |
| 1:13.0 | | clip 04: hand-off to Solflare | *Hand-off to the phone wallet* · chip MWA | (same sentence) |
| 1:15.0 | | clip 04: Solflare "Sign message", slide to approve. **Wallet home screen (balance) cut out**, with a "Skipped: wallet home screen" tag | *A message, not a payment* | |
| 1:19.4 | | clip 04: "Check-in verified on this phone" (held) | *Verified on this phone* · chip Signature verified | 1:20.1 "The app verifies it right on the phone." 1:22.4 "It's a message, not a payment, so no tokens move." |
| 1:26.4 | **04 The return problem** | clip 05: "How much goes back?" (held) | *Which amount goes back?* | 1:27.0 "Now the hard part: the return." 1:29.2 "PB-07 comes back, the borrower's phone is dead, and they hand over an old receipt." |
| 1:34.6 | | clip 05: tap "New 4 h estimate", warning "0.009543 DEMO_SKR short" (2×) | *Today's estimate: wrong*, CoinGecko prices a new loan · chip **Data provided by CoinGecko** | 1:35.0 "Today's CoinGecko estimate?" 1:37.1 "That's for a new loan." |
| 1:37.9 | | clip 05: tap "Earlier receipt", "The earlier loan was already refunded" (1.6×) | *Old receipt: wrong loan* | 1:38.4 "The old receipt?" 1:39.8 "A different loan, already refunded." |
| 1:41.4 | | clip 05: tap "Open loan deposit", "Exactly 5,018.691306 DEMO_SKR goes back" (2×) | *Exactly what this loan locked* | 1:42.0 "The desk owes exactly what this loan locked, even during a simulated CoinGecko outage." |
| 1:45.4 | | clip 05: "Simulate a price service outage" ON, "Price service paused" (held) | *Even with CoinGecko paused* · chip Simulated outage | (same sentence) |
| 1:48.4 | **05 Prove the refund** | clip 06: tap Example slip 1 | *Is the old receipt real?* · chip Solana devnet | 1:49.0 "That old receipt is real, and Return Desk checks it live on Solana devnet." |
| 1:53.4 | | clip 06: "Same item, two loans" table | *Same power bank, two loans* | 1:53.8 "Same power bank, two different loans." |
| 1:55.9 | | clip 06: table held | *First refunded, second locked*, 5,000 back · 5,018.69 still in vault | 1:56.2 "Five thousand test tokens went back on the first." 1:59.3 "The second is still locked." |
| 2:00.7 | | clip 06: "Who signed the refund" | *Who signed the refund?* · chip Program-enforced | 2:01.1 "And here's the proof: the worker signed the refund, the borrower didn't, and the vault paid the exact amount back to the original wallet." |
| 2:04.7 | | clip 06: Show return pass, timeline (3×), freeze on "Borrower credited · 5,000 DEMO_SKR · Verified transaction" | *Borrower credited, exactly* | 2:08.7 "That's why a dead phone doesn't matter." |
| 2:11.5 | **06 Save and try it** | clip 07 part 1: Save on this phone | *Save the return pass* | 2:12.1 "Save the pass and check it anytime, even offline." |
| 2:14.5 | | clip 07 part 1: Activity → Saved receipts | *Saved receipts in Activity* | 2:15.4 "CoinGecko prices the next loan." |
| 2:17.3 | | clip 07 part 2: Settings (devnet, signing on, desk worker verified) | *Solana devnet · signing on* | 2:17.7 "Solana keeps the refund exact." |
| 2:19.8 | | clip 07 part 1: Practice tab, "Try PB-07 without a QR" (held) | *Try PB-07 yourself* · chip Install the APK | 2:19.9 "Install the APK and try PB-07 yourself." 2:23.7 "No wallet needed." |
| 2:25.6–2:30.6 | **End card** | (none) | **CoinGecko prices the next loan. Solana keeps the refund exact.** Install the APK → Practice → Try PB-07 without a QR · Data provided by CoinGecko · Solana devnet · Test tokens | (silence) |

Always on screen after the intro: chapter number and name (top left), "Solana devnet · Test tokens" and progress dots (footer), "Real screen recording · sped up while loading" (under the phone). On CoinGecko sections there is also a bar: "Market data: CoinGecko · Data provided by CoinGecko".

## What was cut, and why
- Clip 02: first 0.6 s (Desk screen with the old "Refund unconfirmed" row). Loading wait sped 4×.
- Clip 03: first 3.5 s ("Quote expired" banner) and the fine print after 28.5 s.
- Clip 04: Solflare home screen with the real wallet balance (13.5–22.0 s) and the "Backup now" prompt (27.0–28.0 s). A visible "Skipped: wallet home screen" tag marks the cut.
- Clip 05: first frame (black) skipped; the question screen is held while the voice sets up the story.
- Clip 06: the first take (0–26.5 s); the clean second take is used.
- Clip 07: the confused taps inside Saved receipts. Only bottom-tab taps are kept.
