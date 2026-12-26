import { DependencyUnavailableError, getWorkflowDependencies } from '@/lib/workflows/deps';
import { handleGetMatches } from '@/lib/workflows/handlers';

interface RouteContext {
  params: Promise<{ itemId: string }>;
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  try {
    const { itemId } = await context.params;
    return await handleGetMatches(request, itemId, getWorkflowDependencies());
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
