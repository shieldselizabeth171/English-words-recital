import { handleApiRequest } from '../../api-core/router';
import type { ServerEnv } from '../../api-core/types';

export default {
  async fetch(request: Request, env: ServerEnv): Promise<Response> {
    return handleApiRequest(request, env);
  },
};
