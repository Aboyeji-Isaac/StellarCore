import { publicApiErrorResponse } from "@/lib/api/http";

export const dynamic = "force-dynamic";

function routeNotFound(): Response {
  return publicApiErrorResponse("route_not_found", "API route not found.");
}

export const GET = routeNotFound;
export const POST = routeNotFound;
export const PUT = routeNotFound;
export const PATCH = routeNotFound;
export const DELETE = routeNotFound;
export const HEAD = routeNotFound;
export const OPTIONS = routeNotFound;
