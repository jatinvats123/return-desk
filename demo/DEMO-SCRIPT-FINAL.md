# Return Desk: final demo script (clips 02–07), with a device on every step

**Total 2:53.** Clip 01 (the "Hi, I'm Jatin" intro, about 25 s) is already done.

**Device labels used on every step**
- 📱 **REAL PHONE**: your Motorola phone, with the APK `return-desk-wallet-fix-arm64.apk` and Solflare. **This records the whole main video.**
- 💻 **LAPTOP BROWSER**: only shows the PB-07 tag page (`demo/SHOW-ON-LAPTOP.html`). It never records.
- 🖥️ **EMULATOR**: Android emulator on the laptop, with `return-desk-borrower-x86_64.apk` and Fake Wallet. **Keep it CLOSED in the main video.** Open it only if clip 04 fails on the real phone, or for the extended walkthrough.

---

## Before recording

**💻 LAPTOP BROWSER**
1. Open `demo/SHOW-ON-LAPTOP.html` full screen and press **1** to show the PB-07 tag. Brightness max.
2. Stand the **power bank just below the tag**.
3. Open this link and check that `"eligible":true` appears twice:
   `https://return-desk-judge.spotted-worker.workers.dev/v1/compare?deskId=desk1&assetId=PB-07&reference=SKR`
4. Keep 🖥️ **EMULATOR closed** (it slows the laptop and covers the tag).

**📱 REAL PHONE**
1. Open Return Desk once. Desk → **Borrowing? Scan checkout** → tap **Allow camera** → press Back.
2. Turn on Do Not Disturb. Optional: Developer options → **Show taps**.
3. Unlock Solflare with your fingerprint first. Never show your PIN or recovery words.
4. In Return Desk → **Settings** → Wallet → **disconnect** the wallet.
5. Restart the phone. Keep only Return Desk and Solflare open.
6. Quick Settings → **Screen record** (no audio, portrait). Every clip is recorded on this phone.

**Voice:** record it on the 💻 LAPTOP mic later. Say "S-K-R" and "P-B zero seven".

**Order:** record clips 02 → 07 first. Record Plan B's clip R **last**.

---

## 02 · Scan the power bank, CoinGecko sets the deposit
**0:25–0:47 · 22 s · Recording device: 📱 REAL PHONE**

**Start:**
- 💻 LAPTOP BROWSER: the PB-07 tag is on screen, with the power bank below it.
- 📱 REAL PHONE: Return Desk is on the **Desk** tab.

**Do:**
1. 📱 REAL PHONE: start the screen recording. Hold on the Desk screen for 1 s.
2. 📱 REAL PHONE: tap **Borrowing? Scan checkout** (bottom button).
3. 📱 REAL PHONE: point the rear camera at the 💻 laptop screen so the **tag and the power bank are both in frame**, and let it scan.
4. 📱 REAL PHONE: keep **4 hours** selected. Hold for 2 s on **Deposit** and **Back on return**.
5. 📱 REAL PHONE: scroll slowly to the time and **Data provided by CoinGecko**. Hold for 2 s, then stop the recording.

**Say:**
> "A borrower walks up and scans the power bank's tag with their phone. Return Desk asks CoinGecko for the live price of SKR, the Seeker token, on Solana, and turns our forty-two-dollar deposit target into SKR test tokens. Exactly the same tokens come back on return."

**Caption:** `Live CoinGecko price · $42 target ÷ SKR price · Solana devnet test tokens`

**If it goes differently (still on the 📱 REAL PHONE):**
- Tag won't scan: tap **No camera? Use demo tag PB-07** and say "I pick the tag".
- An "Already lent out" notice is normal. Scroll past it.

---

## 03 · CoinGecko history picks the duration, then a price shock
**0:47–1:15 · 28 s · Recording device: 📱 REAL PHONE**

**Start:** 📱 REAL PHONE stays on the same Scan checkout screen. The 💻 laptop isn't needed.

**Do:**
1. 📱 REAL PHONE: start the recording. Tap **What would a new deposit cost?** and wait for **New deposit estimate**.
2. 📱 REAL PHONE: show the 4 h and 24 h bars, the **$36 desk minimum** marker and the decision. Hold for 2 s.
3. 📱 REAL PHONE: scroll to **What if SKR drops?** with **Hypothetical** in frame, and tap **−10%**.
4. 📱 REAL PHONE: hold on both dashed bars and their cushion or shortfall for 2 s.
5. 📱 REAL PHONE: scroll to **Exactly … at any price** and hold for 2 s. Stop the recording.
6. 📱 REAL PHONE: tap **0%** to reset (after stopping).

