import { handlePostBroadcastPreview } from "@/lib/api/broadcastRouteHandlers";

export async function POST(request: Request) {
  return handlePostBroadcastPreview(request);
}
