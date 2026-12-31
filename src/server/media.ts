import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { mediaAssets } from "@/db/schema";

export interface MediaAssetSummary {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  altText: string | null;
  url: string;
  createdAt: string;
}

export interface MediaAssetInternal extends MediaAssetSummary {
  r2Key: string;
}

export const deleteMediaInput = z.object({ id: z.string().uuid() }).strict();

const mediaColumns = {
  id: mediaAssets.id,
  r2Key: mediaAssets.r2Key,
  filename: mediaAssets.filename,
  mimeType: mediaAssets.mimeType,
  sizeBytes: mediaAssets.sizeBytes,
  altText: mediaAssets.altText,
  createdAt: mediaAssets.createdAt,
};

function toSummary(row: Omit<MediaAssetInternal, "url">): MediaAssetSummary {
  return {
    id: row.id,
    filename: row.filename,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    altText: row.altText,
    url: `/api/media/${row.id}`,
    createdAt: row.createdAt,
  };
}

export async function listMediaAssets(
  orgId: string,
): Promise<MediaAssetSummary[]> {
  const rows = await db
    .select(mediaColumns)
    .from(mediaAssets)
    .where(eq(mediaAssets.orgId, orgId))
    .orderBy(desc(mediaAssets.createdAt));
  return rows.map(toSummary);
}

export async function getMediaAsset(
  orgId: string,
  id: string,
): Promise<MediaAssetInternal | null> {
  const [row] = await db
    .select(mediaColumns)
    .from(mediaAssets)
    .where(and(eq(mediaAssets.orgId, orgId), eq(mediaAssets.id, id)));
  if (!row) return null;
  return {
    ...row,
    url: `/api/media/${row.id}`,
  };
}

export async function getMediaAssetsByIds(
  orgId: string,
  ids: string[],
): Promise<MediaAssetSummary[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .select(mediaColumns)
    .from(mediaAssets)
    .where(and(eq(mediaAssets.orgId, orgId), inArray(mediaAssets.id, ids)));
  return rows.map(toSummary);
}

export async function createMediaAssetRecord(
  orgId: string,
  userId: string,
  input: {
    id: string;
    r2Key: string;
    filename: string;
    mimeType: string;
    sizeBytes: number;
    altText?: string | null;
  },
): Promise<MediaAssetSummary> {
  const now = new Date().toISOString();
  const [row] = await db
    .insert(mediaAssets)
    .values({
      id: input.id,
      orgId,
      createdByUserId: userId,
      r2Key: input.r2Key,
      filename: input.filename,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      altText: input.altText ?? null,
      createdAt: now,
    })
    .returning(mediaColumns);
  return toSummary(row!);
}

export async function deleteMediaAsset(
  orgId: string,
  id: string,
  bucket?: R2Bucket,
): Promise<MediaAssetSummary | null> {
  const [deleted] = await db
    .delete(mediaAssets)
    .where(and(eq(mediaAssets.orgId, orgId), eq(mediaAssets.id, id)))
    .returning(mediaColumns);
  if (!deleted) return null;
  if (bucket) {
    await bucket.delete(deleted.r2Key);
  }
  return toSummary(deleted);
}
