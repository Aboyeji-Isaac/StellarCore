import { handleCorridorFeedRequest } from "@/lib/api/requestHandlers";
import { withRequestId } from "@/lib/api/requestContext";

export const dynamic = "force-dynamic";

type Context = Readonly<{ params: Promise<Readonly<{ slug: string }>> }>;

async function handleGet(request: Request, { params }: Context): Promise<Response> {
  const { slug } = await params;
  return handleCorridorFeedRequest(request, slug);
}

export const GET = withRequestId(handleGet);