**Say:**
> "Four hours or a full day? Return Desk checks CoinGecko's hourly price history for the worst drop over each loan, including time to return it. Today both stay above our thirty-six-dollar minimum. But if SKR drops ten percent, four hours still clears, and a full day falls short. So the desk offers four hours, and the refund stays the same in tokens."

**Caption:** `CoinGecko hourly history · worst case over 8 h vs 28 h · $36 desk minimum · Simulation`

**If the screen shows something else:**
- Only 4 h passes today: "Today only four hours stays above our thirty-six-dollar minimum."
- Both pass at −10%: "Even then, both still clear the minimum, and I can see how much room each one has left."
- Both fail at −10%: "Then both fall short, so the desk would pause new loans."
- Expired: 📱 REAL PHONE → tap **Get a fresh comparison** and record again.

---

## 04 · Connect and sign with Mobile Wallet Adapter (one continuous take)
**1:15–1:40 · 25 s · Recording device: 📱 REAL PHONE (🖥️ EMULATOR only as a backup)**

**Start (📱 REAL PHONE):**
1. Tap **Hide 4 h vs 24 h comparison**.
2. Check that 4 hours shows **Within policy**. If not, tap **Refresh**.
3. Scroll down to **Practice check-in · optional**. The wallet must be disconnected.

**Do (📱 REAL PHONE, no cuts inside this clip):**
1. 📱 REAL PHONE: start the recording. Tap **Connect wallet** → choose **Solflare** → approve → back in Return Desk.
2. 📱 REAL PHONE: tap **Review check-in**. Hold for 2 s on the message: PB-07, amount, 4 h, expiry, "No transaction · no token movement · no staff permission".
3. 📱 REAL PHONE: tap **Sign in wallet** → approve in Solflare → back in Return Desk.
4. 📱 REAL PHONE: hold on **Check-in verified on this phone** for 2 s. Stop the recording.

**Say:**
> "Judges can try this with an empty wallet. I connect through Solana Mobile Wallet Adapter, check the item, amount and expiry, and sign a practice check-in. Return Desk verifies the signature right here on the phone. It's a message, not a payment, so no tokens move."

**Caption:** `Mobile Wallet Adapter · Solflare · Message signature · No funds needed`

**If something goes wrong:**
- 📱 REAL PHONE: "The quote expired while your wallet was open" → tap **Get fresh terms** → review again → record again.
- 📱 REAL PHONE: Solflare crashes → restart the phone → try again.
- **It still crashes → BACKUP on the 🖥️ EMULATOR:**
  1. 💻 LAPTOP: open the 🖥️ EMULATOR. Make sure Return Desk (`return-desk-borrower-x86_64.apk`) and Fake Wallet are installed.
  2. 🖥️ EMULATOR: start the emulator's screen recording.
  3. 🖥️ EMULATOR: Desk → **Borrowing? Scan checkout** → **No camera? Use demo tag PB-07**.
  4. 🖥️ EMULATOR: scroll to **Practice check-in · optional** → **Connect wallet** → **Fake Wallet** → Authorize.
  5. 🖥️ EMULATOR: **Review check-in** → **Sign in wallet** → approve in Fake Wallet → **Check-in verified on this phone**.
  6. When editing, add the caption `Android emulator · Fake Wallet` (required).
- 📱 REAL PHONE: the screen goes black inside the wallet → keep the take and add the caption "Wallet approval (screen capture blocked by wallet)".

---

## 05 · The real problem: which amount goes back?
**1:40–2:05 · 25 s · Recording device: 📱 REAL PHONE**

**Start:** 📱 REAL PHONE → **Practice** tab → **PB-07 return challenge**. Wait for **How much goes back?** and all three choices. The 💻 laptop isn't needed.

**Do:**
1. 📱 REAL PHONE: start the recording. Hold on the question for 1 s.
2. 📱 REAL PHONE: tap **New 4 h estimate · …** → it shows something like "47.956055 DEMO_SKR short". Hold for 1.5 s.
3. 📱 REAL PHONE: tap **Earlier receipt · 5,000 DEMO_SKR** → "The earlier loan was already refunded". Hold for 1.5 s.
4. 📱 REAL PHONE: tap **Open loan deposit · …** → "Exactly 5,018.691306 DEMO_SKR goes back".
5. 📱 REAL PHONE: turn on **Simulate a price service outage** → the estimate disappears and the answer stays. Hold for 2 s. Stop the recording.

