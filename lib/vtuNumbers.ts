// ============================================================================
// Fund with Airtime — the numbers users transfer their airtime to (our
// VTUAfrica numbers), one per network. Set them in .env.local / Vercel:
//   NEXT_PUBLIC_VTU_MTN_NUMBER, NEXT_PUBLIC_VTU_GLO_NUMBER,
//   NEXT_PUBLIC_VTU_AIRTEL_NUMBER
// (VTUAfrica shows each number in the Airtime2Cash section of its dashboard.)
// A network whose number is not set cannot be used for deposits.
// ============================================================================

export const AIRTIME_NETWORKS = [
    { id: 'mtn', name: 'MTN', dot: 'bg-yellow-400' },
    { id: 'glo', name: 'Glo', dot: 'bg-green-500' },
    { id: 'airtel', name: 'Airtel', dot: 'bg-red-500' },
] as const

export type AirtimeNetwork = (typeof AIRTIME_NETWORKS)[number]['id']

// Written out in full so Next.js can inline each NEXT_PUBLIC_ value.
const VTU_NUMBERS: Record<AirtimeNetwork, string | undefined> = {
    mtn: process.env.NEXT_PUBLIC_VTU_MTN_NUMBER,
    glo: process.env.NEXT_PUBLIC_VTU_GLO_NUMBER,
    airtel: process.env.NEXT_PUBLIC_VTU_AIRTEL_NUMBER,
}

export function vtuNumberFor(network: AirtimeNetwork): string | null {
    return VTU_NUMBERS[network]?.trim() || null
}

export function isAirtimeNetwork(value: unknown): value is AirtimeNetwork {
    return AIRTIME_NETWORKS.some((n) => n.id === value)
}

export function airtimeNetworkName(network: string): string {
    return AIRTIME_NETWORKS.find((n) => n.id === network)?.name ?? network
}
