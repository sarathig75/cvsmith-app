// Mirrors docs/API_CONTRACT.md exactly.
export type User = {
  id: string;
  email: string;
  email_verified: boolean;
  /** No payments in Release 1: everyone is "free" until Pro is sold. */
  plan: 'free' | 'pro';
  created_at: string;
};

export type Token = {
  access_token: string;
  token_type: 'bearer';
  user: User;
};

export type CV = {
  id: string;
  title: string;
  privacy: 'private' | 'public';
  /** "not_uploaded": the CV was created by saving the canvas, without a file. */
  parsing_status: 'not_uploaded' | 'pending' | 'in_progress' | 'complete' | 'failed';
  parsing_error: string | null;
  /** Parsing runs in three parts; each part's data appears in `content` as soon as it is "complete". */
  /** `contact` is absent on CVs parsed before it existed. */
  parsing_parts: Record<Exclude<ParsePart, 'contact'>, PartStatus> & { contact?: PartStatus };
  /** The working CV as the Canvas draft (a view of the one stored resume): parsed parts as they finish, then the user's saves. */
  content: Record<string, unknown> | null;
  content_updated_at: string | null;
  created_at: string;
};

export type CVSave = { content: Record<string, unknown>; applied_parts: ParsePart[]; edited?: boolean };

/** "contact": email, phone and LinkedIn found by pattern (instant, no AI); the others are AI parts. */
export type ParsePart = 'contact' | 'basics' | 'experience' | 'extras';
export type PartStatus = 'pending' | 'complete' | 'failed';

/** CV fields that can get an AI suggestion (💡 Improve). */
export type SuggestionField = 'summary' | 'experience' | 'projects' | 'headline';

export type Suggestion = {
  id: string;
  field: SuggestionField;
  /** The canvas entry (experience or project) the text came from; null for the summary. */
  entry_id: string | null;
  original: string;
  suggested: string;
  /** false: the text already followed the rules ("unchanged"); such results are not counted. */
  changed: boolean;
  status: 'pending' | 'accepted' | 'declined' | 'unchanged';
  created_at: string;
  /** Names in the suggestion that the CV does not contain (only on the create response). Not rejected:
   * the user is asked to add them to the CV first. */
  missing_details?: string[];
};

export type SuggestionRequest = {
  field: SuggestionField;
  entry_id?: string | null;
  text: string;
  context?: { title?: string; company?: string };
  /** One listed bullet: why it was listed (the `kinds` of weak-bullets). The suggestion comes back unchanged unless it fixes them. */
  fix?: string[];
};

/** What the user can spend (docs/API_CONTRACT.md, "Pricing and payments"). */
export type Balance = {
  suggestion_credits: number; // bought, no expiry date
  free_suggestion_left: number; // 0 or 1 this calendar month (UTC)
  resets_at: string;
  export_tokens: number;
  alignment_tokens: number;
  details_unlocked: boolean; // suggestion_credits > 0
};

/** ATS format score (docs/ATS_FRAMEWORK.md). A check that does not apply is left out. */
export type AtsCheck = {
  id: string;
  label: string;
  passed: boolean;
  points: number;
  max: number;
  fix: string | null;
  /** Missing on scores stored before the panel existed. */
  group?: string | null;
  /** What the Canvas can do about a failing check; see docs/API_CONTRACT.md, "ATS score panel". */
  fix_kind?: string | null;
};
export type AtsGroup = { key: string; label: string; points: number; max: number; percent: number; issues: number };
/** What a user without credits sees instead of the details (docs/API_CONTRACT.md, "ATS score for users without credits"). */
export type AtsTeaser = {
  issues: number;
  points: number; // up to this many points can be gained
  /** The failing checks by name, biggest first. Nothing about where or how to fix them. */
  items: { label: string; group: string | null }[];
};
export type AtsScore = {
  score: number;
  checks: AtsCheck[];
  first_fix: { check_id: string; text: string; points: number } | null;
  framework: string;
  groups?: AtsGroup[];
  details_locked?: boolean;
  teaser?: AtsTeaser | null;
};
/** before: the uploaded file; after: the saved CV as the Classic PDF. Either can be null. */
export type AtsPair = { after: AtsScore | null };

export type Dashboard = {
  state: 'no_cv' | 'parsing' | 'ready' | 'needs_details';
  ats: AtsScore | null;
  plan: 'free' | 'pro';
};

/** Job alignment (docs/API_CONTRACT.md, "Job alignment"). The job spec itself is never kept. */
export type JobRequirements = {
  job_title: string;
  core_skills: string[];
  secondary_skills: string[];
  years_required: number | null;
  needs_management: boolean;
  sector: string | null;
};
export type Gap = {
  skill: string;
  importance: 'core' | 'secondary';
  status: 'covered' | 'missing';
  /** Missing, but the proposed headline contains it. */
  by_headline: boolean;
};
export type Alignment = {
  id: string;
  created_at: string;
  requirements: JobRequirements;
  /** null: no headline that stays true to the CV. */
  positioning: { current: string; proposed: string } | null;
  /** The professional summary, same rules as the headline. Missing on runs made before 2026-10-31. */
  summary?: { current: string; proposed: string } | null;
  gaps: Gap[];
  /** Ideas only; never added to the CV. */
  consider: string[];
  /** Mode B score of the saved CV. */
  score: AtsScore;
};
/** What the user ticked: the proposed headline and summary, and missing skills to add. */
export type Selection = { use_headline: boolean; use_summary: boolean; skills: string[] };

export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'EMAIL_EXISTS'
  | 'INVALID_CREDENTIALS'
  | 'UNAUTHORIZED'
  | 'INVALID_TOKEN'
  | 'UNSUPPORTED_FILE_TYPE'
  | 'FILE_TOO_LARGE'
  | 'NOT_FOUND'
  | 'GOOGLE_AUTH_FAILED'
  | 'PAYMENT_REQUIRED'
  | 'SUGGESTION_FAILED'
  | 'PDF_FAILED'
  | 'ALIGNMENT_FAILED'
  | 'INVALID_CODE'
  | 'RATE_LIMITED'
  | 'EMAIL_FAILED'
  | 'NOT_INVITED'
  | 'SERVER_ERROR';

export type ApiErrorBody = { error: { code: ApiErrorCode; message: string } };

