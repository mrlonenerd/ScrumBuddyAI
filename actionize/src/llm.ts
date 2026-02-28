import axios from "axios";
import { LLMExtractionResult } from "./types";

const OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions";

// Primary free model (Nvidia — confirmed working)
const MODEL = "nvidia/nemotron-nano-9b-v2:free";

// ─── System prompt ────────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are an expert meeting analyst. Your job is to analyze meeting transcripts and extract structured information.

You MUST respond with ONLY valid JSON — no markdown, no explanation, no code fences, no trailing text.
The JSON must exactly match the schema provided by the user.`;

// ─── User prompt template ─────────────────────────────────────────────────────

function buildUserPrompt(transcript: string, participants: string[]): string {
  return `Analyze the following meeting transcript and extract information for participants: ${participants.join(", ")}.

TRANSCRIPT:
"""
${transcript}
"""

Return a JSON object with EXACTLY this structure (no extra fields, no markdown, no code fences):
{
  "updates": [
    { "participant": "<name>", "update": "<what they reported as done/in-progress>" }
  ],
  "blockers": [
    { "participant": "<name>", "blocker": "<what is blocking them>" }
  ],
  "tasks": [
    {
      "title": "<short action title>",
      "description": "<detailed description of what needs to be done>",
      "suggestedRole": "<one of: Backend Developer | Frontend Developer | DevOps Engineer | Product Manager>",
      "dueDate": "<ISO 8601 date, e.g. 2026-03-07>",
      "priority": "<low | medium | high>"
    }
  ],
  "managerReport": {
    "summary": "<2-3 sentence executive summary of the meeting>",
    "totalTasks": <number>,
    "totalBlockers": <number>
  }
}

Rules:
- If a participant has no update or blocker, omit them from those arrays.
- Infer due dates relative to today (${new Date().toISOString().split("T")[0]}): urgent = +2 days, medium = +7 days, low = +14 days.
- Extract ALL action items from the transcript as tasks.
- Prioritize based on urgency/impact keywords in the transcript.
- Output ONLY the JSON object. No explanation before or after.`;
}

// ─── OpenRouter API call ──────────────────────────────────────────────────────

export async function extractFromTranscript(
  transcript: string,
  participants: string[]
): Promise<LLMExtractionResult> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is not set in environment variables.");
  }

  const response = await axios.post(
    OPENROUTER_API_URL,
    {
      model: MODEL,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user",   content: buildUserPrompt(transcript, participants) },
      ],
      temperature: 0.1, // Low temperature for deterministic, structured output
    },
    {
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "http://localhost:8080",
        "X-Title": "Actionize",
      },
    }
  );

  const rawText: string = response.data.choices[0].message.content.trim();

  let parsed: LLMExtractionResult;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    // Strip accidental markdown code fences if the model adds them
    const jsonMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (jsonMatch) {
      parsed = JSON.parse(jsonMatch[1].trim());
    } else {
      // Last resort: find the first { ... } block
      const braceMatch = rawText.match(/\{[\s\S]*\}/);
      if (braceMatch) {
        parsed = JSON.parse(braceMatch[0]);
      } else {
        throw new Error(`LLM returned non-JSON response: ${rawText.slice(0, 300)}`);
      }
    }
  }

  return parsed;
}
