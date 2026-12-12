import {
  mapBackendFamilyPageToOperatorPage,
  mapBackendFamilySummary,
} from "@/lib/api/mappers/operatorMappers";
import {
  handleBackendRouteError,
  jsonNoStore,
  parseFamiliesQueryFromUrl,
  toBackendFilterParams,
} from "@/lib/api/operatorBffHelpers";
import {
  buildSimulationFamiliesPage,
  resolveSimulationScope,
  validateSimulationFilterScope,
} from "@/lib/api/operatorSimulation";
import { backendRequest, isBackendConfigured } from "@/lib/api/server";
import { getLiveOperatorToken, getOperatorSession } from "@/lib/auth/session";
import {
  backendMonitoringFamilyPagePayloadSchema,
  type BackendMonitoringFamily,
} from "@/lib/validation/operatorSchemas";

const MAX_STATUS_SCAN_PAGES = 5;
const SCAN_PAGE_LIMIT = 100;

export async function GET(request: Request) {
  if (isBackendConfigured()) {
    const token = await getLiveOperatorToken(request);
    if (!token) {
      return jsonNoStore(
        { message: "Sesi operator tidak aktif atau tidak berwenang." },
        401
      );
    }

    const parsedQuery = parseFamiliesQueryFromUrl(request.url);
    if (!parsedQuery.ok) {
      return jsonNoStore({ message: parsedQuery.message }, 422);
    }

    const query = parsedQuery.data;
    const baseParams = toBackendFilterParams(query);

    try {
      if (query.status === "all" || query.status === "stale") {
        const res = await backendRequest<unknown>({
          method: "GET",
          path: "/api/v1/operator/families",
          operatorToken: token,
          params: {
            ...baseParams,
            limit: query.limit,
            cursor: query.cursor,
          },
          fallbackMessage: "Gagal memuat daftar Family Circle.",
        });

        const parsedPayload = backendMonitoringFamilyPagePayloadSchema.safeParse(
          res.payload
        );
        if (!parsedPayload.success) {
          return jsonNoStore(
            { message: "Format daftar Family Circle dari backend tidak valid." },
            502
          );
        }

        return jsonNoStore(
          mapBackendFamilyPageToOperatorPage(parsedPayload.data, {
            sourceMode: "live",
            statusFilterApplied: query.status === "all",
          }),
          200
        );
      }

      const matched: BackendMonitoringFamily[] = [];
      let nextCursor: string | undefined = query.cursor;
      let lastBackendCursor: string | null = null;
      let latestAsOf = new Date().toISOString();
      let backendHasMore = false;

      for (let page = 0; page < MAX_STATUS_SCAN_PAGES; page += 1) {
        const res = await backendRequest<unknown>({
          method: "GET",
          path: "/api/v1/operator/families",
          operatorToken: token,
          params: {
            ...baseParams,
            limit: SCAN_PAGE_LIMIT,
            cursor: nextCursor,
          },
          fallbackMessage: "Gagal memuat daftar Family Circle.",
        });

        const parsedPayload = backendMonitoringFamilyPagePayloadSchema.safeParse(
          res.payload
        );
        if (!parsedPayload.success) {
          return jsonNoStore(
            { message: "Format daftar Family Circle dari backend tidak valid." },
            502
          );
        }

        latestAsOf = parsedPayload.data.as_of;
        let reachedPastTargetStatus = false;

        for (const family of parsedPayload.data.families) {
          if (family.safety_status === query.status) {
            matched.push(family);
            continue;
          }
          if (
            query.status === "sos" ||
            (query.status === "safe" && family.safety_status === "unconfirmed")
          ) {
            reachedPastTargetStatus = true;
            break;
          }
        }

        lastBackendCursor = parsedPayload.data.next_cursor;
        nextCursor = parsedPayload.data.next_cursor ?? undefined;
        backendHasMore =
          !reachedPastTargetStatus && parsedPayload.data.next_cursor !== null;

        if (!backendHasMore || matched.length > query.limit) {
          break;
        }
      }

      const hasOverflow = matched.length > query.limit;
      const sliced = matched.slice(0, query.limit);
      let resolvedNextCursor: string | null = null;
      if (hasOverflow && sliced.length > 0) {
        resolvedNextCursor = sliced[sliced.length - 1].id;
      } else if (backendHasMore) {
        resolvedNextCursor = lastBackendCursor;
      }

      return jsonNoStore(
        {
          sourceMode: "live",
          asOf: latestAsOf,
          families: sliced.map((family) => mapBackendFamilySummary(family)),
          nextCursor: resolvedNextCursor,
          statusFilterApplied: true,
        },
        200
      );
    } catch (error: unknown) {
      return handleBackendRouteError(
        error,
        "Gagal memuat daftar Family Circle."
      );
    }
  }

  const session = await getOperatorSession(request);
  if (!session || session.role !== "operator") {
    return jsonNoStore(
      { message: "Sesi operator tidak aktif atau tidak berwenang." },
      401
    );
  }

  const parsedQuery = parseFamiliesQueryFromUrl(request.url);
  if (!parsedQuery.ok) {
    return jsonNoStore({ message: parsedQuery.message }, 422);
  }

  const scope = resolveSimulationScope(session.allowedKabupatenIds);
  const scopeError = validateSimulationFilterScope(parsedQuery.data, scope);
  if (scopeError) {
    return jsonNoStore({ message: scopeError.message }, scopeError.status);
  }

  const simResult = buildSimulationFamiliesPage(parsedQuery.data, session, scope);
  if (!simResult.ok) {
    return jsonNoStore({ message: simResult.message }, simResult.status);
  }

  return jsonNoStore(simResult.page, 200);
}
