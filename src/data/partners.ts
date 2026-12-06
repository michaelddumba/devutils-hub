export interface NativePartner {
  title: string;
  desc: string;
  cta: string;
  href: string;
  tag: string;
}

export const PARTNERS: Record<string, NativePartner> = {
  security: {
    tag: 'Recommended Infrastructure',
    title: 'Automated Secrets & Key Syncing',
    desc: 'Stop sharing sensitive .env files in unencrypted chat. Synchronize credentials across CI/CD with Doppler.',
    cta: 'Explore Doppler Free',
    href: 'https://doppler.com'
  },
  web3: {
    tag: 'Node & RPC Infrastructure',
    title: 'High-Throughput Web3 RPC Endpoints',
    desc: 'Deploy low-latency Ethereum, Solana, and L2 node endpoints without running local hardware.',
    cta: 'Get Free RPC Tier',
    href: 'https://alchemy.com'
  },
  infra: {
    tag: 'Serverless Databases',
    title: 'Instant Branching Postgres',
    desc: 'Spin up isolated preview databases for pull requests in sub-second execution windows.',
    cta: 'Deploy on Neon',
    href: 'https://neon.tech'
  },
  productivity: {
    tag: 'Recommended Invoicing & Global Payouts',
    title: 'Send Invoices & Receive Global Payments with Low FX Fees',
    desc: 'Receive multi-currency client transfers directly with local bank details and zero hidden markups using Wise Business.',
    cta: 'Open Wise Business Account',
    href: 'https://wise.com'
  },
  infra: {
    tag: 'API & JSON Observability',
    title: 'Search & Trace Structured JSON Logs in Real Time',
    desc: 'Ingest, query, and alert on production JSON logs and API telemetry with zero index bloat using Better Stack.',
    cta: 'Try Better Stack Free',
    href: 'https://betterstack.com'
  },
  finance: {
    tag: 'Startup & Business Treasury',
    title: 'Extend Your Runway with High-Yield Business Banking',
    desc: 'Earn treasury yield on idle operating cash, issue virtual team cards, and automate accounts payable with Mercury.',
    cta: 'Explore Mercury Banking',
    href: 'https://mercury.com'
 },
 web3: {
  tag: 'Crypto Portfolio & Tax Compliance',
  title: 'Calculate Capital Gains & Export Tax Reports Automatically',
  desc: 'Sync exchange APIs and EVM/Solana wallets to reconcile cost basis, fees, and Form 8949 / global tax reports with Koinly.',
  cta: 'Try Koinly Free',
  href: 'https://koinly.io'
}
};