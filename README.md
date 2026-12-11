# 🌴 XFeed Paradise

A Chrome extension that transforms your X/Twitter feed into a paradise of uplifting, enlightening content by filtering out outrage-bait and negativity.

## Features

### Version 1.7.0: Wind-down

Wind-down shifts your X Home timeline to calm posts before bed. It is one mode of the Later secretary: posts held during wind-down are saved for the morning.

- **Off until you turn it on.** In the toolbar popup open **Settings & Stats → Wind-down**, tick **Shift Home to calm posts before bed** and set a bedtime, how long before it the feed starts easing, and when it returns to normal. Defaults: 23:00, one hour before (easing from 22:00), 07:00, in your browser's local time.
- **Easing**: stimulating posts are held. **Night**: only calm posts stay. Held posts follow your existing Hide / Collapse / Dim choice, and your own posts, **Show** and **Show all** work as before.
- **Home only** (`/home`, both the For you and Following tabs). Lists, communities, Explore, search, notifications, profiles, bookmarks and threads are places you went on purpose, so wind-down leaves them alone. Google News and other sites keep their normal behaviour.
- **Saved for the morning.** A held post that would otherwise have been shown is added to **Later**, due when wind-down ends, and its collapsed row reads "Saved for the morning". A post you already have in Later, or removed from it, is left as you set it.
- **Bounded.** At most 20 posts are saved in any 18 hours, counted by when each was saved. For an ordinary night that means 20 a night: clearing tonight's saves does not reopen tonight, and clearing last night's in the morning leaves tonight whole. Posts saved shortly before your wake time, or during a wind-down you started by hand in the afternoon, count against the following evening. Marking a save Done or Keep saved frees its place. At most 60 are held at once, automatic saves stop while Later has fewer than 100 free places, and an automatic save you leave untouched is deleted 7 days after it comes due. Reschedule it or mark it Keep saved to keep it. Remove one and it is not saved again that week. Later does not collapse automatic saves on the page; wind-down holds them only on Home and only while it is on. In the Later panel they sit in their own **Saved for the morning** group with a **Clear saved for the morning** button; they are not counted in "N ready" and do not appear in the ready review. With AI scoring on, a post is saved once its AI score is in. If no AI score has arrived after 5 seconds and none is on its way, it is asked for once more the next time the page is read; after 25 seconds the post is saved on the score it has. Leaving Home and coming back starts that wait again. A post that scrolls out of the page before then is not saved until it is back. An AI score that arrives after the save can still hide the post, which then stays in Later. Beyond a bound the row reads "Held for wind-down". Nothing is saved in private windows.
- **In the morning.** Once they are due, Later's button reads, for example, "0 ready · 12 saved for the morning · Later". Open Later to read them in their own group, or clear them all in one click. They are never counted as "ready" and never appear in the ready review, so Later's delivery windows and quiet hours do not apply to them.
- **Show everything tonight** in the popup turns wind-down off until it would next start, in one click. **Wind down now** starts it at any hour: for eight hours, or until your wake time if the schedule is on and that is sooner. Only these controls and your schedule start, stop or extend it.
- **What counts as calm** is decided in your browser. A post is calm when it has at least two different calm words (nature, quiet, breath, music, poetry) and nothing stimulating; it is stimulating when it has news, conflict, urgency, debate or work words. Everything else is unknown: shown while easing, held at night. Optional `calmAuthors` / `avoidAuthors` handle lists in the stored setting override the words. The AI score is not used for this in this version.
- **Known limits.** The word lists are English. On a hand-checked sample of public posts the lists found few of the calm ones, so at night expect a short feed unless you add calm authors. Promoted posts are treated like any other post. The rating judges the post, never the reader.

The setting uses a shared `winddown.v1` format. `wind-down-core.js` is shared byte for byte with a companion feed app, and its SHA-256 is pinned in `test/wind-down.test.js`. Checked with unit tests and the synthetic Chrome fixture: not yet on live x.com, Safari or iPhone.

