# Ryne — Master Build Prompt & Technical Specification

## 1. Executive Blueprint Summary

| Dimension | Specification |
|---|---|
| **Product Name** | **Ryne** |
| **Pitch** | Public personal-voice paraphrasing & humanizer web app trained statistically on each user's own original papers—zero third-party AI APIs or LLMs. |
| **Primary User Flow** | Guest pastes text on `/` → clicks **Paraphrase** → draft saved to `localStorage` → **Auth Gate Modal** (Sign Up / Sign In + Google OAuth) → mandatory **Voice Training** (for new users with 0 profiles) → returns to `/` with draft restored and automatically paraphrased. |
| **Core Views** | 1. Main Editor (`/`) · 2. Auth Gate Modal · 3. Voice Training Onboarding (`/onboarding`) · 4. Voice Profiles & History Dashboard (`/voices`) |
| **MVP Features** | Multiple Voice Profiles, Strength slider (`Light / Balanced / Heavy`), Click-to-Swap alternatives (with `Revert` + `Freeze phrase` + preference learning), Freeze Words + auto-protected citations/NER/quotes, Live Voice Match % (`Before → After`) + 4-metric Style Breakdown, Supabase-stored papers (add/delete/retrain) & History. |
| **Design System** | Blush pink gradient canvas (`#FFE2EF` → `#FFF4F8`), `#FFFFFF` `24px` cards, `#E91E79` primary pink, `#18181B` ink, `#7C3AED` frozen violet, `Plus Jakarta Sans`, logo-first (`ryne-logo.png` + `RYNE`). |
| **Frontend Stack** | Vite + React + TypeScript + Tailwind CSS (`lucide-react`, `@supabase/supabase-js`) → Vercel |
| **Backend Stack** | Python + FastAPI + NLTK (`wordnet`, `averaged_perceptron_tagger_eng`, `punkt_tab`) + `lemminflect` + `wordfreq` + `scikit-learn` + `pypdf` + `python-docx` → Railway / Render / Fly.io |
| **Database & Auth** | Supabase PostgreSQL + Row-Level Security (`voice_profiles`, `training_documents`, `paraphrase_history`) + Email/Password & Google OAuth |
| **Git Workflow** | Git Flow (`main` ← `develop` ← `feature/<nameOfFeature>` & `fix/<nameOfFix>`) |

---

## 2. The Master Build Prompt