**Say:**
> "Now the hard part: the return. PB-07 comes back, the borrower's phone is dead, and they hand over an old paper receipt. Today's CoinGecko estimate? Wrong, that's for a new loan. The old receipt? A different loan, already refunded. The desk owes exactly what this loan locked. Even if I simulate a CoinGecko outage, the refund doesn't change."

**Caption:** `Return challenge · live devnet records · simulated price outage`

**If it shows something else (📱 REAL PHONE):**
- "The desk has moved on" → tap **Try the recorded replay** → start the line with "In this recorded example…".
- No estimate → tap **Refresh new loan estimate**.

---

## 06 · Same power bank, two loans, and the proof
**2:05–2:33 · 28 s · Recording device: 📱 REAL PHONE**

**Start:** 📱 REAL PHONE → **Practice** tab → **Try PB-07 without a QR**. The 💻 laptop isn't needed.

**Do:**
1. 📱 REAL PHONE: start the recording. Tap **Example slip 1** → wait for **Checked live on Solana devnet**.
2. 📱 REAL PHONE: hold for 2 s on **This receipt** ("Earlier loan refunded · 5,000 DEMO_SKR") next to **PB-07 now** ("Different loan still open, overdue · 5,018.691306").
3. 📱 REAL PHONE: scroll to **Same item, two loans** and show both loan IDs. Hold for 1.5 s.
4. 📱 REAL PHONE: scroll to **Who signed the refund**. Hold for 1.5 s.
5. 📱 REAL PHONE: tap **Show return pass** → scroll the timeline: **Deposit locked → Refunded to borrower → Borrower credited**. Hold for 2 s. Stop the recording.

**Say:**
> "That receipt is real, and Return Desk checks it live on Solana devnet. Same power bank, two different loans. Five thousand test tokens went back on the first one. The second is still locked. Here's the proof: the worker signed the refund, the borrower didn't, and the vault paid the exact amount to the original wallet. That's why a dead phone doesn't matter."

**Caption:** `Verified on Solana devnet · worker-signed refund · borrower credited`

**If something goes wrong (📱 REAL PHONE):** "Recorded example · live verification unavailable" → tap **Check again**. Only use the proof line once it says Checked live.

---

## 07 · Save the pass and close
**2:33–2:53 · 20 s · Recording device: 📱 REAL PHONE** (four short shots)

**Do:**
1. 📱 REAL PHONE: on the pass, show the QR → tap **Save on this phone** → hold for 1.5 s.
2. 📱 REAL PHONE: **Activity** tab → tap the **Saved receipts** filter → hold for 1.5 s.
3. 📱 REAL PHONE: **Settings** tab → hold for 2 s on **Price quotes: Live · CoinGecko-based** and **Signing: Enabled · devnet only**.
4. 📱 REAL PHONE: **Practice** tab → hold for 3 s on **Try PB-07 without a QR** (the last frame). Stop the recording.

**Say:**
> "Save the pass and check it any time, even offline. Every price here is live CoinGecko data, and every refund is enforced on Solana. CoinGecko prices the next loan. Solana keeps the refund exact. Install the APK and try P-B zero seven yourself, no wallet needed."

**End caption (3 s):** `Return Desk · Data provided by CoinGecko · Solana devnet · Try PB-07 without a QR`

---

# Plan B: if the worker wallet transaction works

Use **R instead of 06** and **07B instead of 07**. Record these **last of all**. Everything here is on the 📱 **REAL PHONE** (the worker wallet is in Solflare on the phone). Keep the 🖥️ EMULATOR closed.

**Before you start:** 📱 REAL PHONE → Return Desk → Settings → **connect the worker wallet** → Desk worker should show **This wallet · verified**. Restart the phone.

## R · The real return
**2:05–2:35 · 30 s · Recording device: 📱 REAL PHONE**

**Start:** 💻 LAPTOP BROWSER shows the PB-07 tag with the power bank below it.

**Do:**
1. 📱 REAL PHONE: start the recording. Desk → **Return an item**.
2. 📱 REAL PHONE: scan the tag on the 💻 laptop screen, with the power bank in frame.
3. 📱 REAL PHONE: tick **The serial on the unit reads PB-07** → **Continue**.
4. 📱 REAL PHONE: check the amount (**5,018.691306 DEMO_SKR**) and the original borrower → **Confirm return and refund** → approve in Solflare.
5. 📱 REAL PHONE: wait for **Refunded** and hold for 2 s. Stop the recording.

