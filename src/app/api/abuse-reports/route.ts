import { DependencyUnavailableError, getWorkflowDependencies } from '@/lib/workflows/deps';
import { handleCreateAbuseReport } from '@/lib/workflows/handlers';

export async function POST(request: Request): Promise<Response> {
  try {
    return await handleCreateAbuseReport(request, getWorkflowDependencies());
  } catch (err) {
    if (err instanceof DependencyUnavailableError) {
      return Response.json(
        { ok: false, error: { code: 'INTERNAL_ERROR', message: err.message }, requestId: 'req_unwired' },
        { status: 503 },
      );
    }
    throw err;
  }
}
