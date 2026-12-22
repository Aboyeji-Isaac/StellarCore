import type { PublicAnchorStatus } from "@/types/api/anchors";

export type AnchorDirectoryRecord = Readonly<{
  slug: string;
  name: string;
  homeDomain: string;
  status: PublicAnchorStatus;
  seps: readonly number[];
  corridorCount: number;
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

export const PRISMA_ANCHOR_DIRECTORY_REPOSITORY = Object.freeze({
  async findAll(): Promise<readonly AnchorDirectoryRecord[]> {
    const { getPublicReadDatabase } = await import("@/lib/dbClient");
    const db = getPublicReadDatabase();
    const anchors = await db.anchor.findMany({
      orderBy: { slug: "asc" },
      select: {
        slug: true,
        name: true,
        homeDomain: true,
        status: true,
        seps: true,
        _count: { select: { corridors: true } },
      },
    });

    return Object.freeze(anchors.map((anchor) => Object.freeze({
      slug: anchor.slug,
      name: anchor.name,
      homeDomain: anchor.homeDomain,
      status: anchor.status,
      seps: Object.freeze([...anchor.seps]),
      corridorCount: anchor._count.corridors,
    })));
  },

  async findBySlug(slug: string): Promise<AnchorDetailRecord | null> {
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
        corridors: {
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
      corridors: Object.freeze(anchor.corridors.map(({ corridor }) =>
        Object.freeze({ ...corridor }))),
    });
  },
}) satisfies AnchorDirectoryRepository;
