import { ANCHOR_REGISTRY } from "@/constants/anchors";
import {
  validateAnchorCorridorRegistry,
  validateCorridorRegistry,
} from "@/lib/stellar/corridorRegistry";
import type {
  AnchorCorridorRegistryEntry,
  CorridorRegistryEntry,
} from "@/types/corridor";

const corridorRegistry = [
  // Live SEP-24 USDC plus MoneyGram US cash-ramp and USD-reference docs.
  Object.freeze({
    slug: "usdc-us-usd-us",
    assetCodeFrom: "USDC",
    countryFrom: "US",
    assetCodeTo: "USD",
    countryTo: "US",
  }),
  // Live SEP-1 NGNT-to-NGN anchoring plus Cowrie enabled SEP-6 NGNT rail.
  Object.freeze({
    slug: "ngnt-ng-ngn-ng",
    assetCodeFrom: "NGNT",
    countryFrom: "NG",
    assetCodeTo: "NGN",
    countryTo: "NG",
  }),
  Object.freeze({
    slug: "usdc-us-brl-br",
    assetCodeFrom: "USDC",
    countryFrom: "US",
    assetCodeTo: "BRL",
    countryTo: "BR",
  }),
  // Live SEP-1 NGNC NGN anchor (LINK) with SEP-24 withdrawals enabled; no SEP-38 rate source.
  Object.freeze({
    slug: "ngnc-ng-ngn-ng",
    assetCodeFrom: "NGNC",
    countryFrom: "NG",
    assetCodeTo: "NGN",
    countryTo: "NG",
  }),
  // Live SEP-1 DZT DZD anchor (SofizPay) with SEP-24 deposits and withdrawals enabled; no SEP-38 rate source.
  Object.freeze({
    slug: "dzt-dz-dzd-dz",
    assetCodeFrom: "DZT",
    countryFrom: "DZ",
    assetCodeTo: "DZD",
    countryTo: "DZ",
  }),
] as const satisfies readonly CorridorRegistryEntry[];

const anchorCorridorRegistry = [
  Object.freeze({
    anchorSlug: "moneygram",
    corridorSlugs: Object.freeze(["usdc-us-usd-us"]),
  }),
  Object.freeze({
    anchorSlug: "cowrie",
    corridorSlugs: Object.freeze(["ngnt-ng-ngn-ng"]),
  }),
  Object.freeze({
    anchorSlug: "zeam",
    corridorSlugs: Object.freeze(["usdc-us-brl-br"]),
  }),
  Object.freeze({
    anchorSlug: "link",
    corridorSlugs: Object.freeze(["ngnc-ng-ngn-ng"]),
  }),
  Object.freeze({
    anchorSlug: "sofizpay",
    corridorSlugs: Object.freeze(["dzt-dz-dzd-dz"]),
  }),
] as const satisfies readonly AnchorCorridorRegistryEntry[];

validateCorridorRegistry(corridorRegistry);
validateAnchorCorridorRegistry(
  anchorCorridorRegistry,
  corridorRegistry,
  ANCHOR_REGISTRY,
);

export const CORRIDOR_REGISTRY = Object.freeze(corridorRegistry);
export const ANCHOR_CORRIDOR_REGISTRY = Object.freeze(anchorCorridorRegistry);
