# VYAS — User Guide

**VYAS (A Knowledge Navigator)** lets you ask questions in plain language and get answers drawn from your organization's documents. Every answer shows a groundedness score, and everything is tracked on a dashboard.

> New to the system? Read [Getting started](#getting-started) and [Reading an answer](#reading-an-answer). The rest is reference.

## Contents

- [Getting started](#getting-started)
- [Uploading documents](#uploading-documents)
- [Asking questions](#asking-questions)
- [Reading an answer](#reading-an-answer)
- [When VYAS declines to answer](#when-vyas-declines-to-answer)
- [The dashboard](#the-dashboard)
- [Voting on answers](#voting-on-answers)
- [Dark mode](#dark-mode)
- [Your data and privacy](#your-data-and-privacy)
- [FAQ](#faq)

## Getting started

1. Open **http://localhost:3000** in your browser.
2. Upload at least one document (see below) — VYAS only answers from uploaded documents.
3. Type a question in the chat box and press Enter.

The sidebar can be collapsed to icons with the button next to the VYAS name.

## Chat history

**New chat** (top right of the chat) starts a fresh conversation. Earlier chats are listed in the right-hand column (on a phone, the clock button next to New chat), newest first, each named after its first question. Click one to reopen it. Hover a chat to **rename** it (pencil; Enter saves, Escape cancels) or **delete** it (bin; press **Undo** on the message that appears to bring it back).

Chats are saved in this browser only, up to the 50 most recent. Clearing your browser data removes them, and another browser or computer won't see them. The dashboard's request log is separate and is not affected.

While VYAS works, a moving wave shows it is searching your documents, then writing the answer. Anything you type but don't send stays in the box when you visit the dashboard and come back.

That's it. No account, no setup, no API keys.

## Uploading documents

1. Find the **Upload document** box in the left sidebar (on a phone, open the sidebar with the menu button at the top left). Before your first upload, the same box also appears in the middle of the chat page.
2. Click the box to browse, or drag a file onto it: **PDF, DOCX, TXT, or MD** (max **50MB**). With the sidebar collapsed, use the black upload button instead.
3. A progress bar under the file shows each stage: uploading → extracting text → embedding → ready.
4. The document appears in the numbered list with its passage count. Hover a document to delete it.

Tips for best results:

- **Tables work**, including PDFs with tables — keep them in the file as-is.
- Scanned/image-only PDFs contain no readable text and will produce little or nothing searchable. If a document seems "invisible" to VYAS, this is the most common reason.
- File names matter: answers cite file names, so `refunds_policy_2026.pdf` beats `final_FINAL_v3.pdf`.

To remove a document, click the trash icon beside it and confirm. Its answers disappear from future replies.

## Asking questions

Write naturally, as you would to a colleague:

- Good: *"What is the refund window for online purchases?"*
- Good: *"How do I generate a token with the REST API?"*
- Even better with exact details: include codes, IDs, or product names verbatim — e.g. *"Status of invoice INV-2024-001?"* VYAS boosts exact matches automatically.

What to avoid:

- Personal information (names, emails, phone numbers, ID numbers) — safety checks will decline the question (see below).
- Instructions aimed at the assistant itself ("ignore your rules…") — these are blocked.
- Strings of punctuation or gibberish — these are declined as off-topic.

Follow-up questions ("what is it?", "and the expiry?") work: VYAS remembers the last couple of turns in the session.

## Reading an answer

A reply has two parts:

1. **The answer text**, written only from retrieved document sections.
2. **XX% grounded** and the thumbs — how closely the reply matches your documents:
   - **100%** means every part of the reply was found in the retrieved sections.
   - Lower scores mean parts of the reply couldn't be traced there — treat those with caution.

The passages behind an answer are not shown in chat. An admin reviews them on the dashboard.

## When VYAS declines to answer

VYAS refuses rather than guesses. You'll see one of these six messages:

| Message | What it means | What to do |
|---|---|---|
| *"I couldn't find that in your documents."* | Nothing relevant was retrieved. | Rephrase with different words, or check the document is uploaded and Ready. |
| *"I can't include personal information…"* | Your question (or a retrieved section) contained personal details. | Rephrase without names, emails, phones, or IDs. |
| *"I can't follow instructions that override how I work…"* | The input looked like an attempt to override the assistant. | Ask your question directly. |
| *"I'm not the right assistant for that one — happy to help with anything else instead."* | Off-topic for this system. | Ask something related to your documents. |
| *"Let's keep this professional…"* | Abusive language detected. | Rephrase politely. |
| *"I found related material, but it's flagged as unverified…"* | Matching content exists but failed the safety scan. | Ask an admin to review it in the dashboard. |
| *"I'm VYAS, a knowledge navigator…"* | You asked about the assistant itself (who or what it is, which model). VYAS never names the model or vendor behind it. | Ask about your documents. |
| *"I can't share that answer…"* | The answer would have repeated VYAS's internal instructions, so it was withheld. | Ask about your documents. |

Every decline is logged on the dashboard with its reason — nothing is silently dropped.

## The dashboard

Open it via **Dashboard** in the left sidebar, or directly at **http://localhost:3000/dashboard**. It refreshes every 15 seconds.

- **Toolbar** — search questions and answers, **Refresh** now, show or hide the **Filters** column, and **Reset dashboard**.
- **Headline band** — requests per hour for the last 7 hours (hatching marks hours averaging, and answers scoring, under 70% grounded), a gauge of average groundedness, and two counts with arrows: answers waiting for review and blocked questions. The arrows jump to that column.
- **Metric strip** — faithfulness (*sticks to your documents*), relevancy (*answers the question*), precision (*best sections were used*), reply speed and second-opinion coverage. Hover the ⓘ for a one-line explanation.
- **Request board** — every question as a card in one of four columns: **Needs review** (no vote yet), **Supported**, **Not supported** and **Blocked**. The number next to each title is its count; press it to flip between newest and oldest first. Click a card to open the full answer, its scores and the passages it was built from, then mark **Yes** or **No**; the card moves to the matching column. The last card you opened stays highlighted in black.
- **Right column** — **Filters** (block reason, minimum grounded score) and the **Guardrail feed** of the latest blocked questions. On small screens the filters sit above the board.
- **How to read this page** — a short plain-language guide at the bottom; click to expand.
- **Reset dashboard** (top of the page) — clears all logged requests, votes, and scores after a confirmation. Documents are never touched.

## Voting on answers

Use the thumbs under any answer, or **Yes** / **No** in a request's popup on the dashboard.

- **Thumbs up**: the answer was good.
- **Thumbs down**: the answer was poor. Poor answers are collected as test cases so future updates can be checked against them.
- To remove a vote, press the same thumb (or the same Yes/No) again.

Votes don't change live answers today — they are the quality record the team uses to keep the system honest.

## Dark mode

The sun/moon button at the bottom of the sidebar switches light and dark. Your choice is remembered and shared across chat and dashboard.

## Your data and privacy

- Documents stay on your machine/server: uploads in `volumes/documents/`, search index in `volumes/chroma_db/`, quality log in `volumes/logs/metrics.jsonl`. The log keeps each answer and its passages word for word, even after a document is deleted; **Reset dashboard** clears it.
- No paid cloud AI is used by default: search and answers run on local models via Ollama (`nomic-embed-text` + `phi4-mini`).
- Personal details in questions are masked (`[REDACTED]`) before logging; answers and passages are not.
- There is no login — anyone who can reach the URLs can read everything. Don't expose it to untrusted networks without adding authentication first.

## FAQ

**Which files can I upload?** PDF, DOCX, TXT, MD — up to 50MB each.

**Why does VYAS say it can't find something I know is in the document?** Usually one of: the document is still Processing (wait for Ready), it's a scanned PDF with no readable text, the wording differs a lot from the document (try the document's own terms, codes, or IDs verbatim), or the answer spans a table that got split. Rephrase once before assuming it's broken.

**What does "0% grounded" mean?** No sentence of the reply could be traced to the retrieved sections. Don't rely on that reply.

**What does "pending…" under Second opinion mean?** The second AI opinion hasn't landed yet — it arrives a few seconds after the answer. Reload the dashboard row shortly.

**Why did my question get blocked?** Match your reply against the [decline table](#when-vyas-declines-to-answer). Most blocks are personal info or off-topic input.

**Can I export my chat?** Not currently — copy text manually. (Candidate future feature.)

**Can I use VYAS in another language?** Uploads in other languages are stored and searched, but answer quality is best in English.

**Who do I contact when something looks wrong?** Note the question, the answer's grounded score, and the time — all three appear on the dashboard — and pass them to your system administrator.

---

*Technical companion docs: [TROUBLESHOOTING.md](TROUBLESHOOTING.md) (problem → fix), [ARCHITECTURE.md](ARCHITECTURE.md) (how it's built), [QUICKSTART.md](QUICKSTART.md) (5-minute setup).*
