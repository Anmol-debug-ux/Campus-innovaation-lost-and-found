import { DependencyUnavailableError, getWorkflowDependencies } from '@/lib/workflows/deps';
import { handleCreateItem, handleListItems } from '@/lib/workflows/handlers';

export async function GET(request: Request): Promise<Response> {
  try {
    return await handleListItems(request, getWorkflowDependencies());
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

export async function POST(request: Request): Promise<Response> {
  try {
    return await handleCreateItem(request, getWorkflowDependencies());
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
