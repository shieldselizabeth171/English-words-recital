export interface WorkersAiBinding {
  run: (model: string, input: Record<string, unknown>) => Promise<unknown>;
}

export interface ServerEnv {
  LLM_API_KEY?: string;
  LLM_BASE_URL?: string;
  LLM_MODEL?: string;
  PUBLIC_DAILY_LIMIT?: string | number;
  QUOTA_SECRET?: string;
  ALLOWED_ORIGINS?: string;
  AI?: WorkersAiBinding;
  CF_AI_MODEL?: string;
}

export interface ServerQuotaInfo {
  used: number;
  limit: number;
  remaining: number;
  resetDate: string;
}
