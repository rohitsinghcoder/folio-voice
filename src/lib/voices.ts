export type VoiceGender = "male" | "female";
export type VoiceVibe = "warm" | "clear" | "calm" | "energetic";

export interface VoiceOption {
  id: string;
  name: string;
  gender: VoiceGender;
  vibe: VoiceVibe;
  trait: string;
  recommended?: boolean;
  description: string;
}

export const VOICE_VIBES: Array<{ id: "all" | "top" | VoiceVibe; label: string }> = [
  { id: "all", label: "All Vibes" },
  { id: "top", label: "Top Picks" },
  { id: "warm", label: "Warm & Smooth" },
  { id: "clear", label: "Clear & Informative" },
  { id: "calm", label: "Calm & Gentle" },
  { id: "energetic", label: "Upbeat & Lively" },
];

export const GEMINI_TTS_MODELS = [
  {
    id: "gemini-3.8-flash-tts",
    label: "Gemini 3.8 Flash TTS (Studio Quality)",
    description: "Flagship studio-grade voice fidelity & long-form stability",
  },
  {
    id: "gemini-3.8-flash-lite-tts",
    label: "Gemini 3.8 Flash-Lite TTS (Faster)",
    description: "Faster synthesis, still natural & expressive",
  },
] as const;

export type GeminiTtsModelId = (typeof GEMINI_TTS_MODELS)[number]["id"];

export const DEFAULT_TTS_MODEL: GeminiTtsModelId = "gemini-3.8-flash-tts";
export const DEFAULT_VOICE = "Charon";

/**
 * All 30 official Gemini 3.8 TTS studio voices with verified gender & vibe tags,
 * ordered with top long-form AI research & editorial narrators first.
 */
