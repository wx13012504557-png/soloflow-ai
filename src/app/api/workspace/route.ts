import { NextRequest } from "next/server";
import { z } from "zod";
import { handleError, readJson, respondWithSession } from "@/lib/http";
import { orderOf, resolveActor } from "@/lib/store";
import { applyAction, completedExample, workspaceData } from "@/lib/workflow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const areas = z.enum(["demo", "app"]);

export async function GET(request: NextRequest) {
  try {
    const area = areas.parse(request.nextUrl.searchParams.get("area"));
    const { actor, token } = resolveActor(request, area);
    const id = request.nextUrl.searchParams.get("id");
    const payload = id ? { order: id === "completed-example" && area === "demo" ? completedExample() : orderOf(actor, id) } : workspaceData(actor);
    return respondWithSession(request, area, token, payload);
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const command = z.object({
      area: areas, action: z.string().max(50), id: z.uuid().optional(), requestId: z.uuid(), data: z.unknown().optional(),
    }).parse(await readJson(request));
    const { actor } = resolveActor(request, command.area, false);
    return respondWithSession(request, command.area, undefined, applyAction(actor, command));
  } catch (error) {
    return handleError(error);
  }
}
