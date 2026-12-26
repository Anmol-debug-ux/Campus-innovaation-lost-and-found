import { DependencyUnavailableError, getWorkflowDependencies } from '@/lib/workflows/deps';
import { handleCreateClaim, handleListClaims } from '@/lib/workflows/handlers';

function unwiredResponse(err: unknown): Response {
  if (err instanceof DependencyUnavailableError) {
    return Response.json(
      { ok: false, error: { code: 'INTERNAL_ERROR', message: err.message }, requestId: 'req_unwired' },
      { status: 503 },
    );
  }
  throw err;
}

export async function GET(request: Request): Promise<Response> {
  try {
    return await handleListClaims(request, getWorkflowDependencies());
  } catch (err) {
    return unwiredResponse(err);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    return await handleCreateClaim(request, getWorkflowDependencies());
  } catch (err) {
    return unwiredResponse(err);
  }
}