```markdown
# Role & Context
You are building **Ryne**, a public-facing web application for personal-voice paraphrasing and text humanization. Unlike generic AI rewriters, Ryne does NOT use any third-party AI APIs or LLMs. Instead, it uses a Python classical-ML & statistical NLP backend trained on each user's own uploaded original papers (.pdf, .docx, .txt, or pasted text) so rewrites preserve meaning while matching the user's vocabulary, sentence rhythm, formality, and transitions.

# Tech Stack & Conventions
- **Frontend (`/frontend`)**: Vite + React + TypeScript + Tailwind CSS, `lucide-react` icons, `@supabase/supabase-js` client. Deployable to Vercel (`vercel.json` SPA rewrite).
- **Backend (`/backend`)**: Python 3.13 + FastAPI, `pydantic-settings`, `pypdf`, `python-docx`, `nltk`, `lemminflect`, `wordfreq`, `scikit-learn`, `numpy`, `PyJWT`. Deployable via `Dockerfile` to Railway / Render / Fly.io.
- **Database & Auth (`/supabase`)**: Supabase PostgreSQL with strict Row-Level Security (`TO authenticated` + `(select auth.uid()) = user_id`), Email/Password auth + Google OAuth ready.
- **Git Flow**: Branch all feature work from `develop` as `feature/<name>` and bug fixes as `fix/<name>`, merging back into `develop` with `--no-ff`.

# Design System Tokens
- Canvas Gradient: `linear-gradient(180deg, #FFE2EF 0%, #FFF4F8 100%)`
- Card Surface: `#FFFFFF`, radius `24px`, elevation `0 12px 32px rgba(233, 30, 121, 0.07), 0 2px 8px rgba(24, 24, 27, 0.04)`
- Primary Brand Pink: `#E91E79` (Hover: `#C91566`, Tint: `#FDE8F2`, Subtle: `#FFF5F9`, Soft Border: `#F8C9DF`)
- Frozen / Locked Accent: `#7C3AED` (Background: `#F5F3FF`, Border: `#DDD6FE`)
- Ink & Neutrals: Primary `#18181B`, Secondary `#52525B`, Muted `#8E8A94`, Hairline Border `#EFE7EC`, Quiet Surface `#FAFAFB`
- Typography: `Plus Jakarta Sans` (Weights 400, 500, 600, 700, 800)
- Brand Lockup: Official pink squircle pen-nib logo **first (left)** followed by bold uppercase **`RYNE`**.

# Page-by-Page & Component Breakdown
1. **Main Editor (`/`)**:
   - Top nav pill (`Editor`, `Voice Profiles`, `History`), active voice pill, user avatar (or `Sign in` when guest).
   - Hero header: Logo mark + bold `RYNE` wordmark.
   - Split white cards (`ORIGINAL` left, `REWRITTEN` right) bridged by a floating circular pink sync button.
   - Left card: Voice selector dropdown, editable textarea with frozen term chips/highlights, floating **Controls** popover (`Light / Balanced / Heavy` strength + `Freeze Words`), `Clear`, `Controls`, and `Paraphrase` CTA.
   - Right card: `88% Voice Match` pill, interactive output where modified phrases are highlighted in pink `#E91E79` and frozen terms in violet `#7C3AED`. Clicking any modified phrase opens a **Click-to-Swap Popover** with ranked alternatives, `Revert to original`, and `Freeze phrase` (which records preference feedback).
   - Bottom floating white bar: `Voice Match Before → After` + pink progress bar + 4 metrics (`Vocabulary`, `Rhythm`, `Formality`, `Transitions`) + Frozen count & quick `+ Freeze word`.
2. **Auth Gate Modal**:
   - Triggered when a guest clicks `Paraphrase` (or `Sign in`). Saves `{ text, strength, freezeWords, autoRunAfterAuth: true }` in `localStorage`.
   - Shows `"Your N-word draft is saved and waiting"`, `Sign Up / Sign In` segmented tabs, Email/Password form, and `Continue with Google` button.
3. **Mandatory Voice Training (`/onboarding`)**:
   - Minimal editorial split-card layout (`Teach Ryne how you write`).
   - Left card (`YOUR PAPERS`): Upload `.pdf/.docx/.txt` or Paste text toggle, neutral dropzone, hairline file list, Voice Name + presets (`Academic`, `Casual`, `Work`).
   - Center floating pink `→` badge.
   - Right card (`VOICE PROFILE`): 2×2 typographic stat grid (`words per sentence`, `formality %`, `active voice %`, `sentence rhythm`) separated by `#EFE7EC` hairlines (zero decorative progress bars), neutral transition chips, and a pink-highlighted sample excerpt from the user's papers.
   - Bottom bar: `"Your N-word draft is saved"` + `Save voice & return to draft →`.
4. **Voice Profiles & History Dashboard (`/voices`)**:
   - Editorial header (`Your voices & history` + `+ New voice`).
   - Left card (`VOICE PROFILES`): Underline voice tabs (`My Academic Voice`, `Casual & Personal`), quiet inline metrics strip, `Rename`, hairline `SAVED PAPERS` list with `+ Add paper`, `Retrain`, and `Remove`.
   - Right card (`RECENT REWRITES`): Voice filter dropdown, hairline-separated history snippets with `Before → After` match score and `Reopen →`.
   - Bottom bar: Active voice summary, `Export voice data` (JSON), and `Open editor →`.

# Classical-ML / Statistical NLP Backend
- `POST /api/extract`: Parse `.pdf`, `.docx`, `.txt` into clean text + word count.
- `POST /api/voice/train`: Extract statistical Voice Profile (avg sentence length, burstiness/std-dev, formality %, active voice %, unigram/bigram frequencies, transition bank, sample quote, stylometric feature vector).
- `POST /api/paraphrase`:
  1. Protect citations `(Smith, 2023)` / `[1]`, quotes, numbers, proper nouns (`NNP`), and `freeze_words`.
  2. Align contractions, clause ordering (`Balanced`/`Heavy`), and category transitions toward user's profile.
  3. Apply curated AI-phrase humanizer + multi-word phrase swaps + WordNet/lemminflect lexical swaps scored by `0.45*Meaning + 0.30*Fluency + 0.25*UserVoice + FeedbackBoost`.
  4. Return rewritten text, clickable `spans` with ranked alternatives, and `Before → After` Voice Match % + 4-metric breakdown.
- `POST /api/feedback`: Update `feedback_weights` when a user picks an alternative or reverts.
```

---

## 3. Phased Follow-up Prompts

1. **Phase 1 — Supabase Schema & Env Setup (`feature/project-setup-and-supabase`)**: Create PostgreSQL migrations for `voice_profiles`, `training_documents`, and `paraphrase_history` with strict RLS policies (`TO authenticated` + `(select auth.uid()) = user_id`), indexes, and `.env.example` templates.
2. **Phase 2 — Python Classical-ML Engine (`feature/nlp-ml-paraphrase-engine`)**: Build the FastAPI service with document extraction, stylometric Voice Profile trainer, 4-stage paraphraser + humanizer, 3-part candidate scoring, feedback endpoint, `Dockerfile`, and `pytest` suite.
3. **Phase 3 — Vite + React Pink Editorial Frontend (`feature/frontend-app-and-ui`)**: Implement the Ryne pink design system, draft-preserving guest→auth→onboarding→editor flow, interactive Click-to-Swap & Freeze Words UI, and Supabase + Local Dev fallback store.
4. **Phase 4 — Verification & Deployment Prep**: Run `pytest`, `tsc -b && vite build`, verify Git Flow branches, and document deployment steps for Vercel + Railway/Render/Fly.io.