export const VOICE_OPTIONS: VoiceOption[] = [
  {
    id: "Charon",
    name: "Charon",
    gender: "male",
    vibe: "clear",
    trait: "Informative",
    recommended: true,
    description: "Clear, measured, ideal for AI research & technical essays",
  },
  {
    id: "Kore",
    name: "Kore",
    gender: "female",
    vibe: "clear",
    trait: "Firm",
    recommended: true,
    description: "Crisp, authoritative editorial voice",
  },
  {
    id: "Sadaltager",
    name: "Sadaltager",
    gender: "male",
    vibe: "clear",
    trait: "Knowledgeable",
    recommended: true,
    description: "Thoughtful professor-like explainer tone",
  },
  {
    id: "Sulafat",
    name: "Sulafat",
    gender: "female",
    vibe: "warm",
    trait: "Warm",
    recommended: true,
    description: "Smooth, inviting long-form narration",
  },
  {
    id: "Puck",
    name: "Puck",
    gender: "male",
    vibe: "energetic",
    trait: "Upbeat",
    recommended: true,
    description: "Energetic, conversational tech podcast feel",
  },
  {
    id: "Aoede",
    name: "Aoede",
    gender: "female",
    vibe: "warm",
    trait: "Breezy",
    recommended: true,
    description: "Relaxed, natural reading voice",
  },
  {
    id: "Gacrux",
    name: "Gacrux",
    gender: "female",
    vibe: "calm",
    trait: "Mature",
    description: "Grounded, composed documentary narrator",
  },
  {
    id: "Algieba",
    name: "Algieba",
    gender: "male",
    vibe: "warm",
    trait: "Smooth",
    description: "Velvety, effortless late-night listening",
  },
  {
    id: "Despina",
    name: "Despina",
    gender: "female",
    vibe: "warm",
    trait: "Smooth",
    description: "Polished, calm studio cadence",
  },
  {
    id: "Iapetus",
    name: "Iapetus",
    gender: "male",
    vibe: "clear",
    trait: "Clear",
    description: "Clean, neutral, easy to speed up to 1.5x–2x",
  },
  {
    id: "Zephyr",
    name: "Zephyr",
    gender: "female",
    vibe: "energetic",
    trait: "Bright",
    description: "Light, engaging, crisp delivery",
  },
  {
    id: "Schedar",
    name: "Schedar",
    gender: "male",
    vibe: "calm",
    trait: "Even",
    description: "Steady, distraction-free pacing",
  },
  {
    id: "Rasalgethi",
    name: "Rasalgethi",
    gender: "male",
    vibe: "clear",
    trait: "Informative",
    description: "Articulate analytical explainer voice",
  },
  {
    id: "Erinome",
    name: "Erinome",
    gender: "female",
    vibe: "clear",
    trait: "Clear",
    description: "Sharp articulation for dense technical terms",
  },
  {
    id: "Orus",
    name: "Orus",
    gender: "male",
    vibe: "clear",
    trait: "Firm",
    description: "Confident, direct briefing style",
  },
  {
    id: "Achernar",
    name: "Achernar",
    gender: "female",
    vibe: "calm",
    trait: "Soft",
    description: "Gentle, low-fatigue evening reader",
  },
  {
    id: "Vindemiatrix",
    name: "Vindemiatrix",
    gender: "female",
    vibe: "calm",
    trait: "Gentle",
    description: "Calm, unhurried essay narrator",
  },
  {
    id: "Callirrhoe",
    name: "Callirrhoe",
    gender: "female",
    vibe: "warm",
    trait: "Easy-going",
    description: "Laid-back, conversational couch tone",
  },
  {
    id: "Umbriel",
    name: "Umbriel",
    gender: "male",
    vibe: "warm",
    trait: "Easy-going",
    description: "Chill, natural everyday voice",
  },
  {
    id: "Achird",
    name: "Achird",
    gender: "male",
    vibe: "warm",
    trait: "Friendly",
    description: "Approachable, personable host delivery",
  },
  {
    id: "Fenrir",
    name: "Fenrir",
    gender: "male",
    vibe: "energetic",
    trait: "Excitable",
    description: "High-energy, enthusiastic storytelling",
  },
  {
    id: "Leda",
    name: "Leda",
    gender: "female",
    vibe: "energetic",
    trait: "Youthful",
    description: "Fresh, modern podcast voice",
  },
  {
    id: "Autonoe",
    name: "Autonoe",
    gender: "female",
    vibe: "energetic",
    trait: "Bright",
    description: "Alert, lively narrator",
  },
  {
    id: "Enceladus",
    name: "Enceladus",
    gender: "male",
    vibe: "calm",
    trait: "Breathy",
    description: "Intimate, close-mic audio texture",
  },
  {
    id: "Algenib",
    name: "Algenib",
    gender: "male",
    vibe: "calm",
    trait: "Gravelly",
    description: "Textured, distinctive deep timbre",
  },
  {
    id: "Alnilam",
    name: "Alnilam",
    gender: "male",
    vibe: "clear",
    trait: "Firm",
    description: "Structured, authoritative delivery",
  },
  {
    id: "Laomedeia",
    name: "Laomedeia",
    gender: "female",
    vibe: "energetic",
    trait: "Upbeat",
    description: "Expressive, buoyant pacing",
  },
  {
    id: "Pulcherrima",
    name: "Pulcherrima",
    gender: "female",
    vibe: "energetic",
    trait: "Forward",
    description: "Present, punchy broadcast feel",
  },
  {
    id: "Zubenelgenubi",
    name: "Zubenelgenubi",
    gender: "male",
    vibe: "warm",
    trait: "Casual",
    description: "Informal, friend-explaining-an-article vibe",
  },
  {
    id: "Sadachbia",
    name: "Sadachbia",
    gender: "male",
    vibe: "energetic",
    trait: "Lively",
    description: "Animated, dynamic narration",
  },
];

export const NARRATION_STYLES = [
  {
    id: "editorial",
    label: "Editorial Narrator",
    prompt:
      "calm, articulate, and engaging editorial narrator reading a technical research essay clearly with natural pauses between paragraphs",
  },
  {
    id: "conversational",
    label: "Conversational Tech Brief",
    prompt:
      "warm, curious, and conversational technology explainer speaking naturally as if walking a colleague through an interesting research post",
  },
  {
    id: "documentary",
    label: "Deep Focus Documentary",
    prompt:
      "composed, thoughtful, studio-quality documentary narrator with steady pacing and clear emphasis on key findings",
  },
] as const;

export type NarrationStyleId = (typeof NARRATION_STYLES)[number]["id"];
