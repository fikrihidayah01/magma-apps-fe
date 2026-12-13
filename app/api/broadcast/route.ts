import {
  handleGetBroadcast,
  handlePostBroadcast,
} from "@/lib/api/broadcastRouteHandlers";

export async function GET(request: Request) {
  return handleGetBroadcast(request);
}

export async function POST(request: Request) {
  return handlePostBroadcast(request);
}
