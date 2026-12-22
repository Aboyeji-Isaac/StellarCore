import {
  DEFAULT_REVIEWED_REGISTRY_SLUGS,
  type ReviewedRegistrySlugs,
} from "@/lib/api/anchorRepository";
import type { PublicAnchorStatus } from "@/types/api/anchors";

export type CorridorDirectoryRecord = Readonly<{
  slug: string;
  assetCodeFrom: string;
  countryFrom: string;
  assetCodeTo: string;
  countryTo: string;
  anchorCount: number;
}>;

export type CorridorDirectoryRepository = Readonly<{
  findAll: () => Promise<readonly CorridorDirectoryRecord[]>;
}>;

export type CorridorDetailRecord = Readonly<{
  slug: string;
  assetCodeFrom: string;
  countryFrom: string;
  assetCodeTo: string;
  countryTo: string;
  anchors: readonly Readonly<{
    slug: string;
    name: string;
    homeDomain: string;
    status: PublicAnchorStatus;
    seps: readonly number[];
  }>[];
}>;

export type CorridorDetailRepository = Readonly<{
  findBySlug: (slug: string) => Promise<CorridorDetailRecord | null>;
}>;

/**
 * Builds the database repository for a given reviewed list. Production uses
 * the source-controlled registries; tests can name their own fixture slugs.
 */
export function createPrismaCorridorDirectoryRepository(
  reviewed: ReviewedRegistrySlugs = DEFAULT_REVIEWED_REGISTRY_SLUGS,
): CorridorDirectoryRepository & CorridorDetailRepository {
  const REVIEWED_ANCHOR_SLUGS = [...reviewed.anchors];
  const REVIEWED_CORRIDOR_SLUGS = [...reviewed.corridors];
  return Object.freeze({
  async findAll(): Promise<readonly CorridorDirectoryRecord[]> {
    const { getPublicReadDatabase } = await import("@/lib/dbClient");
    const db = getPublicReadDatabase();
    const corridors = await db.corridor.findMany({
      where: { slug: { in: REVIEWED_CORRIDOR_SLUGS } },
      orderBy: { slug: "asc" },
      select: {
        slug: true,
        assetCodeFrom: true,
        countryFrom: true,
        assetCodeTo: true,
        countryTo: true,
        _count: {
          select: {
            anchors: { where: { anchor: { slug: { in: REVIEWED_ANCHOR_SLUGS } } } },
          },
        },
      },
    });

    return Object.freeze(corridors.map((corridor) => Object.freeze({
      slug: corridor.slug,
      assetCodeFrom: corridor.assetCodeFrom,
      countryFrom: corridor.countryFrom,
      assetCodeTo: corridor.assetCodeTo,
      countryTo: corridor.countryTo,
      anchorCount: corridor._count.anchors,
    })));
  },

  async findBySlug(slug: string): Promise<CorridorDetailRecord | null> {
    if (!REVIEWED_CORRIDOR_SLUGS.includes(slug)) return null;
    const { getPublicReadDatabase } = await import("@/lib/dbClient");
    const db = getPublicReadDatabase();
    const corridor = await db.corridor.findUnique({
      where: { slug },
      select: {
        slug: true,
        assetCodeFrom: true,
        countryFrom: true,
        assetCodeTo: true,
        countryTo: true,
        anchors: {
          where: { anchor: { slug: { in: REVIEWED_ANCHOR_SLUGS } } },
          orderBy: { anchor: { slug: "asc" } },
          select: {
            anchor: {
              select: {
                slug: true,
                name: true,
                homeDomain: true,
                status: true,
                seps: true,
              },
            },
          },
        },
      },
    });

    if (!corridor) return null;

    return Object.freeze({
      slug: corridor.slug,
      assetCodeFrom: corridor.assetCodeFrom,
      countryFrom: corridor.countryFrom,
      assetCodeTo: corridor.assetCodeTo,
      countryTo: corridor.countryTo,
      anchors: Object.freeze(corridor.anchors.map(({ anchor }) => Object.freeze({
        ...anchor,
        seps: Object.freeze([...anchor.seps]),
      }))),
    });
  },
});
}

export const PRISMA_CORRIDOR_DIRECTORY_REPOSITORY = createPrismaCorridorDirectoryRepository();