### Version 1.5.0

- **Where to filter on X** in the popup and floating panel controls how filtering works in profiles, threads you are in, search, notifications, and bookmarks. By default, filtering pauses on your profile and bookmarks. In conversations you participate in, search, notifications, and other profiles, Hide and Collapse produce an in-place disclosure. Dim keeps dimming and reports the number dimmed.
- **Show** reveals one post for the current tab until page reload. **Show all** reveals posts for the current visit, including new arrivals. **Always show** saves a context preference. The banner and palm button reflect activity on the current page.
- Your posts and reposts are protected by default. The focal post and its ancestors stay visible in conversation views. The extension pauses filtering in DMs, composers, and media viewers.

### Version 1.4.1
- **Safari on iPhone, iPad and Mac**: a Safari Web Extension build lives in `safari/` (see `safari/README.md`); touch-friendly panel, tap-to-reveal for dimmed posts
- **Fix**: changing the filter mode or threshold on X no longer un-filters visible posts until reload

### Version 1.4.0
- **Vibe-based filtering**: Automatically scores tweets based on whether they're uplifting vs. outrage-inducing
- **Multiple filter modes**:
  - **Hide**: Completely hides low-vibe tweets
  - **Dim**: Fades out negative content (hover to reveal)
  - **Collapse**: Shows a label with option to expand
- **Adjustable threshold**: Set your own vibe score cutoff
- **Debug mode**: Optionally show vibe scores on tweets
- **Local database**: Stores all tweets you see in IndexedDB for future features
- **Built-in AI, no key needed**: Fresh installs score posts with AI out of the box through the XFeed Paradise scoring service ([`server/`](server/)), free up to a daily limit per install. When the limit is reached the extension shows a one-time notice and uses keyword scoring until the next UTC day. The popup shows how many built-in posts are left today
- **AI scoring with your own key, any provider**: Groq (free key), OpenAI, Anthropic, Google Gemini, OpenRouter, Together, TypeSafe Jev, or any OpenAI-compatible endpoint such as a local Ollama server
- **Optional fallback provider**: A second provider (its own key and model) takes over when the main one errors, rate-limits or returns an unusable score. Order: main provider → fallback → local keyword scoring
- **Connection status**: The popup tests each provider with a real one-post scoring call and reports scoring failures; a warning on the page names the provider that failed and what took over
- **No community upload**: Viewed posts and articles stay in the browser's local database; AI scoring sends only scoring text, to the built-in scoring service or the provider you choose

The current extension does not call Cloudflare Workers AI.

### Scoring System
The algorithm scores tweets from -100 (pure outrage) to +100 (enlightening) based on:

**Positive signals (+points):**
- Learning & growth language (discover, insight, wisdom)
- Gratitude & appreciation (grateful, thankful, blessed)
- Connection & community (together, support, kindness)
- Achievement & progress (accomplished, milestone, launched)
- Mindfulness & wellness (peaceful, healing, growth)
- Intellectual content (research, nuanced, evidence)

**Negative signals (-points):**
- Outrage language (furious, disgusting, unacceptable)
- Divisiveness (enemy, us vs them, wake up sheeple)
- Fear-mongering (terrifying, crisis, warning)
- Contempt & insults (stupid, idiot, pathetic)
- Manipulation tactics (obviously, exposed, ratio)
- Engagement bait (ALL CAPS, excessive punctuation, "retweet if")

## Installation

### From Source (Developer Mode)

1. **Clone or download this repository**
   ```bash
   git clone https://github.com/opentoolshub/xfeedparadise.git
   cd xfeedparadise
   ```

2. **Load in Chrome**
   - Open Chrome and go to `chrome://extensions/`
   - Enable "Developer mode" (toggle in top right)
   - Click "Load unpacked"
   - Select the `XFeedParadise` folder

