import { DependencyUnavailableError, getWorkflowDependencies } from '@/lib/workflows/deps';
import { handleDeleteItem, handleGetItem, handleUpdateItem } from '@/lib/workflows/handlers';

interface RouteContext {
  params: Promise<{ id: string }>;
}

function unwiredResponse(err: unknown): Response {
  if (err instanceof DependencyUnavailableError) {
    return Response.json(
      { ok: false, error: { code: 'INTERNAL_ERROR', message: err.message }, requestId: 'req_unwired' },
      { status: 503 },
    );
  }
  throw err;
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  try {
    const { id } = await context.params;
    return await handleGetItem(request, id, getWorkflowDependencies());
  } catch (err) {
    return unwiredResponse(err);
  }
}

export async function PATCH(request: Request, context: RouteContext): Promise<Response> {
  try {
    const { id } = await context.params;
    return await handleUpdateItem(request, id, getWorkflowDependencies());
  } catch (err) {
    return unwiredResponse(err);
  }
}

export async function DELETE(request: Request, context: RouteContext): Promise<Response> {
  try {
    const { id } = await context.params;
    return await handleDeleteItem(request, id, getWorkflowDependencies());
  } catch (err) {
    return unwiredResponse(err);
  }
}