**Say:**
> "And now for real. PB-07 comes back to the desk. The worker scans the tag, checks the serial, and confirms. One Solana transaction, signed only by the worker's wallet. The vault refunds exactly five thousand eighteen point six nine test tokens to the original borrower, with no borrower signature, so a dead phone is fine. Today's CoinGecko price never touches this refund."

**Caption:** `Real devnet transaction · worker-signed · simulated festival handoff`

**Rules (📱 REAL PHONE):**
- **Pending · not confirmed** → tap **Check status**. Never press Confirm twice.
- If it fails, don't use R and stick with Plan A.

## 07B · Proof of that refund
**Recording device: 📱 REAL PHONE**

📱 REAL PHONE: Practice → **Try PB-07 without a QR** → **Example slip 2** → **Show return pass** → hold on **Borrower credited** → **Save on this phone** → Settings → Practice (last frame).

**Say:**
> "Here's the receipt for that refund: borrower credited, verified on Solana. Save the pass and check it any time. CoinGecko prices the next loan. Solana keeps the refund exact. Install the APK and try P-B zero seven yourself."

If it shows "Closed as returned · refund not confirmed", wait 30–60 s → tap **Check again**.

---

# Optional extended walkthrough (separate video, not the 3-minute cut)

This only works after Plan B succeeds (PB-07 must be free), and the 🖥️ EMULATOR's Fake Wallet needs devnet SOL plus about 5,000 DEMO_SKR.

- 🖥️ EMULATOR = **borrower**, 📱 REAL PHONE = **worker**.
- 💻 LAPTOP screen: tag page on the left half, emulator on the right half.

1. 🖥️ EMULATOR: Desk → **Borrowing? Scan checkout** → **No camera? Use demo tag PB-07** → connect Fake Wallet → **Show borrowing request** → **Sign request in wallet** → the request QR appears.
2. 📱 REAL PHONE: Desk → **Start checkout** → scan the PB-07 tag on the 💻 laptop → **Scan borrower request** (point at the 🖥️ emulator's QR) → **Get fresh terms and review** → **Approve and create offer** → approve in Solflare → **Offer ready onchain**.
3. 🖥️ EMULATOR: **Check for offer** → review **Onchain offer · what your wallet signs** → **Lock deposit and borrow** → approve in Fake Wallet → **Deposit locked**.
4. 📱 REAL PHONE: Desk → **Return an item** → same steps as clip R for this new loan.

Caption every 🖥️ EMULATOR shot with `Android emulator · Fake Wallet`.

---

# Feature coverage checklist

| Feature | Clip | Device |
|---|---|---|
| Camera scan of the item tag | 02, R | 📱 REAL PHONE (scanning the 💻 laptop) |
| Live CoinGecko SKR price → deposit, attribution | 02 | 📱 REAL PHONE |
| 4 h vs 24 h from CoinGecko hourly history | 03 | 📱 REAL PHONE |
| "What if SKR drops?" | 03 | 📱 REAL PHONE |
| Wallet connect (MWA) + practice check-in signing | 04 | 📱 REAL PHONE (backup: 🖥️ EMULATOR) |
| Return challenge + simulated price outage | 05 | 📱 REAL PHONE |
| Receipt check, same item two loans, who signed | 06 | 📱 REAL PHONE |
| Return pass, timeline, save on phone | 06, 07 | 📱 REAL PHONE |
| Activity, Settings (Live · CoinGecko-based) | 07 | 📱 REAL PHONE |
| Staff return + real refund | R | 📱 REAL PHONE |
| Signed borrowing request → offer → lock deposit | Extended | 🖥️ EMULATOR + 📱 REAL PHONE |
| Practice round trip | Not in this APK | Don't show it |

---

# Editing checklist

- Use a 16:9 frame (same as clip 01). Put the phone video in the middle and captions on the sides.
- **Never cut inside the wallet part** (clip 04, clip R). If a wait is long, speed it up 2×.
- Always readable: "Data provided by CoinGecko", "Solana devnet · Test tokens", "Hypothetical", "Check-in verified", "Borrower credited".
- Any 🖥️ EMULATOR footage must carry the caption `Android emulator · Fake Wallet`.
- Total ≤ 3:00. If it runs long, trim the 1.5 s holds in 05 first, then the Activity shot in 07.
- Upload to YouTube (unlisted), test the link signed out, and put it in the README.
- The README APK must be the same `return-desk-wallet-fix-arm64.apk` you recorded on the 📱 REAL PHONE.
