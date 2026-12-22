import { handleCorridorFeedRequest } from "@/lib/api/requestHandlers";

export const dynamic = "force-dynamic";

type Context = Readonly<{ params: Promise<Readonly<{ slug: string }>> }>;

export async function GET(request: Request, { params }: Context): Promise<Response> {
  const { slug } = await params;
  return handleCorridorFeedRequest(request, slug);
}
