import { ANCHOR_REGISTRY } from "@/constants/anchors";
import { CORRIDOR_REGISTRY } from "@/constants/corridors";
import type { PublicAnchorStatus } from "@/types/api/anchors";

/**
 * Public directory reads show only anchors and corridors in the
 * source-controlled reviewed registries (#845). A row left in the database
 * after its entry was removed from review is treated as not found.
 */
export type ReviewedRegistrySlugs = Readonly<{
  anchors: readonly string[];
  corridors: readonly string[];
}>;

export const DEFAULT_REVIEWED_REGISTRY_SLUGS: ReviewedRegistrySlugs = Object.freeze({
  anchors: Object.freeze(ANCHOR_REGISTRY.map(({ slug }) => slug)),
  corridors: Object.freeze(CORRIDOR_REGISTRY.map(({ slug }) => slug)),
});

export type AnchorDirectoryRecord = Readonly<{
  slug: string;
  name: string;
  homeDomain: string;
  status: PublicAnchorStatus;
  seps: readonly number[];
  corridorCount: number;
  /** When the anchor row last changed: its last recorded sync result (#775). */
  lastSyncedAt?: Date;
}>;

/** Raw stored published details; validated again when serialized. */
export type AnchorPublishedDetailsRecord = Readonly<{
  sourceUrl: string;
  recordedAt: Date;
  details: unknown;
}>;

export type AnchorTransferSettingsRecord = Readonly<{
  lastStatus: string;
  attemptedAt: Date;
  recordedAt: Date | null;
  settings: unknown;
}>;

export type AnchorDetailRecord = Readonly<{
  slug: string;
  name: string;
  homeDomain: string;
  status: PublicAnchorStatus;
  seps: readonly number[];
  publishedDetails?: AnchorPublishedDetailsRecord | null;
  publishedTransferSettings?: AnchorTransferSettingsRecord | null;
  /** When the anchor row last changed: its last recorded sync result (#775). */
  lastSyncedAt?: Date;
  corridors: readonly Readonly<{
    slug: string;
    assetCodeFrom: string;
    countryFrom: string;
    assetCodeTo: string;
    countryTo: string;
  }>[];
}>;

export type AnchorDirectoryRepository = Readonly<{
  findAll: () => Promise<readonly AnchorDirectoryRecord[]>;
  findBySlug: (slug: string) => Promise<AnchorDetailRecord | null>;
}>;

/**
 * Builds the database repository for a given reviewed list. Production uses
 * the source-controlled registries; tests can name their own fixture slugs.
 */
export function createPrismaAnchorDirectoryRepository(
  reviewed: ReviewedRegistrySlugs = DEFAULT_REVIEWED_REGISTRY_SLUGS,
): AnchorDirectoryRepository {
  const REVIEWED_ANCHOR_SLUGS = [...reviewed.anchors];
  const REVIEWED_CORRIDOR_SLUGS = [...reviewed.corridors];
  return Object.freeze({
  async findAll(): Promise<readonly AnchorDirectoryRecord[]> {
    const { getPublicReadDatabase } = await import("@/lib/dbClient");
    const db = getPublicReadDatabase();
    const anchors = await db.anchor.findMany({
      where: { slug: { in: REVIEWED_ANCHOR_SLUGS } },
      orderBy: { slug: "asc" },
      select: {
        slug: true,
        name: true,
        homeDomain: true,
        status: true,
        seps: true,
        _count: {
          select: {
            corridors: { where: { corridor: { slug: { in: REVIEWED_CORRIDOR_SLUGS } } } },
          },
        },
        updatedAt: true,
      },
    });

    return Object.freeze(anchors.map((anchor) => Object.freeze({
      slug: anchor.slug,
      name: anchor.name,
      homeDomain: anchor.homeDomain,
      status: anchor.status,
      seps: Object.freeze([...anchor.seps]),
      corridorCount: anchor._count.corridors,
      lastSyncedAt: anchor.updatedAt,
    })));
  },

  async findBySlug(slug: string): Promise<AnchorDetailRecord | null> {
    if (!REVIEWED_ANCHOR_SLUGS.includes(slug)) return null;
    const { getPublicReadDatabase } = await import("@/lib/dbClient");
    const db = getPublicReadDatabase();
    const anchor = await db.anchor.findUnique({
      where: { slug },
      select: {
        slug: true,
        name: true,
        homeDomain: true,
        status: true,
        seps: true,
        tomlUrl: true,
        publishedDetails: true,
        publishedDetailsRecordedAt: true,
        publishedTransferSettings: true,
        publishedTransferSettingsRecordedAt: true,
        publishedTransferSettingsLastStatus: true,
        publishedTransferSettingsAttemptAt: true,
        updatedAt: true,
        corridors: {
          where: { corridor: { slug: { in: REVIEWED_CORRIDOR_SLUGS } } },
          orderBy: { corridor: { slug: "asc" } },
          select: {
            corridor: {
              select: {
                slug: true,
                assetCodeFrom: true,
                countryFrom: true,
                assetCodeTo: true,
                countryTo: true,
              },
            },
          },
        },
      },
    });

    if (!anchor) return null;

    return Object.freeze({
      slug: anchor.slug,
      name: anchor.name,
      homeDomain: anchor.homeDomain,
      status: anchor.status,
      seps: Object.freeze([...anchor.seps]),
      publishedDetails: anchor.publishedDetails && anchor.publishedDetailsRecordedAt
        ? Object.freeze({
            sourceUrl: anchor.tomlUrl,
            recordedAt: anchor.publishedDetailsRecordedAt,
            details: anchor.publishedDetails,
          })
        : null,
      publishedTransferSettings:
        anchor.publishedTransferSettingsLastStatus && anchor.publishedTransferSettingsAttemptAt
          ? Object.freeze({
              lastStatus: anchor.publishedTransferSettingsLastStatus,
              attemptedAt: anchor.publishedTransferSettingsAttemptAt,
              recordedAt: anchor.publishedTransferSettingsRecordedAt,
              settings: anchor.publishedTransferSettings,
            })
          : null,
      lastSyncedAt: anchor.updatedAt,
      corridors: Object.freeze(anchor.corridors.map(({ corridor }) =>
        Object.freeze({ ...corridor }))),
    });
  },
});
}

export const PRISMA_ANCHOR_DIRECTORY_REPOSITORY = createPrismaAnchorDirectoryRepository();
