import { SEPS, type StellarSep } from "@/constants/seps";

export type SepGuideEntry = Readonly<{
  sep: StellarSep;
  id: string;
  code: string;
  title: string;
  tomlField: string;
  whatItIsFor: string;
  whenYouNeedIt: string;
  whatAdvertisingMeans: string;
  whatAdvertisingDoesNotMean: string;
  specUrl: string;
}>;

const SEP_GUIDE_BY_NUMBER = Object.freeze({
  [SEPS.SEP_1]: Object.freeze({
    sep: SEPS.SEP_1,
    id: "sep-1",
    code: "SEP-1",
    title: "Stellar Info File (stellar.toml)",
    tomlField: "/.well-known/stellar.toml",
    whatItIsFor:
      "Defines a public stellar.toml file hosted on an organization's domain to publish its identity, supported assets, signing keys, and service endpoint URLs.",
    whenYouNeedIt:
      "At the start of any anchor integration, when your app needs to discover which SEP interfaces an anchor publishes and where to send requests.",
    whatAdvertisingMeans:
      "StellarCore fetched and parsed the anchor's public stellar.toml file during a past synchronization and recorded the metadata found there.",
    whatAdvertisingDoesNotMean:
      "It does not mean the anchor's endpoints are currently online, recommended, or ready to process customer transactions.",
    specUrl:
      "https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0001.md",
  }),
  [SEPS.SEP_6]: Object.freeze({
    sep: SEPS.SEP_6,
    id: "sep-6",
    code: "SEP-6",
    title: "Deposit and Withdrawal API",
    tomlField: "TRANSFER_SERVER",
    whatItIsFor:
      "Defines a programmatic REST API for initiating and tracking deposits and withdrawals between off-chain rails and Stellar assets without an anchor-hosted web popup.",
    whenYouNeedIt:
      "When building a native in-app deposit or withdrawal experience where your application renders its own forms and communicates directly with the anchor's API.",
    whatAdvertisingMeans:
      "The anchor's last synced stellar.toml listed a TRANSFER_SERVER URL, which StellarCore records as an advertised transfer interface.",
    whatAdvertisingDoesNotMean:
      "It does not mean the transfer server is reachable, accepting new users, recommended, or able to complete a transfer; StellarCore never initiates SEP-6 transfers.",
    specUrl:
      "https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0006.md",
  }),
  [SEPS.SEP_10]: Object.freeze({
    sep: SEPS.SEP_10,
    id: "sep-10",
    code: "SEP-10",
    title: "Stellar Web Authentication",
    tomlField: "WEB_AUTH_ENDPOINT",
    whatItIsFor:
      "Standardizes how a client proves control of a Stellar account by signing a challenge transaction from an anchor in exchange for a short-lived JSON Web Token (JWT).",
    whenYouNeedIt:
      "Whenever your integration calls authenticated anchor endpoints—such as KYC submission, interactive transfers, direct payments, or firm quotes—that require a verified Stellar account session.",
    whatAdvertisingMeans:
      "The anchor's last synced stellar.toml listed a WEB_AUTH_ENDPOINT URL.",
    whatAdvertisingDoesNotMean:
      "It does not mean the authentication endpoint is reachable right now, that your account is authorized, or that StellarCore holds customer credentials or sessions.",
    specUrl:
      "https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0010.md",
  }),
  [SEPS.SEP_24]: Object.freeze({
    sep: SEPS.SEP_24,
    id: "sep-24",
    code: "SEP-24",
    title: "Hosted Deposit and Withdrawal",
    tomlField: "TRANSFER_SERVER_SEP0024",
    whatItIsFor:
      "Defines an interactive deposit and withdrawal flow in which a wallet opens an anchor-hosted web view or popup so the anchor can collect KYC, payment details, and confirmations.",
    whenYouNeedIt:
      "When adding deposits or withdrawals where the anchor hosts the compliance and payment UI instead of your app implementing those forms directly.",
    whatAdvertisingMeans:
      "The anchor's last synced stellar.toml listed a TRANSFER_SERVER_SEP0024 URL, which StellarCore records as an advertised transfer interface.",
    whatAdvertisingDoesNotMean:
      "It does not mean the interactive flow is online, open in your jurisdiction, recommended, or able to complete a deposit or withdrawal.",
    specUrl:
      "https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0024.md",
  }),
  [SEPS.SEP_31]: Object.freeze({
    sep: SEPS.SEP_31,
    id: "sep-31",
    code: "SEP-31",
    title: "Cross-Border Payments API",
    tomlField: "DIRECT_PAYMENT_SERVER",
    whatItIsFor:
      "Defines a direct payment API between a sending financial entity and a receiving anchor to route cross-border remittances over Stellar and pay out recipients off-chain.",
    whenYouNeedIt:
      "When integrating an anchor-to-anchor or institutional remittance flow where a sending institution submits compliance details and settles funds with a receiving anchor.",
    whatAdvertisingMeans:
      "The anchor's last synced stellar.toml listed a DIRECT_PAYMENT_SERVER URL, which StellarCore records as an advertised transfer interface.",
    whatAdvertisingDoesNotMean:
      "It does not mean a commercial agreement is available, that a remittance corridor is active, or that any cross-border payment will succeed.",
    specUrl:
      "https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0031.md",
  }),
  [SEPS.SEP_38]: Object.freeze({
    sep: SEPS.SEP_38,
    id: "sep-38",
    code: "SEP-38",
    title: "Anchor RFQ API",
    tomlField: "ANCHOR_QUOTE_SERVER",
    whatItIsFor:
      "Defines a Request for Quote (RFQ) API allowing anchors to return indicative exchange prices and time-bound firm quotes between on-chain and off-chain assets.",
    whenYouNeedIt:
      "When your integration needs to check indicative conversion rates or request a firm exchange quote before executing a SEP-6, SEP-24, or SEP-31 transaction.",
    whatAdvertisingMeans:
      "The anchor's last synced stellar.toml listed an ANCHOR_QUOTE_SERVER URL. Separately, StellarCore reads only reviewed indicative prices for explicitly configured corridors.",
    whatAdvertisingDoesNotMean:
      "Advertising SEP-38 does not mean StellarCore ingests quotes from that anchor, that a firm quote is obtainable, or that an indicative price is an executable or guaranteed rate.",
    specUrl:
      "https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0038.md",
  }),
} as const satisfies Record<StellarSep, SepGuideEntry>);

export const STELLAR_SEP_GUIDE_ENTRIES: readonly SepGuideEntry[] = Object.freeze(
  (Object.values(SEPS) as readonly StellarSep[])
    .slice()
    .sort((left, right) => left - right)
    .map((sep) => SEP_GUIDE_BY_NUMBER[sep]),
);
