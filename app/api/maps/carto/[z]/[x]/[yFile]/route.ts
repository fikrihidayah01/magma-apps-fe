import { NextResponse } from "next/server";
import { getOperatorSession } from "@/lib/auth/session";
import {
  CartoTileError,
  fetchCartoPositronTile,
} from "@/lib/api/external/cartoClient";
import { parseCartoTileParams } from "@/lib/geo/cartoTileParams";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
};

export async function GET(
  _request: Request,
  context: {
    params: Promise<{ z: string; x: string; yFile: string }>;
  }
) {
  const session = await getOperatorSession();
  if (!session || session.role !== "operator") {
    return NextResponse.json(
      { message: "Sesi operator tidak aktif atau tidak berwenang." },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const { z, x, yFile } = await context.params;
  const parsed = parseCartoTileParams(z, x, yFile);
  if (!parsed) {
    return NextResponse.json(
      { message: "Parameter koordinat tile basemap tidak valid." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const tile = await fetchCartoPositronTile(parsed);
    const hasCartoKey = Boolean(process.env.CARTO_API_KEY?.trim());
    return new NextResponse(Buffer.from(tile.bytes), {
      status: 200,
      headers: {
        "Content-Type": tile.contentType,
        "Cache-Control": hasCartoKey
          ? "private, max-age=3600"
          : "no-store, no-cache, must-revalidate, private",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error: unknown) {
    if (error instanceof CartoTileError) {
      return NextResponse.json(
        { message: error.message },
        { status: error.status, headers: NO_STORE_HEADERS }
      );
    }
    return NextResponse.json(
      { message: "Tile basemap CARTO sedang tidak dapat dijangkau." },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  }
}
