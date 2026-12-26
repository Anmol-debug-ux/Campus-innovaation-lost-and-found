import { DependencyUnavailableError, getWorkflowDependencies } from '@/lib/workflows/deps';
import { handleDismissMatch } from '@/lib/workflows/handlers';

interface RouteContext {
  params: Promise<{ matchId: string }>;
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  try {
    const { matchId } = await context.params;
    return await handleDismissMatch(request, matchId, getWorkflowDependencies());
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
