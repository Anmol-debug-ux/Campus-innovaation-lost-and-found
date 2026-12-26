import { DependencyUnavailableError, getWorkflowDependencies } from '@/lib/workflows/deps';
import { handleConfirmHandover } from '@/lib/workflows/handlers';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  try {
    const { id } = await context.params;
    return await handleConfirmHandover(request, id, getWorkflowDependencies());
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
