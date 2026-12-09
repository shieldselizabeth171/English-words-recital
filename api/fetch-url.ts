import { handleApiRequest } from '../api-core/router';
import type { ServerEnv } from '../api-core/types';

function readEnv(): ServerEnv {
  return process.env as unknown as ServerEnv;
}

export async function POST(request: Request): Promise<Response> {
  return handleApiRequest(request, readEnv());
}

export async function OPTIONS(request: Request): Promise<Response> {
  return handleApiRequest(request, readEnv());
}