3. **Configure AI scoring (optional)**
   - AI scoring works with no setup: the default provider is **Built-in (free, daily limit)**. Add your own key for unlimited scoring.
   - Open the extension popup → **Settings & Stats** → **AI provider**, pick a provider, and paste your key. Each provider has a **Get a key** link.
   - The **Model** field is prefilled with a cheap, fast default and is editable; use any model your key can access.
   - For a non-Groq provider, Chrome asks once for permission to contact that provider's API host. Nothing is contacted until you add a key.
   - Use **Test connection** to run a one-post scoring call. The popup also reports errors from real scoring requests.
   - Optional: open **Advanced** to add a **Fallback provider** with its own key and model.
   - Keys are saved in Chrome sync storage. The extension does not bundle an API key; the built-in provider's keys live on the scoring server.
   - Upgrading: installs with a configured key keep their provider. Installs without a key switch to the built-in provider once (choosing another provider afterwards sticks). An existing Groq key keeps working with no action.

### AI providers

| Provider | Default model (editable) | Key | API |
|---|---|---|---|
| Built-in (default) | managed | None (daily limit) | XFeed Paradise scoring service (`server/`): OpenAI Decisions or TypeSafe Jev on a seven-level rubric |
| Groq | `openai/gpt-oss-20b` | [Free key, no card](https://console.groq.com/keys) | OpenAI-compatible chat completions |
| OpenAI | `gpt-5.4-nano` | [platform.openai.com](https://platform.openai.com/api-keys) | Chat completions |
| Anthropic | `claude-haiku-5-5` | [console.anthropic.com](https://console.anthropic.com/settings/keys) | Messages API |
| Google Gemini | `gemini-3.8-flash` | [Google AI Studio](https://aistudio.google.com/apikey) | Gemini OpenAI-compatible endpoint |
| OpenRouter | `openai/gpt-oss-20b` | [openrouter.ai](https://openrouter.ai/keys) | OpenAI-compatible |
| Together | `openai/gpt-oss-120b` | [together.ai](https://api.together.ai/settings/api-keys) | OpenAI-compatible |
| TypeSafe Jev | `jev-latest` | [console.typesafe.ai](https://console.typesafe.ai/keys) | System One `score` on a five-level rubric |
| Custom | none (enter one) | Optional | Any OpenAI-compatible base URL, e.g. `http://localhost:11434/v1` |

Notes:
- Chat models score posts in batches of 10 and return a JSON array of scores from -100 to 100. TypeSafe Jev scores each post separately (up to 5 requests in parallel) against an ordered rubric from outrage-bait to uplifting. The extension maps the probability-weighted level to -100 to 100. Jev does not use the custom prompt.
- The built-in provider sends batches of up to 10 posts (each truncated to 400 characters) with a random install ID to the scoring service. It ignores the custom prompt. On `daily_limit` or `global_budget` it backs off until the next UTC day, or until the service's status route reports posts available again, and the fallback provider or keyword scoring takes over.
- AI scores are blended 85/15 with the local keyword score.
- Parameters differ between providers and models. If a provider rejects a parameter (for example, `temperature` on current Claude models or `reasoning_effort` on older OpenAI models), the extension retries once without it.
- A sensible two-provider setup: **TypeSafe Jev** as the main provider for calibrated rubric scores, with **OpenAI** (`gpt-5.4-nano`) or **Groq** as the fallback.
- **Custom / Ollama**: base URLs must use `https://`, or `http://localhost` or `http://127.0.0.1`. If Ollama rejects the extension's requests (HTTP 403), start it with `OLLAMA_ORIGINS=chrome-extension://*`.

4. **Visit X/Twitter or Google News**
   - Go to https://x.com or https://twitter.com
   - The extension will start filtering your feed automatically

## Usage

### Popup Controls
Click the extension icon to access:

- **Filter Active**: Toggle filtering on/off
- **Vibe Threshold**: Slider to set minimum score (-50 to +50)
  - 0: Hide negative content
  - -20: Only hide very negative content
  - +20: Only show genuinely positive content
- **Filter Mode**: Choose how to handle low-vibe tweets
- **Show vibe scores**: Debug mode to see scores on each tweet
- **Stats**: View how many tweets have been collected

### Customization
Edit `filter.js` to customize the scoring algorithm:
- Add words to `positivePatterns` or `negativePatterns`
- Adjust weights for different categories
- Add structural pattern detection

## Data Storage

All tweets are stored locally in your browser using IndexedDB:
- Tweet text and metadata
- Author information
- Engagement metrics
- Vibe scores
- Timestamp when collected
- Which feed it came from

When AI scoring is enabled, tweet or news-item text is sent to the built-in scoring service (which forwards it to OpenAI or TypeSafe and does not keep it) or to the provider you selected with your key (and to your fallback provider only when the main one fails). Local browsing data can be cleared via the popup.

## Development

### Project Structure
```
XFeedParadise/
├── manifest.json       # Extension configuration
├── content.js          # Main content script (runs on X/Twitter)
├── filter.js           # Vibe scoring algorithm, batching, keyword fallback
├── providers.js        # AI provider registry, request adapters, fallback order
├── db.js              # IndexedDB wrapper
├── background.js      # Service worker (makes all provider API calls)
├── popup.html/js      # Extension popup UI
├── styles.css         # Injected styles
├── icons/             # Extension icons
└── server/            # Built-in scoring service (Cloud Run); see server/README.md
```

### Testing Changes
Run the unit tests with `npm test` (`node --test`). They exercise every provider adapter with a mocked `fetch`, and include the scoring service's tests in `server/test/`.

1. Make your edits
2. Go to `chrome://extensions/`
3. Click the refresh icon on the XFeed Paradise card
4. Reload X/Twitter

## Contributing

PRs welcome! Some ideas:
- Improve the scoring algorithm
- Add support for different languages
- Create better pattern detection

## License

MIT

---

*Transform your timeline. Raise your vibe.* 🌴


## Later secretary

On supported X/Twitter posts and Google News article cards, choose **Later** to
save a source link and short text metadata in this browser's extension storage.
Choose the delivery window (Friday 15:00–17:00 local by default), Tonight, an
explicit break end, or a custom local time. Saving must succeed before a card
collapses. **Show now** reveals it without completing it; **Remove / Undo** cancels
its deferral. Bulk filtering does not populate Later.

The Later panel has a review digest and Ready / Scheduled / Saved / Done lists.
Opening a link never marks it done. Reschedule, keep saved, finish or remove items
explicitly. Importance pins an item in the digest; it does not imply urgency.
Only an explicit urgent reason and deadline within 24 hours bypass quiet windows.
Default quiet time is 09:00–12:00 and 21:30 through the following morning (09:00).
Delivery must be configured outside quiet time. Window settings use device local
time; recurring review follows local time when traveling, while custom reminders
retain their absolute instant. Invalid daylight-saving wall times move to the
first valid minute, and repeated times use their first occurrence.

While a page is open, the small Later cue reconciles at most once per minute and
on foreground/storage changes. **Show ready in feed** inserts up to three labeled
source links at a recognized article boundary, only on request, with the panel as
fallback. It does not restore native interactive cards or alter server ranking.
No scrolling, focus stealing, playback interruption or automatic card expansion
is required when items become ready. These are in-browser reminders, not OS/push
notifications: suspended/closed browsers reconcile at next open. Missed review
windows wait for the next delivery window.

This increment does not include YouTube/Instagram adapters or change existing AI
scoring settings. Secretary controls are disabled on X messaging routes and in
incognito tabs; this does not claim changes to legacy scoring/messaging behavior.
Safari resource assembly is tested, but actual Safari/iOS storage quotas, private
browsing, live layouts and lifecycle need device validation before distribution.
